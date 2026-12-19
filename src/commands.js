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

    const isDirectMention =
      lower.includes(mentionName) ||
      lower.startsWith(prefix) ||
      lower.startsWith(`/msg ${mentionName}`);
    if (!isDirectMention) return false;

    // Zwykli gracze nie mają żadnych komend i nie dowiadują się, kto jest właścicielem
    if (!isOwner(username)) {
      if (helpers && typeof helpers.onMention === "function") {
        helpers.onMention({ username, message: text, isOwner: false });
      }
      return false;
    }

    const move = helpers && helpers.getBehavior && helpers.getBehavior();
    if (move) {
      if (/(chodź|chodz|!follow)/.test(lower)) {
        reply(username, move.follow(username) ? "Idę." : "Nie widzę cię.");
        return true;
      }
      if (/(stój|stoj|!stay)/.test(lower)) {
        move.stay();
        reply(username, "Czekam.");
        return true;
      }
      if (/(farmuj|!farm)/.test(lower)) {
        move.farm();
        reply(username, "Biorę się za farmę.");
        return true;
      }
      if (/(!fish|łów|low ryby)/.test(lower)) {
        move.fish();
        reply(username, "Zarzucam wędkę.");
        return true;
      }
      if (/(spaceruj|!wander)/.test(lower)) {
        move.wander();
        reply(username, "To się przejdę.");
        return true;
      }
    }

    if (lower.startsWith(prefix)) {
      const args = text.slice(prefix.length).trim().split(/\s+/);
      const cmd = (args.shift() || "").toLowerCase();

      if (cmd === "help") {
        reply(username, "!follow, !stay, !wander, !farm, !fish, !status, !say, !note, !task, !stop. Napisz do mnie /msg: napisz <tekst>");
        return true;
      }
      if (cmd === "status") {
        const taskCount = Array.isArray(memory.activeTasks) ? memory.activeTasks.length : 0;
        reply(username, `Online. Tryb: ${move ? move.getMode() : "start"}. Zadań: ${taskCount}.`);
        return true;
      }
      if (cmd === "say") {
        const line = args.join(" ");
        if (line) bot.chat(line); // jedyne polecenie, które celowo pisze publicznie
        return true;
      }
      if (cmd === "note" || cmd === "task") {
        const value = args.join(" ");
        if (value) {
          const key = cmd === "note" ? "notes" : "activeTasks";
          memory[key] = memory[key] || [];
          memory[key].push({ text: value, by: username, at: new Date().toISOString() });
          saveMemory(memory);
          reply(username, cmd === "note" ? "Zapisałem." : "Przyjąłem zadanie.");
        }
        return true;
      }
      if (cmd === "stop") {
        reply(username, "Zamykam się.");
        setTimeout(() => process.exit(0), 1500);
        return true;
      }
    }

    if (lower.includes("status")) {
      reply(username, "Jestem online.");
      return true;
    }

    if (helpers && typeof helpers.onMention === "function") {
      if (helpers.onMention({ username, message: text, isOwner: true })) return true;
    }
    return false;
  }

  return { handleCommand, isOwner };
}

module.exports = { createCommands };
