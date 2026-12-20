// Opening animation: letters from the four languages swirl together into the logo and
// "DialectBridge", burst, and both fly into the page heading. Click or press any key to skip it.
const root = document.documentElement;
const intro = document.getElementById('intro');
const app = document.getElementById('app');
const FORM = 1700, FLY = 2650, FLY_MS = 950;
const GLYPHS = [...'ابپتٹجچخدڈرڑسشعغفقکگلمنوہیےټډړږښګڼۍٻڀٿڄڃڇڏڌڊڦڳڱڻ'];

if (root.classList.contains('intro')) play().catch(finish);
else finish();

function finish() {
  root.classList.remove('intro', 'intro-fly');
  app.inert = false;
  intro.remove();
}

async function play() {
  app.inert = true;
  let skipped = false;
  const skip = () => { skipped = true; finish(); };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { if (intro.isConnected) skip(); }, { once: true });

  // Wait briefly for the heading font, so the letters have their final shape
  await Promise.race([document.fonts.load('900 80px "Red Hat Display"'), new Promise((r) => setTimeout(r, 900))]).catch(() => {});
  if (skipped) return;

  const words = [...intro.querySelectorAll('.intro-word')];
  const canvas = intro.querySelector('canvas'), ctx = canvas.getContext('2d');
  const W = innerWidth, H = innerHeight, scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = W * scale; canvas.height = H * scale;
  ctx.scale(scale, scale);
  const logo = intro.querySelector('.intro-logo');
  const particles = makeParticles(words, logo, W, H);
  const glyphs = Array.from({ length: W < 700 ? 45 : 100 }, () => ({
    char: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
    angle: Math.random() * 7, far: 0.25 + Math.random() * 0.75, size: 16 + Math.random() * 38, delay: Math.random() * 350,
  }));

  const began = performance.now();
  let burst = false;
  (function frame(now) {
    if (skipped || !intro.isConnected) return;
    const t = Math.max(0, now - began);
    draw(ctx, t, W, H, particles, glyphs);
    if (t >= FORM && !burst) { burst = true; intro.classList.add('intro-formed'); }
    if (t < FLY) requestAnimationFrame(frame);
    else fly([logo, ...words]);
  })(began);
  // Never leave the page covered, for example if the tab was in the background
  setTimeout(() => { if (!skipped && intro.isConnected) finish(); }, FLY + FLY_MS + 1500);
}

function makeParticles(words, logo, W, H) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const style = getComputedStyle(words[0]);
  g.font = `900 ${style.fontSize} ${style.fontFamily}`;
  g.letterSpacing = style.letterSpacing;
  g.textBaseline = 'middle';
  for (const w of words) {
    const r = w.getBoundingClientRect();
    g.fillText(w.textContent, r.left, r.top + r.height / 2);
  }
  for (const bar of logo.children) {
    const r = bar.getBoundingClientRect();
    g.fillRect(r.left, r.top, r.width, r.height);
  }
  const { data } = g.getImageData(0, 0, W, H), points = [];
  const step = W < 700 ? 2 : 4;
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    if (data[(y * W + x) * 4 + 3] < 128) continue;
    const angle = Math.random() * Math.PI * 2, far = Math.max(W, H) * (0.35 + Math.random() * 0.5);
    points.push({
      x, y, dx: W / 2 + Math.cos(angle) * far - x, dy: H / 2 + Math.sin(angle) * far - y,
      delay: 250 + Math.random() * 450, spin: 2 + Math.random() * 1.5, out: 0.2 + Math.random() * 0.9, angle,
      color: ['#34D399', '#6EE7B7', '#ECFDF5', '#10B981'][Math.floor(Math.random() * 4)],
    });
  }
  return points;
}

function draw(ctx, t, W, H, particles, glyphs) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';

  // Letters spiral into the centre
  ctx.textAlign = 'center';
  ctx.fillStyle = '#34D399';
  for (const g of glyphs) {
    const p = Math.min(1, Math.max(0, (t - g.delay) / 1300));
    if (p <= 0 || p >= 1) continue;
    const r = (1 - p * p) * g.far * Math.max(W, H) * 0.6, a = g.angle + p * p * 4;
    ctx.globalAlpha = Math.sin(p * Math.PI) * 0.85;
    ctx.font = `${g.size * (1.2 - p * 0.8)}px sans-serif`;
    ctx.fillText(g.char, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r * 0.7);
  }

  // Dust forms the name, then bursts outward
  const after = Math.max(0, t - FORM);
  const fade = Math.max(0, 1 - after / 850);
  if (fade > 0) for (const p of particles) {
    const k = Math.min(1, Math.max(0, (t - p.delay) / 950));
    if (k <= 0) continue;
    const left = (1 - k) ** 3, turn = left * p.spin, cos = Math.cos(turn), sin = Math.sin(turn);
    const push = after * p.out * (1 - after / 2400);
    ctx.globalAlpha = Math.min(1, k * 1.6) * fade;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x + (p.dx * cos - p.dy * sin) * left + Math.cos(p.angle) * push, p.y + (p.dx * sin + p.dy * cos) * left + Math.sin(p.angle) * push, 2, 2);
  }

  // Shockwaves
  for (const wait of [0, 130, 280]) {
    const s = (after - wait) / 900;
    if (s <= 0 || s >= 1) continue;
    ctx.globalAlpha = (1 - s) * 0.7;
    ctx.strokeStyle = '#6EE7B7';
    ctx.lineWidth = 10 * (1 - s) + 1;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, (1 - (1 - s) ** 3) * Math.max(W, H) * 0.65, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function fly(parts) {
  const targets = [...document.querySelectorAll('#stage-logo, #stage-title span')];
  const ease = 'cubic-bezier(0.7, 0, 0.15, 1)';
  root.classList.add('intro-fly');
  const moves = parts.map((part, i) => {
    const a = part.getBoundingClientRect(), b = targets[i].getBoundingClientRect();
    return part.animate([
      { transform: 'none', color: getComputedStyle(part).color },
      { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width}, ${b.height / a.height})`, color: getComputedStyle(targets[i]).color },
    ], { duration: FLY_MS, easing: ease, fill: 'forwards' }).finished;
  });
  intro.querySelector('.intro-back').animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLY_MS * 0.8, easing: 'ease-in', fill: 'forwards' });
  document.querySelectorAll('[data-rise]').forEach((el, i) => el.animate(
    [{ opacity: 0, transform: 'translateY(60px) scale(0.96)' }, { opacity: 1, transform: 'none' }],
    { duration: 750, delay: 350 + i * 110, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)', fill: 'backwards' },
  ));
  Promise.all(moves).then(finish, finish);
}
