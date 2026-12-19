// Anti-AFK w losowych odstępach, żeby nie było regularnego rytmu
function startAntiAfk(bot, intervalMs = 30000, skip = () => false) {
  if (!bot) return () => {};
  let timer = null;
  let stopped = false;

  const pulse = () => {
    if (stopped) return;
    if (bot.entity && !skip()) { // skok na grządce ją niszczy
      try {
        if (Math.random() < 0.7) {
          bot.setControlState("jump", true);
          setTimeout(() => bot.setControlState("jump", false), 150 + Math.random() * 200);
        }
        const a = (Math.random() - 0.5) * 1.2;
        setTimeout(() => bot.look(bot.entity.yaw + a, bot.entity.pitch + (Math.random() - 0.5) * 0.2, true), 300 + Math.random() * 600);
      } catch (err) {
        console.log("[antiAfk] błąd:", err.message);
      }
    }
    timer = setTimeout(pulse, intervalMs * (0.6 + Math.random() * 0.9));
  };

  timer = setTimeout(pulse, 2000);
  return () => { stopped = true; clearTimeout(timer); };
}

module.exports = { startAntiAfk };
