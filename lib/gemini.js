// Shared by the server functions. The Gemini key stays on the server.
// The lite models answer in 1-3 seconds. The full Flash models can take longer than the time limit below.
const TEXT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
export const MAX_CHARS = 1500;

// Sends text with one instruction and returns the reply. A reply that fails `accept` counts as an error.
export async function askGemini(instruction, text, accept = () => true) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  let last;
  for (const model of TEXT_MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(9000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruction }] },
          contents: [{ role: 'user', parts: [{ text }] }],
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(`Gemini ${model}: ${data.error?.message || r.status}`);
      const reply = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
      if (!reply) throw new Error(`Gemini ${model} returned no text`);
      if (!accept(reply)) throw new Error(`Gemini ${model} returned an unusable reply`);
      return reply;
    } catch (e) { last = e; }
  }
  throw last;
}

// Only this website may use the key from a browser
export function sameSite(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
