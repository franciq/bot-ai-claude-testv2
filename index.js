require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mineflayer = require("mineflayer");

const { loadMemory, saveMemory, flushMemory } = require("./src/memory");
const { createReconnect } = require("./src/reconnect");
const { startAntiAfk } = require("./src/antiAFK");
const { createCommands } = require("./src/commands");
const { createChat } = require("./src/chat");
const { createBrain } = require("./src/ai/brain");
const { pathfinder, startBehavior } = require("./src/behavior");
const { handleOwnerWhisper } = require("./src/whisper");
const { createTell } = require("./src/tell");
const { createAuth } = require("./src/auth");
const { sleep, rand } = require("./src/human");

const configPath = path.join(__dirname, "config.json");

function loadConfig() {
  const raw = fs.readFileSync(configPath, "utf8");
  const base = JSON.parse(raw);
  // OWNER_USERNAME może zawierać kilka nicków po przecinku
  const owners = String(process.env.OWNER_USERNAME || base.ownerUsername || "Frvnekkk")
    .split(",").map(s => s.trim()).filter(Boolean);

  return {
    ...base,
    host: process.env.MC_HOST || base.host,
    port: Number(process.env.MC_PORT || base.port || 25565),
    version: process.env.MC_VERSION || base.version || "1.21.8",
    username: process.env.BOT_USERNAME || base.username || "FranekBot",
    ownerUsername: owners[0],
    owners,
    password: process.env.MC_PASSWORD ?? base.password ?? "",
    autoLogin: String(process.env.AUTO_LOGIN ?? String(base.autoLogin ?? true)).toLowerCase() !== "false",
    autoRegister: String(process.env.AUTO_REGISTER ?? String(base.autoRegister ?? false)).toLowerCase() === "true",
    chatPrefix: process.env.CHAT_PREFIX || base.chatPrefix || "!",
    logLevel: process.env.LOG_LEVEL || "info"
  };
}

const config = loadConfig();
let memory = loadMemory();
memory.botName = config.username;
memory.ownerName = config.ownerUsername;
saveMemory(memory);

// express ładujemy tylko, gdy hosting wymaga health checka (oszczędza RAM)
const port = Number(process.env.PORT);
if (port) {
  const app = require("express")();
  app.get("/", (_req, res) => res.send("Minecraft AI Bot działa ✅"));
  app.listen(port, "0.0.0.0", () => console.log(`[web] health check on ${port}`));
}

let bot = null;
let antiAfkStop = null;
let behavior = null;
let reconnect = null;
let isShuttingDown = false;

function safeChat(text) {
  if (!bot || !bot.chat) return;
  try {
    bot.chat(String(text));
  } catch (err) {
    console.log("[chat] nie udało się wysłać wiadomości:", err.message);
  }
}

let auth = null;

function boot() {
  const currentConfig = loadConfig();
  console.log(`[bot] łączenie z ${currentConfig.host}:${currentConfig.port} jako ${currentConfig.username}`);

  bot = mineflayer.createBot({
    host: currentConfig.host,
    port: currentConfig.port,
    username: currentConfig.username,
    version: currentConfig.version,
    auth: "offline",
    // Musi być opcją: przypisanie po createBot nadpisuje plugin fizyki, gdy się ładuje.
    physicsEnabled: false,
    viewDistance: "tiny" // mniej chunków = mniej RAM i CPU
  });

  bot.loadPlugin(pathfinder);
  const tell = createTell(bot, currentConfig);

  reconnect = createReconnect(boot, currentConfig.reconnectDelayMs || 15000);

  const brain = createBrain({
    bot,
    config: currentConfig,
    memory,
    saveMemory
  });

  const commands = createCommands({
    bot,
    config: currentConfig,
    memory,
    saveMemory,
    tell,
    helpers: {
      getBehavior: () => behavior,
      onMention: ({ username, message, isOwner }) => {
        brain.rememberPlayer(username, { isOwner });

        if (isOwner) {
          if (String(message).toLowerCase().includes("zapisz")) {
            brain.note(`Polecenie od właściciela: ${message}`);
            tell.toOwner("Zapisane.");
            return true;
          }
        }
        return false;
      }
    }
  });

  const chat = createChat({
    bot,
    config: currentConfig,
    memory,
    saveMemory,
    tell,
    commands,
    helpers: {
      onChat: ({ username, message }) => {
        brain.rememberPlayer(username);
        if (String(message).toLowerCase().includes(currentConfig.ownerUsername.toLowerCase())) {
          return false;
        }
        return false;
      }
    }
  });

  // Serwer (limbo przed /login) wyrzuca za ruch ("invalid_player_movement"):
  // fizyka stoi, dopóki bot się nie zaloguje (albo minie 20 s).
  auth = null;
  const bootAt = Date.now();
  const physicsWait = setInterval(() => {
    if (!auth || auth.isDone() || Date.now() - bootAt > 20000) {
      if (auth || Date.now() - bootAt > 20000) { bot.physicsEnabled = true; clearInterval(physicsWait); console.log("[bot] fizyka włączona"); }
    }
  }, 500);
  bot.once("end", () => clearInterval(physicsWait));

  bot.once("spawn", () => {
    console.log("[bot] spawn");

    memory.lastSeen = new Date().toISOString();
    saveMemory(memory);

    if (antiAfkStop) antiAfkStop();
    antiAfkStop = startAntiAfk(bot, currentConfig.antiAfkIntervalMs || 30000, () => behavior?.isBusy());

    if (auth) auth.stop();
    auth = createAuth({ bot, config: currentConfig });
    console.log(`[auth] start (autoLogin=${currentConfig.autoLogin}, autoRegister=${currentConfig.autoRegister}, hasPassword=${Boolean(currentConfig.password)})`);
    auth.start(currentConfig.loginDelayMs || 2000);

    tell.toOwner("Jestem online.");

    // start po zalogowaniu
    const session = bot;
    setTimeout(() => {
      if (bot !== session || !session.entity) return;
      if (behavior) behavior.stop();
      behavior = startBehavior(session, { tell });
    }, (currentConfig.loginDelayMs || 3500) + 5000);
  });

  // Serwer blokuje komendy ("wczytujemy paczkę zasobów"), dopóki klient nie potwierdzi paczki
  bot.on("resourcePack", () => {
    setTimeout(() => {
      try { bot.acceptResourcePack(); console.log("[bot] paczka zasobów zaakceptowana"); }
      catch (err) { console.log("[bot] resource pack:", err.message); }
    }, 500);
  });

  bot.on("messagestr", (message) => {
    const text = String(message || "");
    const lower = text.toLowerCase();

    if (text.trim()) console.log("[server]", text.slice(0, 300));
    // Serwer CastleSMP: "[PW] Nick → Ty » treść" (mineflayer tego nie rozpoznaje jako whisper)
    const pw = /^\[PW\]\s+(\S+)\s*(?:→|->)\s*(?:Ty|You)\s*(?:»|>>?)\s*(.+)$/.exec(text.trim());
    if (pw) onPrivate(pw[1], pw[2]);
    if (auth) auth.onMessage(text);

    // Prosta próba wyciągnięcia nicku z wiadomości czatu.
    // Mineflayer zwykle podaje messagestr bez pewnej struktury, więc to jest heurystyka.
    const mentionOwner = currentConfig.owners.some(owner => lower.includes(owner.toLowerCase()));
    if (mentionOwner) {
      brain.note(`Wiadomość z wzmianką o właścicielu: ${text}`);
    }

    // Jeśli wiadomość wygląda jak zwykły czat, można odrzucić systemowe komunikaty
    if (lower.startsWith("[") || lower.includes("server")) {
      return;
    }
  });

  bot.once("end", () => { if (auth) auth.stop(); });
  bot.on("title", (t) => { const x = typeof t === "string" ? t : JSON.stringify(t); if (auth) auth.onMessage(x); });
  bot.on("actionBar", (m) => { if (auth) auth.onMessage(String(m)); });

  bot.on("chat", (username, message) => {
    if (username === bot.username) return;
    chat.onMessage(username, message);
  });

  const seenWhispers = new Map();
  function onPrivate(username, message) {
    // ten sam PW może przyjść dwa razy (natywny whisper + format serwera)
    const key = `${username}:${message}`;
    if (Date.now() - (seenWhispers.get(key) || 0) < 1500) return;
    seenWhispers.set(key, Date.now());
    if (username === bot.username) return;
    if (handleOwnerWhisper(username, message, currentConfig, safeChat)) return;
    // prywatna wiadomość jest zawsze do bota, więc nick nie jest potrzebny
    chat.onMessage(username, message.startsWith(currentConfig.chatPrefix) ? message : `${bot.username} ${message}`);
  }
  bot.on("whisper", onPrivate);

  bot.on("message", (jsonMsg) => {
    try {
      const txt = jsonMsg.toString();
      if (txt) {
        memory.lastSeen = new Date().toISOString();
        saveMemory(memory);
      }
    } catch {}
  });

  // Śmierć: zapamiętuje, co robił, po odrodzeniu pisze /home i wraca do pracy
  bot.on("death", () => {
    brain.note("Bot umarł.");
    const snap = behavior ? behavior.death() : null;
    tell.toOwner(snap ? `Zginąłem. Robiłem: ${snap.label}. Wracam /home.` : "Zginąłem.");
    const session = bot;
    bot.once("spawn", async () => {
      await sleep(rand(2000, 3500));
      if (bot !== session) return;
      safeChat("/home");
      await sleep(rand(5000, 8000)); // czas na teleport
      if (bot !== session || !behavior || !snap) return;
      const back = await behavior.resume(snap);
      if (back) tell.toOwner(`Jestem po /home. Wracam do: ${back}.`);
    });
  });

  bot.on("kicked", (reason) => {
    const text = typeof reason === "string" ? reason : (reason ? JSON.stringify(reason) : "kicked");
    let plain = text;
    try { plain = JSON.stringify(reason).match(/"text":"([^"]+)"/g)?.map(m => m.slice(8, -1)).join("") || text; } catch {}
    console.log("[bot] kicked:", plain.slice(0, 300));
    brain.note(`Kick: ${text}`);
  });

  bot.on("error", (err) => {
    console.log("[bot] error:", err.message);
    brain.note(`Error: ${err.message}`);
  });

  bot.on("end", () => {
    console.log("[bot] end");
    if (behavior) {
      behavior.stop();
      behavior = null;
    }
    tell.stop();
    if (antiAfkStop) {
      antiAfkStop();
      antiAfkStop = null;
    }

    if (!isShuttingDown && reconnect) {
      reconnect.scheduleReconnect("end");
    }
  });

}

function shutdown() {
  isShuttingDown = true;
  try {
    if (antiAfkStop) antiAfkStop();
  } catch {}
  try {
    if (reconnect) reconnect.stopReconnect();
  } catch {}
  try {
    if (bot) bot.quit("shutdown");
  } catch {}
  try { flushMemory(); } catch {}
  setTimeout(() => process.exit(0), 300);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

boot();
