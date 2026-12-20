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
