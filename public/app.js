const $ = (id) => document.getElementById('stage-' + id);
const store = {
  get(k) { try { return localStorage.getItem('dialect-bridge-' + k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem('dialect-bridge-' + k, v); } catch {} },
};
const MAX_SECONDS = 30;
const clock = (s) => '00:' + String(Math.min(59, Math.round(s))).padStart(2, '0');
const say = (text) => { $('status').textContent = text; };

/* ---------- Theme and dialogs ---------- */
function setDark(dark) {
  document.documentElement.classList.toggle('dark', dark);
  $('theme-icon').textContent = dark ? 'light_mode' : 'dark_mode';
  store.set('theme', dark ? 'dark' : 'light');
}
setDark(store.get('theme') === 'dark');
$('theme-btn').onclick = () => setDark(!document.documentElement.classList.contains('dark'));
$('light-btn').onclick = () => setDark(false);
$('dark-btn').onclick = () => setDark(true);

const settings = $('settings-modal'), about = $('about-modal');
let opener = null;
function openModal(modal, focusId) {
  opener = document.activeElement;
  modal.hidden = false;
  $(focusId).focus();
}
function closeModals() {
  settings.hidden = about.hidden = true;
  opener?.focus();
}
function openSettings() {
  $('backend-url').value = backend;
  openModal(settings, 'backend-url');
  listMics();
}
$('open-settings-btn').onclick = openSettings;
$('open-about-btn').onclick = () => openModal(about, 'done-about');
for (const id of ['close-settings', 'close-about', 'done-about']) $(id).onclick = closeModals;
for (const m of [settings, about]) m.addEventListener('mousedown', (e) => { if (e.target === m) closeModals(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !(settings.hidden && about.hidden)) closeModals(); });

/* ---------- Model on Colab (Gradio) ---------- */
let backend = store.get('backend');

function cleanUrl(value) {
  value = value.trim();
  if (!value) return '';
  try { return new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value).origin; } catch { return null; }
}

async function checkBackend(url) {
  try {
    const r = await fetch(url + '/config', { signal: AbortSignal.timeout(15000) });
    const config = await r.json();
    return config.dependencies.some((d) => d.api_name === 'voice_to_text');
  } catch { return false; }
}

async function showConnection(url = backend) {
  const badge = $('backend-badge'), note = $('backend-status');
  if (!url) {
    badge.textContent = 'Model not connected';
    note.textContent = 'Paste the new link each time you restart Colab.';
    return false;
  }
  badge.textContent = note.textContent = 'Checking model...';
  const ok = await checkBackend(url);
  badge.textContent = ok ? 'Model connected' : 'Model not reachable';
  note.textContent = ok ? 'Connected. The model is ready.' : 'Could not reach the model. Check that Colab is running and the link is the newest one.';
  return ok;
}

$('test-backend').onclick = () => {
  const url = cleanUrl($('backend-url').value);
  if (url === null) $('backend-status').textContent = 'That is not a valid link.';
  else showConnection(url);
};
$('save-settings').onclick = () => {
  const url = cleanUrl($('backend-url').value);
  if (url === null) { $('backend-status').textContent = 'That is not a valid link.'; return; }
  backend = url;
  store.set('backend', backend);
  store.set('mic', $('mic-select').value);
  showMic();
  showConnection();
  closeModals();
};

// Calls voice_to_text(audio, spoken, target) and returns [English, translation, engine]
async function askModel(wav, spoken, target) {
  const api = backend + '/gradio_api', signal = AbortSignal.timeout(300000);
  const form = new FormData();
  form.append('files', wav, 'speech.wav');
  const up = await fetch(api + '/upload', { method: 'POST', body: form, signal });
  if (!up.ok) throw new Error('upload');
  const [path] = await up.json();
  const call = await fetch(api + '/call/voice_to_text', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: [{ path, orig_name: 'speech.wav', meta: { _type: 'gradio.FileData' } }, spoken, target] }),
  });
  if (!call.ok) throw new Error('call');
  const { event_id } = await call.json();
  const events = await (await fetch(`${api}/call/voice_to_text/${event_id}`, { signal })).text();
  const done = events.match(/event: complete\r?\ndata: (.*)/);
  if (!done) throw new Error('model');
  return JSON.parse(done[1]);
}

/* ---------- Microphone ---------- */
async function listMics() {
  const select = $('mic-select'), saved = store.get('mic');
  const mics = ((await navigator.mediaDevices?.enumerateDevices().catch(() => [])) || [])
    .filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.label);
  select.replaceChildren(new Option('System default microphone', ''), ...mics.map((m) => new Option(m.label, m.deviceId)));
  select.value = mics.some((m) => m.deviceId === saved) ? saved : '';
}
async function showMic() {
  await listMics();
  $('mic-name').textContent = $('mic-select').selectedOptions[0].text;
}

// The model reads 16 kHz mono WAV, so every recording or file is converted to that first
async function toWav(blob) {
  const ctx = new AudioContext();
  let audio;
  try { audio = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { ctx.close(); }
  const seconds = Math.min(audio.duration, MAX_SECONDS);
  const off = new OfflineAudioContext(1, Math.max(1, Math.floor(seconds * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = audio; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return { wav: new Blob([v], { type: 'audio/wav' }), seconds };
}

let clip = null, recorder = null, starting = false, busy = false, english = '', urdu = '', urduFromModel = '';

function setBusy(on) {
  busy = on;
  for (const id of ['orb-btn', 'translate-btn', 'urdu-audio-btn', 'file', 'source', 'target']) $(id).disabled = on;
}

function showText(id, text, dir) {
  $(id).textContent = text;
  $(id).dir = dir;
}
function clearResults() {
  english = urdu = urduFromModel = '';
  showText('english-output', 'Your speech in English will appear here.', 'ltr');
  showText('target-output', 'The translation will appear here.', 'ltr');
  resetAudio();
}

async function useAudio(blob, word) {
  clearResults();
  clip = null;
  try {
    const { wav, seconds } = await toWav(blob);
    if (seconds < 0.5) { say('That was too short. Please try again.'); return; }
    clip = wav;
    $('timer').textContent = `${clock(seconds)} / ${clock(MAX_SECONDS)}`;
    say(`${word} ${clock(seconds)}. Choose Translate Now.`);
  } catch { say('This audio could not be read. Try a WAV or MP3 file.'); }
}

async function startRecording() {
  if (starting) return;
  starting = true;
  let stream;
  try {
    const id = store.get('mic');
    stream = await navigator.mediaDevices.getUserMedia({ audio: id ? { deviceId: { ideal: id } } : true });
  } catch (e) {
    say(e.name === 'NotAllowedError' ? 'Microphone is blocked. Allow it in your browser, then try again.' : 'No microphone found. Connect one or upload an audio file.');
    return;
  } finally { starting = false; }
  showMic();
  player.pause();
  const chunks = [], began = Date.now();
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const tick = setInterval(() => {
    const s = (Date.now() - began) / 1000;
    $('timer').textContent = `${clock(Math.min(Math.floor(s), MAX_SECONDS))} / ${clock(MAX_SECONDS)}`;
    if (s >= MAX_SECONDS) stopRecording();
  }, 200);
  recorder.onstop = async () => {
    clearInterval(tick);
    stream.getTracks().forEach((t) => t.stop());
    recorder = null;
    showOrb(false);
    setBusy(true);
    await useAudio(new Blob(chunks, { type: chunks[0]?.type }), 'Recorded');
    setBusy(false);
  };
  recorder.start();
  showOrb(true);
  say(`Recording in ${$('source').value}. Tap again to stop.`);
}
function stopRecording() { if (recorder?.state === 'recording') recorder.stop(); }
function showOrb(on) {
  $('orb-wrap').classList.toggle('stage-listening', on);
  $('orb-btn').setAttribute('aria-pressed', String(on));
  $('orb-icon').textContent = on ? 'graphic_eq' : 'mic';
  $('orb-label').textContent = on ? 'Listening...' : 'Tap to Speak';
  for (const id of ['translate-btn', 'urdu-audio-btn', 'file']) $(id).disabled = on;
}
$('orb-btn').onclick = () => (recorder ? stopRecording() : startRecording());
$('file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  setBusy(true);
  await useAudio(file, 'Loaded');
  setBusy(false);
};

/* ---------- Translate ---------- */
async function translate() {
  if (busy || recorder) return false;
  if (!clip) { say('Tap the green circle and speak first.'); return false; }
  if (!backend) { say('Connect the model in Settings first.'); openSettings(); return false; }
  const target = $('target').value;
  setBusy(true);
  $('translate-label').textContent = 'Translating...';
  say('Translating. The first one can take longer.');
  clearResults();
  try {
    // The notebook has no English option, so ask for Urdu and show the English text
    const [en, out, engine] = await askModel(clip, $('source').value, target === 'English' ? 'Urdu' : target);
    if (!out) { say(en || 'No speech was recognised. Please try again.'); return false; }
    english = en;
    if (target === 'English' || target === 'Urdu') urduFromModel = out;
    showText('english-output', en, 'ltr');
    showText('target-output', target === 'English' ? en : out, target === 'English' || target === 'Punjabi' ? 'ltr' : 'rtl');
    $('engine').textContent = target === 'English' ? 'Speech to English by our fine-tuned model' : `Translated by ${engine}`;
    $('backend-badge').textContent = 'Model connected';
    $('audio-status').textContent = 'Ready to generate Urdu audio';
    say('Done. You can now generate the Urdu audio.');
    return true;
  } catch {
    say('The model did not answer. Check that Colab is running and the link in Settings is the newest one.');
    showConnection();
    return false;
  } finally {
    $('translate-label').textContent = 'Translate Now';
    setBusy(false);
  }
}
$('translate-btn').onclick = translate;
$('target').onchange = () => { $('target-badge').textContent = 'Translation · ' + $('target').value; };
$('target').onchange();

/* ---------- Urdu voice ---------- */
const player = new Audio();
function showPlaying(on) {
  $('audio-bars').classList.toggle('audio-playing', on);
  $('play-urdu-icon').textContent = on ? 'pause' : 'play_arrow';
  $('play-urdu-btn').setAttribute('aria-label', on ? 'Pause Urdu audio' : 'Play Urdu audio');
}
player.onplay = () => showPlaying(true);
player.onpause = player.onended = () => showPlaying(false);
player.onloadedmetadata = () => { $('audio-time').textContent = clock(player.duration); };
function resetAudio() {
  player.pause();
  player.removeAttribute('src');
  $('play-urdu-btn').disabled = true;
  $('urdu-text').textContent = '';
  $('audio-time').textContent = '00:00';
  $('audio-status').textContent = 'Translate something first';
}
$('play-urdu-btn').onclick = () => (player.paused ? player.play() : player.pause());

async function requestAudio(body) {
  const r = await fetch('/api/urdu-audio', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, voice: $('voice').value }), signal: AbortSignal.timeout(60000),
  });
  const data = await r.json().catch(() => ({ error: 'The Urdu voice service did not answer.' }));
  return r.ok ? data : { error: data.error || 'The Urdu voice service did not answer.', step: data.step };
}

$('urdu-audio-btn').onclick = async () => {
  if (busy || recorder) return;
  if (!english && !(await translate())) return;
  setBusy(true);
  const en = english, label = $('urdu-audio-label');
  label.textContent = 'Generating...';
  player.pause();
  $('audio-status').textContent = 'Generating Urdu audio...';
  try {
    // Reuse the Urdu text if only the voice changed
    let source = 'Gemini';
    let data = await requestAudio(urdu ? { urdu } : { english: en });
    if (data.error && data.step === 'translate') {
      // Gemini is unavailable: use the model's own Urdu translation instead
      console.warn(data.error);
      $('audio-status').textContent = 'Gemini unavailable, using the model\'s Urdu...';
      urduFromModel ||= (await askModel(clip, $('source').value, 'Urdu'))[1];
      source = 'model';
      data = await requestAudio({ urdu: urduFromModel });
    }
    if (data.error) throw new Error(data.error);
    urdu = data.urdu;
    $('urdu-text').textContent = urdu;
    player.src = `data:${data.mime};base64,${data.audio}`;
    $('play-urdu-btn').disabled = false;
    $('audio-status').textContent = source === 'Gemini' ? 'Ready · Urdu by Gemini' : 'Ready · Urdu by the model (Gemini unavailable)';
    await player.play().catch(() => {});
  } catch (e) {
    $('audio-status').textContent = e.message && e.name === 'Error' ? e.message : 'Urdu audio failed. Please try again.';
  } finally {
    label.textContent = 'Generate Urdu Audio';
    setBusy(false);
  }
};
// A new voice needs new audio
$('voice').onchange = () => {
  if (!urdu) return;
  const text = urdu;
  resetAudio();
  $('urdu-text').textContent = text;
  $('audio-status').textContent = 'Voice changed. Generate the audio again.';
};

showMic();
showConnection();
