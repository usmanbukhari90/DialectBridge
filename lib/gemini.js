// Shared by the server functions. The Gemini key stays on the server.
// The lite models answer in 1-3 seconds. The full Flash models can take longer than the time limit below.
const TEXT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
// Both voices usually answer in 4-6 seconds. The full 3.8 Flash voice sometimes took over a minute.
const VOICE_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview'];
export const MAX_CHARS = 1500;

// `reason` is a short code that is safe to send to the browser
const fail = (message, reason) => Object.assign(new Error(message), { reason });
export const reasonOf = (e) => e.reason || (e.name === 'TimeoutError' ? 'TIMEOUT' : 'NO_ANSWER');

// Tries each model in turn. `read` turns the parts of the reply into a result, or returns nothing to reject it.
async function callGemini(models, body, ms, read) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw fail('GEMINI_API_KEY is not set', 'KEY_MISSING');
  let last;
  for (const model of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(ms),
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) {
        const reason = data.error?.details?.find((d) => d.reason)?.reason || data.error?.status || `HTTP_${r.status}`;
        throw fail(`Gemini ${model}: ${data.error?.message || r.status}`, reason);
      }
      const result = read(data.candidates?.[0]?.content?.parts || []);
      if (!result) throw new Error(`Gemini ${model} returned no usable reply`);
      return result;
    } catch (e) { last = e; }
  }
  throw last;
}

// Sends text with one instruction and returns the reply. A reply that fails `accept` counts as an error.
export function askGemini(instruction, text, accept = () => true) {
  return callGemini(TEXT_MODELS, {
    systemInstruction: { parts: [{ text: instruction }] },
    contents: [{ role: 'user', parts: [{ text }] }],
  }, 9000, (parts) => {
    const reply = parts.filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
    return reply && accept(reply) ? reply : '';
  });
}

// Reads text aloud and returns a WAV file
export function speakGemini(text, voiceName) {
  return callGemini(VOICE_MODELS, {
    contents: [{ role: 'user', parts: [{ text }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } } },
  }, 19000, (parts) => {
    const sound = parts.filter((p) => p.inlineData?.data);
    if (!sound.length) return null;
    const type = sound[0].inlineData.mimeType;
    const bytes = Buffer.concat(sound.map((p) => Buffer.from(p.inlineData.data, 'base64')));
    // One model answers with a WAV file, the other with bare samples
    const { pcm, rate } = /wav/i.test(type) ? openWav(bytes) : { pcm: bytes, rate: Number(/rate=(\d+)/.exec(type)?.[1]) || 24000 };
    return pcm.length ? toWav(pcm, rate) : null;
  });
}

function openWav(wav) {
  let rate = 24000;
  for (let at = 12; at + 8 <= wav.length;) {
    const id = wav.toString('latin1', at, at + 4), size = wav.readUInt32LE(at + 4);
    if (id === 'fmt ') rate = wav.readUInt32LE(at + 12);
    if (id === 'data') return { pcm: wav.subarray(at + 8, at + 8 + size), rate };
    at += 8 + size + (size % 2);
  }
  return { pcm: Buffer.alloc(0), rate };
}

// 16-bit mono WAV. Vercel refuses replies over 4.5 MB, so audio longer than about a minute is stored at a lower rate.
function toWav(pcm, rate) {
  const MAX_BYTES = 3_100_000;
  if (pcm.length > MAX_BYTES) {
    const count = Math.floor(MAX_BYTES / 2), total = Math.floor(pcm.length / 2), step = total / count;
    const small = Buffer.alloc(count * 2);
    for (let i = 0; i < count; i++) {
      const at = i * step, a = Math.floor(at), b = Math.min(a + 1, total - 1);
      const first = pcm.readInt16LE(a * 2);
      small.writeInt16LE(Math.round(first + (pcm.readInt16LE(b * 2) - first) * (at - a)), i * 2);
    }
    pcm = small;
    rate = Math.round(rate / step);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

// Only this website may use the key from a browser
export function sameSite(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
