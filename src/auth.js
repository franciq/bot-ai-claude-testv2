// Automatyczne /login i /register dla serwerów z AuthMe / nLogin / podobnych.
// Reaguje na komunikaty serwera (czat, title, actionbar), a gdy serwer milczy,
// i tak ponawia /login co kilka sekund, aż zobaczy komunikat o sukcesie.

const UNREGISTERED = /not registered|not been registered|nie jesteś zarejestrowany|nie masz konta|nie posiadasz konta|zarejestruj|\/reg(ister)?\b/;
const LOGIN_PROMPT = /\/log(in)?\b|\/l\b|zaloguj|please log ?in|you need to log ?in|login/;
const WRONG_PASS = /wrong password|incorrect password|invalid password|błędne hasło|bledne hasło|bledne haslo|nieprawidłowe hasło|niepoprawne hasło|złe hasło/;
const SUCCESS = /(successfully|successful|pomyślnie|pomyslnie|poprawnie)\s.*(log|regist|zalog|zarejestr)|(log|regist)\w*\s.*(successfully|successful)|zalogowano|zostałeś zalogowany|zostales zalogowany|zarejestrowano|logged in|authenticated|zalogowałeś|zalogowales/;

function createAuth({ bot, config, log = console.log, retryMs = 4000, maxAttempts = 8, minGapMs = 1500 }) {
  let done = false;
  let attempts = 0;
  let registered = 0;
  let timer = null;
  let delayed = [];
  let lastSent = 0;

  function chat(t) { try { bot.chat(t); } catch (e) { log(`[auth] błąd wysyłania: ${e.message}`); } }

  function send(kind) {
    if (done) return;
    if (!config.password) { log("[auth] brak MC_PASSWORD - nie mogę się zalogować"); return; }
    if (Date.now() - lastSent < minGapMs) return;
    if (kind === "register") {
      if (!config.autoRegister) { log("[auth] serwer chce rejestracji, ale AUTO_REGISTER wyłączone"); return; }
      if (registered >= 3) return;
      registered++;
      lastSent = Date.now();
      log("[auth] wysyłam /register");
      chat(`/register ${config.password} ${config.password}`);
    } else {
      if (config.autoLogin === false) { log("[auth] AUTO_LOGIN wyłączone"); return; }
      if (attempts >= maxAttempts) return;
      attempts++;
      lastSent = Date.now();
      log(`[auth] wysyłam /login (próba ${attempts})`);
      chat(`/login ${config.password}`);
    }
  }

  function onMessage(text) {
    if (done) return;
    const lower = String(text || "").toLowerCase();
    if (!lower.trim()) return;
    if (WRONG_PASS.test(lower)) { log("[auth] serwer: błędne hasło - sprawdź MC_PASSWORD"); return; }
    const prompt = /\/log|\/reg|zaloguj|zarejestruj|please log|please reg|use.*login|use.*register/.test(lower);
    if (!prompt && SUCCESS.test(lower)) {
      done = true;
      log("[auth] zalogowano");
      stop();
      return;
    }
    const unreg = UNREGISTERED.test(lower);
    const login = LOGIN_PROMPT.test(lower);
    if (unreg && !/\/log(in)?\b/.test(lower)) setTimeout(() => send("register"), 800);
    else if (login) setTimeout(() => send("login"), 800);
  }

  function start(delayMs = 2000) {
    done = false; attempts = 0; registered = 0; lastSent = 0;
    stop();
    // Awaryjnie, gdy serwer nic nie napisze: próbuj /login cyklicznie.
    timer = setInterval(() => send("login"), retryMs);
    timer.unref?.();
    const first = setTimeout(() => send("login"), delayMs);
    // Brak potwierdzenia po kilku próbach /login: konto mogło nie istnieć
    const t = setTimeout(() => { if (!done && registered === 0) send("register"); }, delayMs + 10000);
    t.unref?.();
    delayed = [first, t];
  }

  // Po rozłączeniu nic już nie wysyłamy (inaczej logi pokazują /login po "end").
  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    delayed.forEach(clearTimeout);
    delayed = [];
  }

  return { start, stop, onMessage, isDone: () => done };
}

module.exports = { createAuth };
