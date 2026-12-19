const { goals } = require("mineflayer-pathfinder");
const { isGoodFood } = require("./survival");
const { sleep, rand, humanLookAt, pause } = require("./human");

const CROPS = {
  wheat: { age: 7, seed: "wheat_seeds" },
  carrots: { age: 7, seed: "carrot" },
  potatoes: { age: 7, seed: "potato" },
  beetroots: { age: 3, seed: "beetroot_seeds" }
};
const SEEDS = Object.values(CROPS).map(c => c.seed);
const PRODUCE = ["wheat", "beetroot", "carrot", "potato", "sugar_cane", "pumpkin", "cod", "salmon",
  "tropical_fish", "wheat_seeds", "beetroot_seeds"];
const KEEP_FOOD = { cod: 8, salmon: 8 }; // zapas na jedzenie
const AXES = ["netherite_axe", "diamond_axe", "iron_axe", "stone_axe", "golden_axe", "wooden_axe"];
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Zatrzymuje się w losowej odległości, nie zawsze w tym samym miejscu
// Gdy ktoś zmieni tryb (np. !follow), farma przerywa i nie nadpisuje nowego celu.
// Zmiana celu przez coś innego niż komenda jest ponawiana (kilka razy).
const cancelled = bot => typeof bot.__farmCancel === "function" && bot.__farmCancel();
const near = async (bot, pos, range, sloppy = 1) => {
  for (let attempt = 0; ; attempt++) {
    if (cancelled(bot)) throw new Error("cancelled");
    try {
      return await bot.pathfinder.goto(new goals.GoalNear(pos.x, pos.y, pos.z, range + Math.floor(Math.random() * (sloppy + 1))));
    } catch (err) {
      if (err.name !== "GoalChanged" || cancelled(bot) || attempt >= 2) throw err;
      console.log("[farm] cel zmieniony, ponawiam:", bot.__lastGoalSetBy || "?");
    }
  }
};
const find = (bot, matching) => bot.findBlock({ matching, maxDistance: 24, useExtraInfo: true });

// Cele, przy których coś poszło nie tak (np. nieosiągalne): pomijane przez minutę,
// żeby jeden zły blok nie blokował całej farmy.
const badTargets = new Map();
const keyOf = pos => `${pos.x},${pos.y},${pos.z}`;
const markBad = pos => badTargets.set(keyOf(pos), Date.now() + 60000);
const isBad = pos => {
  const until = badTargets.get(keyOf(pos));
  if (!until) return false;
  if (until < Date.now()) { badTargets.delete(keyOf(pos)); return false; }
  return true;
};

// findBlocks po id jest tańsze niż funkcja sprawdzająca każdy blok.
// Przegląda do 512 najbliższych bloków (dekoracyjne dynie nie zasłaniają prawdziwych),
// wybiera losowo spośród 3 najbliższych pasujących.
function nearestMatching(bot, names, test, maxDistance = 20) {
  const ids = names.map(n => bot.registry.blocksByName[n]?.id).filter(id => id !== undefined);
  const hits = [];
  for (const pos of bot.findBlocks({ matching: ids, maxDistance, count: 512 })) {
    if (isBad(pos)) continue;
    const block = bot.blockAt(pos);
    if (block && test(block)) hits.push(block);
    if (hits.length >= 3) break;
  }
  return hits.length ? hits[Math.floor(Math.random() * hits.length)] : null;
}

const bestAxe = bot => {
  for (const name of AXES) {
    const item = bot.inventory.items().find(i => i.name === name);
    if (item) return item;
  }
  return null;
};

async function breakBlock(bot, block, tool = null) {
  if (tool) await bot.equip(tool, "hand").catch(() => {});
  await humanLookAt(bot, block.position.offset(0.5, 0.5, 0.5), 0.25);
  await pause(120, 600);
  await bot.dig(block, "ignore");
}

async function plant(bot, soil, seedName) {
  const seed = bot.inventory.items().find(i => seedName ? i.name === seedName : SEEDS.includes(i.name));
  if (!seed) return false;
  await bot.equip(seed, "hand");
  await humanLookAt(bot, soil.position.offset(0.5, 1, 0.5), 0.3);
  await pause(100, 500);
  await bot.placeBlock(soil, soil.position.offset(0, 1, 0).minus(soil.position));
  return true;
}

// Pełny ekwipunek: odkłada plony do skrzyni, zostawia nasiona i trochę jedzenia
async function deposit(bot) {
  const block = find(bot, b => b.name === "chest");
  if (!block) return false;
  await near(bot, block.position, 2);
  const chest = await bot.openContainer(block);
  const kept = new Set();
  const foodLeft = { ...KEEP_FOOD };
  try {
    for (const item of bot.inventory.items()) {
      if (!PRODUCE.includes(item.name)) continue;
      let count = item.count;
      if (SEEDS.includes(item.name) && !kept.has(item.name)) { kept.add(item.name); continue; }
      if (foodLeft[item.name] > 0) {
        const keep = Math.min(foodLeft[item.name], count);
        foodLeft[item.name] -= keep;
        count -= keep;
      }
      if (count > 0) await chest.deposit(item.type, null, count);
    }
  } finally {
    chest.close();
  }
  return true;
}

// Brak jedzenia: bierze do 12 sztuk z pobliskiej skrzyni, najlepsze najpierw
async function restockFood(bot, want = 12) {
  const block = find(bot, b => b.name === "chest");
  if (!block) return false;
  await near(bot, block.position, 2);
  const chest = await bot.openContainer(block);
  let left = want;
  try {
    const pts = i => bot.registry.foodsByName[i.name].foodPoints;
    const foods = chest.containerItems().filter(i => isGoodFood(bot, i.name)).sort((a, b) => pts(b) - pts(a));
    for (const item of foods) {
      if (left <= 0) break;
      const n = Math.min(left, item.count);
      await chest.withdraw(item.type, null, n);
      left -= n;
    }
  } finally {
    chest.close();
  }
  return left < want;
}

// Jedna czynność na wywołanie. Zwraca true, jeśli coś zrobiła.
let lastDeposit = Date.now();
const DEPOSIT_EVERY = 120000; // co 2 minuty odkłada plony do skrzyni
async function farmStep(bot) {
  const full = bot.inventory.emptySlotCount() < 2;
  const due = Date.now() - lastDeposit > DEPOSIT_EVERY;
  if (full || due) {
    lastDeposit = Date.now(); // także przy porażce, żeby nie próbować w kółko
    const hasProduce = bot.inventory.items().some(i => PRODUCE.includes(i.name));
    if (hasProduce) {
      try {
        if (await deposit(bot)) { console.log("[farm] odłożono plony do skrzyni"); return true; }
        console.log("[farm] brak skrzyni w zasięgu 24 bloków");
      } catch (err) { console.log("[farm] odkładanie nieudane:", err.message); }
    }
  }

  const ripe = nearestMatching(bot, Object.keys(CROPS),
    b => Number(b.getProperties().age) === CROPS[b.name].age);
  if (ripe) {
    const { seed } = CROPS[ripe.name];
    await near(bot, ripe.position, 1);
    await breakBlock(bot, ripe);
    await near(bot, ripe.position, 0); // zbiera drop
    await sleep(rand(300, 800));
    const soil = bot.blockAt(ripe.position.offset(0, -1, 0));
    if (soil?.name === "farmland") await plant(bot, soil, seed);
    return true;
  }

  // Dynie: tylko takie, które wyrosły przy łodydze (attached lub młoda łodyga; nie rusza ozdób i budowli)
  const pumpkin = nearestMatching(bot, ["pumpkin"],
    b => SIDES.some(([x, z]) => bot.blockAt(b.position.offset(x, 0, z))?.name?.endsWith("pumpkin_stem")), 32);
  if (pumpkin) {
    const p = pumpkin.position;
    console.log(`[farm] dynia ${p.x} ${p.y} ${p.z}`);
    try {
      await near(bot, p, 2);
      const still = bot.blockAt(p);
      if (still?.name === "pumpkin") {
        await breakBlock(bot, still, bestAxe(bot)); // siekiera, jeśli ją ma
        await near(bot, p, 1);
        await sleep(rand(300, 800));
      }
    } catch (err) {
      console.log(`[farm] dynia ${p.x} ${p.y} ${p.z} pominięta: ${err.message}`);
      markBad(p);
    }
    return true;
  }

  // Trzcina: ścina od drugiego bloku, dolny zostaje i odrasta
  const below = (b, n) => bot.blockAt(b.position.offset(0, -n, 0))?.name;
  const cane = nearestMatching(bot, ["sugar_cane"],
    b => below(b, 1) === "sugar_cane" && below(b, 2) !== "sugar_cane");
  if (cane) {
    await near(bot, cane.position, 2);
    await breakBlock(bot, cane);
    await near(bot, cane.position, 1);
    await sleep(rand(300, 800));
    return true;
  }

  if (bot.inventory.items().some(i => SEEDS.includes(i.name))) {
    const empty = nearestMatching(bot, ["farmland"],
      b => bot.blockAt(b.position.offset(0, 1, 0))?.name === "air");
    if (empty) {
      await near(bot, empty.position, 2);
      await plant(bot, empty);
      return true;
    }
  }
  return false;
}

module.exports = { farmStep, deposit, restockFood, nearestMatching };
