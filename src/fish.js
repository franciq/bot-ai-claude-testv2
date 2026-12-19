const { goals } = require("mineflayer-pathfinder");
const { deposit } = require("./farm");
const { humanLookAt, pause, rand } = require("./human");

// state.casting jest true tylko, gdy żyłka jest naprawdę zarzucona
async function fishStep(bot, spot, active, state) {
  if (bot.inventory.emptySlotCount() < 2) {
    await deposit(bot);
    await bot.pathfinder.goto(new goals.GoalBlock(Math.floor(spot.x), Math.floor(spot.y), Math.floor(spot.z)));
    if (bot.inventory.emptySlotCount() < 1) throw new Error("pełny ekwipunek, brak miejsca w skrzyni");
  }
  const rod = bot.inventory.items().find(i => i.name === "fishing_rod");
  if (!rod) throw new Error("brak wędki");

  // losowe miejsce na wodzie, nie zawsze to samo
  const waterId = bot.registry.blocksByName.water.id;
  const spots = bot.findBlocks({ matching: waterId, maxDistance: 7, count: 40 }).filter(p =>
    p.distanceTo(bot.entity.position) >= 3 && bot.blockAt(p.offset(0, 1, 0))?.name === "air");
  if (!spots.length) throw new Error("nie widzę wody w pobliżu");
  const water = spots[Math.floor(Math.random() * spots.length)];

  await bot.equip(rod, "hand");
  await humanLookAt(bot, water.offset(0.5, 1, 0.5), 1.0);
  await pause(200, 900);
  if (!active()) return;
  const timeout = setTimeout(() => bot.activateItem(), 60000); // zaciętą żyłkę zwija
  state.casting = true;
  try { await bot.fish(); }
  finally { state.casting = false; clearTimeout(timeout); }
}

module.exports = { fishStep };
