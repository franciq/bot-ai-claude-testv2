function createCommands({ bot, config, memory, saveMemory, helpers, tell }) {
  const prefix = config.chatPrefix || "!";
  const owners = (config.owners && config.owners.length ? config.owners : [config.ownerUsername || ""])
    .map(o => String(o).toLowerCase());
  const isOwner = username => Boolean(username) && owners.includes(String(username).toLowerCase());
  const reply = (username, text) => tell.toPlayer(username, text);

  function handleCommand(username, message) {
    const text = String(message || "").trim();
    if (!text) return false;
    const lower = text.toLowerCase();
    const mentionName = String(config.username || "bot").toLowerCase();
    const direct = lower.includes(mentionName) || lower.startsWith(prefix.toLowerCase());
    if (!direct) return false;
    if (!isOwner(username)) {
      if (helpers && typeof helpers.onMention === "function") helpers.onMention({ username, message: text, isOwner: false });
      return false;
    }
    const move = helpers && helpers.getBehavior && helpers.getBehavior();
    if (lower.startsWith(prefix.toLowerCase())) {
      const args = text.slice(prefix.length).trim().split(/\s+/);
      const cmd = (args.shift() || "").toLowerCase();
      if (["follow", "stay", "farm", "fish", "wander"].includes(cmd)) {
        if (!move) { reply(username, "Jeszcze się uruchamiam."); return true; }
        if (cmd === "follow") reply(username, move.follow(username) ? "Idę." : "Nie widzę cię.");
        if (cmd === "stay") { move.stay(); reply(username, "Czekam."); }
        if (cmd === "farm") { move.farm(); reply(username, "Biorę się za farmę."); }
        if (cmd === "fish") { move.fish(); reply(username, "Zarzucam wędkę."); }
        if (cmd === "wander") { move.wander(); reply(username, "To się przejdę."); }
        return true;
      }
      if (cmd === "help") { reply(username, prefix + "follow, " + ["stay", "wander", "farm", "fish", "status", "say", "note", "task", "stop"].map(c => prefix + c).join(", ")); return true; }
      if (cmd === "status") { reply(username, "Online. Tryb: " + (move ? move.getMode() : "start") + ". Zadań: " + (Array.isArray(memory.activeTasks) ? memory.activeTasks.length : 0) + "."); return true; }
      if (cmd === "say") { const line = args.join(" "); if (line) bot.chat(line); return true; }
      if (cmd === "note" || cmd === "task") {
        const value = args.join(" ");
        if (value) {
          const key = cmd === "note" ? "notes" : "activeTasks";
          memory[key] = memory[key] || [];
          memory[key].push({ text: value, by: username, at: new Date().toISOString() });
          saveMemory(memory); reply(username, cmd === "note" ? "Zapisałem." : "Przyjąłem zadanie.");
        }
        return true;
      }
      if (cmd === "stop") { reply(username, "Zamykam się."); setTimeout(() => process.exit(0), 1500); return true; }
      reply(username, "Nieznana komenda. Napisz " + prefix + "help.");
      return true;
    }
    if (move) {
      if (/^(chodź|chodz)(?:\s|$)/i.test(text)) { reply(username, move.follow(username) ? "Idę." : "Nie widzę cię."); return true; }
      if (/^(stój|stoj)(?:\s|$)/i.test(text)) { move.stay(); reply(username, "Czekam."); return true; }
      if (/^farmuj(?:\s|$)/i.test(text)) { move.farm(); reply(username, "Biorę się za farmę."); return true; }
      if (/^łów(?:\s|$)/i.test(text)) { move.fish(); reply(username, "Zarzucam wędkę."); return true; }
      if (/^spaceruj(?:\s|$)/i.test(text)) { move.wander(); reply(username, "To się przejdę."); return true; }
    }
    if (lower.includes("status")) { reply(username, "Jestem online."); return true; }
    if (helpers && typeof helpers.onMention === "function") return Boolean(helpers.onMention({ username, message: text, isOwner: true }));
    return false;
  }
  return { handleCommand, isOwner };
}
module.exports = { createCommands };
