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
