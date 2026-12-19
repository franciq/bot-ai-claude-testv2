const ai = require("./ai/gemini");

function createChat({ bot, config, memory, saveMemory, commands, helpers, tell }) {
  const botName = String(config.username || "bot").toLowerCase();

  // Odpowiedzi idą prywatnie do gracza (/msg), nie na publiczny czat
  function maybeReplyToMention(username, message) {
    const text = String(message || "");
    const lower = text.toLowerCase();

    if (!config.autoReplyWhenMentioned) return false;
    if (!lower.includes(botName)) return false;

    memory.notes = memory.notes || [];
    memory.notes.push({ text: `Wzmianka od ${username}: ${text}`, at: new Date().toISOString() });
    saveMemory(memory);

    if (lower.includes("diax") || lower.includes("diament")) {
      tell.toPlayer(username, "Zobaczę.");
      tell.toOwner(`${username} prosi o diamenty.`);
      return true;
    }
    if (lower.includes("pomoc")) {
      tell.toPlayer(username, "Okej.");
      tell.toOwner(`${username} potrzebuje pomocy.`);
      return true;
    }

    if (ai.enabled) {
      ai.askGemini(config.username, username, text)
        .then(reply => reply && tell.toPlayer(username, reply))
        .catch(err => console.log("[ai]", err.message));
      return true;
    }

    tell.toPlayer(username, "Co tam?");
    return true;
  }

  function onMessage(username, message) {
    if (!username || !message) return false;
    if (commands.handleCommand(username, message)) return true;
    if (maybeReplyToMention(username, message)) return true;
    if (helpers && typeof helpers.onChat === "function") {
      if (helpers.onChat({ username, message })) return true;
    }
    return false;
  }

  return { onMessage };
}

module.exports = { createChat };
