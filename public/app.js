const $ = (id) => document.getElementById('stage-' + id);
const store = {
  get(k) { try { return localStorage.getItem('dialect-bridge-' + k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem('dialect-bridge-' + k, v); } catch {} },
};
const MAX_SECONDS = 30;
const clock = (s) => '00:' + String(Math.min(59, Math.round(s))).padStart(2, '0');
const say = (text) => { $('status').textContent = text; };

// Big words under the circle, changing while the app listens or works
const IDLE = 'Speak in your language';
const LISTENING = ['Listening', 'Recording', 'Still listening'];
const THINKING = ['Hooping', 'Tuning in', 'Untangling accents', 'Bridging dialects', 'Whisking words', 'Brewing meaning', 'Weaving sentences', 'Polishing grammar', 'Almost there'];
let wordTimer;
function showWords(list) {
  clearInterval(wordTimer);
  const el = $('words');
  el.classList.toggle('words-live', !!list);
  if (!list) { el.textContent = IDLE; return; }
  let i = 0;
  el.textContent = list[0] + '…';
  wordTimer = setInterval(() => { el.textContent = list[++i % list.length] + '…'; }, 2200);
}
function think(on) {
  $('orb-wrap').classList.toggle('stage-thinking', on);
  $('orb-icon').textContent = on ? 'graphic_eq' : 'mic';
  $('orb-label').textContent = on ? 'Processing' : 'Tap to Speak';
  showWords(on ? THINKING : null);
}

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
$('open-settings-btn').onclick = $('model-btn').onclick = openSettings;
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

function showBadge(text, state) {
  $('backend-badge').textContent = text;
  $('model-btn').dataset.state = state;
}

async function showConnection(url = backend) {
  const note = $('backend-status');
  if (!url) {
    showBadge('Model not connected', '');
    note.textContent = 'Paste the new link each time you restart Colab.';
    return false;
  }
  note.textContent = 'Checking model...';
  showBadge('Checking model...', '');
  const ok = await checkBackend(url);
  showBadge(ok ? 'Model connected' : 'Model not reachable', ok ? 'on' : 'off');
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

let clip = null, recorder = null, starting = false, busy = false, english = '';
// Per language: the model's own translation, and the text that was last read aloud
let fromModel = {}, spoken = {}, punjabiShown = '';
const audioLanguage = () => $('audio-language').value;

function setBusy(on) {
  busy = on;
  for (const id of ['orb-btn', 'translate-btn', 'audio-btn', 'file', 'source', 'target', 'audio-language', 'voice']) $(id).disabled = on;
}

function showText(id, text, dir) {
  $(id).textContent = text;
  $(id).dir = dir;
  // Letters of Pashto and Sindhi that Jameel Noori Nastaleeq does not have
  const extra = /[ټځڅډړږښګڼۍېۓٻڀٿٽٺڄڃڇڌڏڊڍڙڦڪڳڱڻ۾۽]/.test(text);
  $(id).classList.toggle('nastaliq', dir === 'rtl' && !extra);
  $(id).classList.toggle('nastaliq-full', dir === 'rtl' && extra);
}
function clearResults() {
  english = punjabiShown = '';
  fromModel = {};
  spoken = {};
  showText('english-output', 'Your speech in English will appear here.', 'ltr');
  showText('target-output', 'The translation will appear here.', 'ltr');
  for (const id of ['engine', 'copy-english', 'copy-target']) $(id).hidden = true;
  resetAudio();
}
for (const id of ['english', 'target']) {
  const button = $('copy-' + id), label = button.lastElementChild;
  button.onclick = async () => {
    try { await navigator.clipboard.writeText($(id + '-output').textContent); label.textContent = 'Copied'; } catch { label.textContent = 'Copy failed'; }
    setTimeout(() => { label.textContent = 'Copy'; }, 1500);
  };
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
  const stopFollowing = followVoice(stream);
  recorder.onstop = async () => {
    stopFollowing();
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
// Makes the circle glow with the loudness of the voice. Returns a function that stops it.
function followVoice(stream) {
  const ctx = new AudioContext(), analyser = ctx.createAnalyser(), wave = new Uint8Array(analyser.fftSize);
  ctx.createMediaStreamSource(stream).connect(analyser);
  let frame;
  (function loop() {
    analyser.getByteTimeDomainData(wave);
    const loud = Math.max(...wave.map((v) => Math.abs(v - 128))) / 128;
    $('orb-wrap').style.setProperty('--level', Math.min(1, loud * 1.6).toFixed(2));
    frame = requestAnimationFrame(loop);
  })();
  return () => { cancelAnimationFrame(frame); ctx.close(); $('orb-wrap').style.removeProperty('--level'); };
}
function stopRecording() { if (recorder?.state === 'recording') recorder.stop(); }
function showOrb(on) {
  $('orb-wrap').classList.toggle('stage-listening', on);
  $('orb-btn').setAttribute('aria-pressed', String(on));
  $('orb-icon').textContent = on ? 'graphic_eq' : 'mic';
  $('orb-label').textContent = on ? 'Tap to Stop' : 'Tap to Speak';
  $('orb-btn').setAttribute('aria-label', on ? 'Stop recording' : 'Tap to speak');
  showWords(on ? LISTENING : null);
  for (const id of ['translate-btn', 'audio-btn', 'file']) $(id).disabled = on;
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
// The model writes Punjabi in Gurmukhi. Returns it in Urdu script, or unchanged if that fails.
async function toUrduScript(text) {
  try {
    const r = await fetch('/api/punjabi-script', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }), signal: AbortSignal.timeout(25000),
    });
    return (r.ok && (await r.json()).text) || text;
  } catch { return text; }
}
async function translate() {
  if (busy || recorder) return false;
  if (!clip) { say('Tap the green circle and speak first.'); return false; }
  if (!backend) { say('Connect the model in Settings first.'); openSettings(); return false; }
  const target = $('target').value;
  setBusy(true);
  $('translate-label').textContent = 'Translating...';
  think(true);
  // The Urdu font is large, so start loading it while the model works
  if (target === 'Urdu' || target === 'Punjabi') document.fonts.load('28px "Jameel Noori Nastaleeq"', 'ا').catch(() => {});
  say('Translating. The first one can take longer.');
  clearResults();
  try {
    // The notebook has no English option, so ask for Urdu and show the English text
    const asked = target === 'English' ? 'Urdu' : target;
    const [en, out, engine] = await askModel(clip, $('source').value, asked);
    if (!out) { say(en || 'No speech was recognised. Please try again.'); return false; }
    const shown = target === 'English' ? en : target === 'Punjabi' ? await toUrduScript(out) : out;
    english = en;
    fromModel[asked] = out;
    if (target === 'Punjabi') punjabiShown = shown;
    showText('english-output', en, 'ltr');
    showText('target-output', shown, /[\u0600-\u06FF]/.test(shown) ? 'rtl' : 'ltr');
    $('engine').textContent = target === 'English' ? 'Speech to English by our fine-tuned model' : `Translated by ${engine}`;
    for (const id of ['engine', 'copy-english', 'copy-target']) $(id).hidden = false;
    showBadge('Model connected', 'on');
    $('audio-status').textContent = `Ready to generate ${audioLanguage()} audio`;
    say(`Done. You can now generate the ${audioLanguage()} audio.`);
    return true;
  } catch {
    say('The model did not answer. Check that Colab is running and the link in Settings is the newest one.');
    showConnection();
    return false;
  } finally {
    $('translate-label').textContent = 'Translate Now';
    think(false);
    setBusy(false);
  }
}
$('translate-btn').onclick = translate;
$('target').onchange = () => { $('target-badge').textContent = 'Translation · ' + $('target').value; };
$('target').onchange();

/* ---------- Voice ---------- */
const player = new Audio();
function showPlaying(on) {
  $('audio-bars').classList.toggle('audio-playing', on);
  $('play-icon').textContent = on ? 'pause' : 'play_arrow';
  $('play-btn').setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${audioLanguage()} audio`);
}
player.onplay = () => showPlaying(true);
player.onpause = player.onended = () => showPlaying(false);
player.onloadedmetadata = () => { $('audio-time').textContent = clock(player.duration); };
function resetAudio() {
  player.pause();
  player.removeAttribute('src');
  $('play-btn').disabled = true;
  $('audio-text').textContent = '';
  $('audio-time').textContent = '00:00';
  $('audio-status').textContent = 'Translate something first';
}
$('play-btn').onclick = () => (player.paused ? player.play() : player.pause());

// Takes { english } or { text } and returns { text, mime, audio } or { error, step }
async function requestAudio(lang, { english: en, text }) {
  const voice = $('voice').value, failed = `The ${lang} voice service did not answer.`;
  const [path, body] = lang === 'Urdu'
    ? ['/api/urdu-audio', { english: en, urdu: text, voice: voice === 'male' ? 'asad' : 'uzma' }]
    : lang === 'English' ? ['/api/urdu-audio', { english: en || text, language: lang, voice }]
    : ['/api/dialect-audio', { english: en, text, language: lang, voice }];
  const r = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  const data = await r.json().catch(() => ({ error: failed }));
  return r.ok && !data.error ? { ...data, text: data.text || data.urdu } : { error: data.error || failed, step: data.step };
}

$('audio-btn').onclick = async () => {
  if (busy || recorder) return;
  if (!english && !(await translate())) return;
  setBusy(true);
  const lang = audioLanguage();
  $('audio-label').textContent = 'Generating...';
  think(true);
  resetAudio();
  $('audio-status').textContent = `Generating ${lang} audio...`;
  try {
    // Reuse the text if only the voice changed, or if the model already translated into this language
    const ready = spoken[lang] || (lang !== 'Urdu' && fromModel[lang]);
    let data = await requestAudio(lang, ready ? { text: ready } : { english });
    if (data.error && data.step === 'translate') {
      // Gemini is unavailable: use the model's own translation instead
      console.warn(data.error);
      $('audio-status').textContent = `Using the model's ${lang}...`;
      fromModel[lang] ||= (await askModel(clip, $('source').value, lang))[1];
      data = await requestAudio(lang, { text: fromModel[lang] });
    }
    if (data.error) throw new Error(data.error);
    spoken[lang] = data.text;
    // The voice reads Gurmukhi, but the screen shows Punjabi in Urdu script
    if (lang === 'Punjabi') punjabiShown ||= await toUrduScript(data.text);
    showText('audio-text', lang === 'Punjabi' ? punjabiShown : data.text, lang === 'English' ? 'ltr' : 'rtl');
    player.src = `data:${data.mime};base64,${data.audio}`;
    $('play-btn').disabled = false;
    $('audio-status').textContent = `Ready · ${lang} by Dialect Bridge`;
    await player.play().catch(() => {});
  } catch (e) {
    $('audio-status').textContent = e.message && e.name === 'Error' ? e.message : `${lang} audio failed. Please try again.`;
  } finally {
    think(false);
    setBusy(false);
    showLanguage();
  }
};
function showLanguage() {
  const lang = audioLanguage();
  $('audio-title').textContent = `Listen in ${lang}`;
  $('audio-label').textContent = `Generate ${lang} Audio`;
  const [female, male] = $('voice').options;
  female.text = lang === 'Urdu' ? 'Uzma (female)' : 'Female';
  male.text = lang === 'Urdu' ? 'Asad (male)' : 'Male';
  showPlaying(!player.paused);
}
// A new language or voice needs new audio
$('audio-language').onchange = () => {
  resetAudio();
  showLanguage();
  if (english) $('audio-status').textContent = `Ready to generate ${audioLanguage()} audio`;
};
$('voice').onchange = () => {
  const text = $('audio-text').textContent;
  if (!text) return;
  resetAudio();
  showText('audio-text', text, audioLanguage() === 'English' ? 'ltr' : 'rtl');
  $('audio-status').textContent = 'Voice changed. Generate the audio again.';
};
showLanguage();

showMic();
showConnection();
