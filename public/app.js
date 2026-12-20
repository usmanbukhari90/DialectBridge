const $ = (id) => document.getElementById('stage-' + id);
const store = {
  get(k) { try { return localStorage.getItem('dialect-bridge-' + k) || ''; } catch { return ''; } },
  set(k, v) { try { localStorage.setItem('dialect-bridge-' + k, v); } catch {} },
};
const MAX_SECONDS = 30;
const clock = (s) => '00:' + String(Math.min(59, Math.round(s))).padStart(2, '0');
const say = (text) => { $('status').textContent = text; };
