// Automatyczne jedzenie. Nigdy nie je rzeczy szkodliwych lub cennych.
const NEVER = new Set(["pufferfish", "poisonous_potato", "spider_eye", "suspicious_stew", "chorus_fruit",
  "golden_apple", "enchanted_golden_apple", "golden_carrot"]);
const LAST_RESORT = new Set(["rotten_flesh", "chicken"]);
const HUNGRY_AT = 14; // 7 udek

function foods(bot) {
  const list = bot.registry?.foodsByName || {};
  return bot.inventory.items().filter(i => list[i.name] && !NEVER.has(i.name))
    .map(i => ({ item: i, points: list[i.name].foodPoints, last: LAST_RESORT.has(i.name) }));
}

// Wybiera jedzenie, które się nie zmarnuje, a w razie braku najmniejsze
function pickFood(bot) {
  const all = foods(bot);
  const normal = all.filter(f => !f.last);
  const pool = normal.length ? normal : (bot.food <= 6 ? all : []);
  if (!pool.length) return null;
  const missing = 20 - bot.food;
  const fits = pool.filter(f => f.points <= missing).sort((a, b) => b.points - a.points);
  return (fits[0] || pool.sort((a, b) => a.points - b.points)[0]).item;
}

let lastWarn = 0;
const hasFood = bot => pickFood(bot) !== null;
const isGoodFood = (bot, name) =>
  Boolean(bot.registry?.foodsByName?.[name]) && !NEVER.has(name) && !LAST_RESORT.has(name);

async function eatIfHungry(bot, warn = () => {}) {
  if (typeof bot.food !== "number" || bot.food > HUNGRY_AT) return false;
  const item = pickFood(bot);
  if (!item) {
    if (bot.food <= 8 && Date.now() - lastWarn > 600000) {
      lastWarn = Date.now();
      warn("Jestem głodny, a nie mam jedzenia.");
    }
    return false;
  }
  try {
    await bot.equip(item, "hand");
    await bot.consume();
    return true;
  } catch (err) {
    console.log("[eat]", err.message);
    return false;
  }
}

module.exports = { eatIfHungry, pickFood, hasFood, isGoodFood, HUNGRY_AT };
