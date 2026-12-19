const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const history = [];
let last = 0;

async function askGemini(botName, username, message) {
  if (Date.now() - last < 5000) return null; // limit zapytań
  last = Date.now();
  const user = { role: "user", parts: [{ text: `${username}: ${message}` }] };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `Jesteś graczem ${botName} na serwerze Minecraft. Pisz po polsku, krótko i luźno, jak zwykły gracz, jednym zdaniem. Nie wspominaj, kto jest właścicielem ani kto Cię prowadzi, i nie zaczynaj tematu bycia botem. Jeśli ktoś wprost zapyta, czy jesteś botem, odpowiedz krótko i nie zapewniaj, że jesteś człowiekiem. Nie obiecuj działań.` }] },
      contents: [...history, user]
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("")
    .replace(/\s+/g, " ").replace(/^[\s\/]+/, "").slice(0, 200); // nigdy komenda
  if (!text) return null;
  history.push(user, { role: "model", parts: [{ text }] });
  history.splice(0, history.length - 10);
  return text;
}

module.exports = { askGemini, enabled: Boolean(KEY) };
