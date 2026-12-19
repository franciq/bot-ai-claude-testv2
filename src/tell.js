// Wszystko, co bot mówi sam z siebie, idzie przez /msg, nigdy na publiczny czat.
// Kolejka z odstępem chroni przed kickiem za spam.
function createTell(bot, config) {
  const queue = [];
  let timer = null;
  const clean = t => String(t).replace(/[\r\n]+/g, " ").slice(0, 200);

  function pump() {
    if (timer || !queue.length) return;
    const line = queue.shift();
    try { bot.chat(line); } catch (err) { console.log("[tell]", err.message); }
    timer = setTimeout(() => { timer = null; pump(); }, 1300);
  }

  function toPlayer(name, text) {
    if (!name || !text) return;
    queue.push(`/msg ${name} ${clean(text)}`);
    if (queue.length > 20) queue.shift();
    pump();
  }

  const owner = () => (config.owners && config.owners[0]) || config.ownerUsername;
  const toOwner = text => toPlayer(owner(), text);

  return { toPlayer, toOwner, stop() { clearTimeout(timer); timer = null; queue.length = 0; } };
}

module.exports = { createTell };
