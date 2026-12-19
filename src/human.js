// Mniej robotyczne ruchy: płynne obroty głowy, lekka niedokładność, losowe pauzy.
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const clampPitch = p => Math.max(-1.4, Math.min(1.4, p));

// Obrót głowy w kilku krokach z łagodnym startem i hamowaniem
async function humanLook(bot, yaw, pitch, ms = rand(180, 450)) {
  if (!bot.entity) return;
  const sy = bot.entity.yaw, sp = bot.entity.pitch;
  const dy = ((yaw - sy + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; // krótsza droga
  const steps = Math.max(3, Math.round(ms / 50));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const wobble = i < steps ? rand(-0.015, 0.015) : 0;
    await bot.look(sy + dy * e + wobble, clampPitch(sp + (pitch - sp) * e + wobble), true);
    await sleep(ms / steps);
  }
}

// Patrzy w okolice punktu, nie dokładnie w niego
async function humanLookAt(bot, point, spread = 0.3) {
  if (!bot.entity) return;
  const eye = bot.entity.position.offset(0, bot.entity.height ?? 1.62, 0);
  const d = point.offset(rand(-spread, spread), rand(-spread, spread), rand(-spread, spread)).minus(eye);
  const yaw = Math.atan2(-d.x, -d.z);
  const pitch = Math.atan2(d.y, Math.sqrt(d.x * d.x + d.z * d.z));
  await humanLook(bot, yaw, pitch);
}

const pause = (a = 150, b = 700) => sleep(rand(a, b));

module.exports = { sleep, rand, humanLook, humanLookAt, pause };
