const fs = require("fs");
const path = require("path");

const memoryPath = path.join(__dirname, "..", "data", "memory.json");

function ensureMemoryFile() {
  const dir = path.dirname(memoryPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(memoryPath)) {
    fs.writeFileSync(memoryPath, JSON.stringify({
      botName: "FranekBot",
      ownerName: "Frvnekkk",
      lastSeen: null,
      knownPlayers: {},
      knownLocations: {},
      activeTasks: [],
      notes: []
    }, null, 2), "utf8");
  }
}

function loadMemory() {
  ensureMemoryFile();
  try {
    const raw = fs.readFileSync(memoryPath, "utf8");
    return JSON.parse(raw);
  } catch {
    return {
      botName: "FranekBot",
      ownerName: "Frvnekkk",
      lastSeen: null,
      knownPlayers: {},
      knownLocations: {},
      activeTasks: [],
      notes: []
    };
  }
}

// Zapis z opóźnieniem: czat może wywoływać zapis kilka razy na sekundę
let pending = null;
let flushTimer = null;

function saveMemory(memory) {
  pending = memory;
  if (flushTimer) return;
  flushTimer = setTimeout(flushMemory, 5000);
  if (flushTimer.unref) flushTimer.unref();
}

function flushMemory() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
  if (!pending) return;
  const memory = pending;
  pending = null;
  if (Array.isArray(memory.notes)) memory.notes = memory.notes.slice(-200);
  if (Array.isArray(memory.activeTasks)) memory.activeTasks = memory.activeTasks.slice(-50);
  ensureMemoryFile();
  const tmp = `${memoryPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(memory, null, 2), "utf8");
  fs.renameSync(tmp, memoryPath);
}

function updateMemory(mutator) {
  const memory = loadMemory();
  mutator(memory);
  memory.lastSeen = new Date().toISOString();
  saveMemory(memory);
  return memory;
}

process.on("exit", flushMemory);

module.exports = {
  loadMemory,
  saveMemory,
  flushMemory,
  updateMemory
};
