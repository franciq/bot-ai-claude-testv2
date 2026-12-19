const { pathfinder, Movements, goals } = require("mineflayer-pathfinder");
const { farmStep, restockFood } = require("./farm");
const { fishStep } = require("./fish");
const { eatIfHungry, hasFood, HUNGRY_AT } = require("./survival");
const { sleep, rand, humanLook, humanLookAt } = require("./human");

const LABELS = { wander: "spacerowałem", follow: "szedłem za Tobą", stay: "stałem", farm: "farmiłem", fish: "łowiłem" };

function startBehavior(bot, { radius = 12, tell } = {}) {
  const moves = new Movements(bot);
  moves.canDig = false;          // nie niszczy bloków
  moves.allowParkour = false;    // skoki niszczą grządki
  moves.allowSprinting = false;
  moves.allow1by1towers = false; // nie stawia wież
  moves.scafoldingBlocks = [];   // nie buduje mostów
  bot.pathfinder.setMovements(moves);
  bot.pathfinder.thinkTimeout = 3000; // mniej CPU przy trudnych ścieżkach

  // Diagnostyka: kto zmienia cel pathfindera podczas farmy
  const rawSetGoal = bot.pathfinder.setGoal.bind(bot.pathfinder);
  bot.pathfinder.setGoal = (goal, dynamic) => {
    bot.__lastGoalSetBy = (new Error().stack.split("\n")[2] || "").trim();
    return rawSetGoal(goal, dynamic);
  };
  let inFarm = false;
  bot.__farmCancel = () => inFarm && mode !== "farm";

  let home = bot.entity.position.clone();
  let followName = null;
  let mode = "wander"; // wander | follow | stay | farm | fish
  let timer = null;
  let alive = true;
  let spot = null;
  let lastRestock = 0;
  let lastIdleNote = 0;
  const state = { casting: false };
  const warnOwner = msg => tell && tell.toOwner(msg);

  const nearestPlayer = () =>
    bot.nearestEntity(e => e.type === "player" && e.position.distanceTo(bot.entity.position) < 8);
  const reel = () => { if (state.casting) bot.activateItem(); };

  async function goBack(target) {
    try {
      const walk = bot.pathfinder.goto(new goals.GoalNear(target.x, target.y, target.z, 1));
      await Promise.race([walk, sleep(45000).then(() => { throw new Error("timeout"); })]);
      return true;
    } catch {
      bot.pathfinder.setGoal(null);
      return false;
    }
  }

  // Głodny bot przerywa łowienie, żeby zjeść
  const hungerWatch = setInterval(() => {
    if (state.casting && bot.food <= HUNGRY_AT && hasFood(bot)) bot.activateItem();
  }, 5000);

  const next = ms => { if (alive) timer = setTimeout(tick, ms); };

  async function tick() {
    if (!alive) return;
    try {
      if (bot.food <= HUNGRY_AT && !hasFood(bot) && Date.now() - lastRestock > 120000) {
        lastRestock = Date.now();
        if (await restockFood(bot) && mode === "fish" && spot) await goBack(spot);
      }
      await eatIfHungry(bot, warnOwner);
    } catch (err) { console.log("[survive]", err.message); }
    if (!alive) return;

    if (mode === "fish") {
      try { await fishStep(bot, spot, () => alive && mode === "fish", state); }
      catch (err) {
        console.log("[fish]", err.message);
        if (mode === "fish" && !/cancel/i.test(err.message)) { mode = "stay"; warnOwner(`Nie łowię: ${err.message}`); }
      }
      return next(rand(1500, 4500)); // po rybie chwila przerwy
    }
    if (mode === "farm") {
      let worked = false;
      inFarm = true;
      try { worked = await farmStep(bot); }
      catch (err) { console.log("[farm]", err.message); }
      finally { inFarm = false; }
      if (!worked && Date.now() - lastIdleNote > 300000) {
        lastIdleNote = Date.now();
        const p = bot.entity.position;
        console.log(`[farm] nic do zrobienia w pobliżu (${p.x.toFixed(0)} ${p.y.toFixed(0)} ${p.z.toFixed(0)})`);
        warnOwner("Farma: nie widzę dojrzałych upraw, dyń ani trzciny w pobliżu. Podejdź ze mną do farmy (!follow), potem napisz !farm.");
      }
      // brak pracy: rzadziej szukamy, bo szukanie bloków kosztuje CPU
      return next(worked ? rand(500, 1800) : rand(5000, 9000));
    }
    if (mode !== "follow" && !bot.pathfinder.isMoving()) {
      const player = nearestPlayer();
      const r = Math.random();
      try {
        if (player && r < 0.35) {
          await humanLookAt(bot, player.position.offset(0, 1.6, 0), 0.4);
        } else if (mode === "wander" && r < 0.7) {
          const x = home.x + rand(-radius, radius);
          const z = home.z + rand(-radius, radius);
          bot.pathfinder.setGoal(new goals.GoalNearXZ(x, z, rand(1, 3)));
        } else if (r < 0.88) {
          await humanLook(bot, bot.entity.yaw + rand(-1.6, 1.6), bot.entity.pitch + rand(-0.3, 0.3));
        } else if (r < 0.94) {
          bot.setControlState("jump", true);
          setTimeout(() => bot.setControlState("jump", false), rand(120, 260));
        } else {
          bot.swingArm();
        }
      } catch {}
    }
    next(rand(1500, 8000));
  }
  tick();

  const farm = () => { reel(); mode = "farm"; bot.pathfinder.setGoal(null); };
  const wander = () => { reel(); mode = "wander"; bot.pathfinder.setGoal(null); };

  return {
    follow(username) {
      const target = bot.players[username]?.entity;
      if (!target) return false;
      reel();
      followName = username;
      mode = "follow";
      bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true);
      return true;
    },
    fish() { mode = "fish"; spot = bot.entity.position.clone(); bot.pathfinder.setGoal(null); },
    farm,
    wander,
    stay() { reel(); mode = "stay"; bot.pathfinder.setGoal(null); },
    isBusy: () => mode === "farm" || mode === "fish",
    getMode: () => mode,

    // Śmierć: zapamiętuje, co robił, i zatrzymuje się do powrotu
    death() {
      const snap = { mode, followName, spot: spot ? spot.clone() : null, label: LABELS[mode] || mode };
      state.casting = false;
      mode = "stay";
      bot.pathfinder.setGoal(null);
      return snap;
    },
    // Po /home wraca do tego, co robił
    async resume(snap) {
      if (!snap || !alive) return null;
      home = bot.entity.position.clone();
      if (snap.mode === "follow") {
        const target = bot.players[snap.followName]?.entity;
        if (!target) return "stanie w miejscu, gracz jest niedostępny";
        followName = snap.followName;
        mode = "follow";
        bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true);
        return "śledzenie gracza";
      }
      if (snap.mode === "farm") { farm(); return "farmę"; }
      if (snap.mode === "wander") { wander(); return "spacer"; }
      if (snap.mode === "fish") {
        if (snap.spot && !(await goBack(snap.spot))) return "stoję, bo nie doszedłem do miejsca łowienia";
        spot = snap.spot ? snap.spot.clone() : bot.entity.position.clone();
        mode = "fish";
        return "łowienie";
      }
      return "stanie w miejscu";
    },
    stop() { alive = false; clearTimeout(timer); clearInterval(hungerWatch); }
  };
}

module.exports = { pathfinder, startBehavior };
