// Flower Flow: thousands of particles drift through a noise field and paint
// with the colours of a hidden source picture (a code-drawn lily, or a photo).

const view = document.getElementById('view');
const ctx = view.getContext('2d');
const src = document.createElement('canvas');
const sctx = src.getContext('2d', { willReadFrequently: true });

const ui = {};
for (const id of ['count', 'speed', 'fade', 'glow']) {
  ui[id] = document.getElementById(id);
  const out = document.getElementById(id + 'Out');
  const show = () => { out.textContent = ui[id].value; };
  ui[id].addEventListener('input', show);
  show();
}

let W = 0, H = 0, dpr = 1;
let pixels = null;   // RGBA of the source picture
let edges = null;    // 0..1 edge strength per pixel
let photo = null;    // uploaded ImageBitmap, or null for the lily
let particles = [];
let t = 0;

// ---------- seeded random + value noise ----------

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = v => v * v * (3 - 2 * v);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const lerp = (a, b, k) => a + (b - a) * k;
  const plane = zz => lerp(
    lerp(hash(xi, yi, zz), hash(xi + 1, yi, zz), u),
    lerp(hash(xi, yi + 1, zz), hash(xi + 1, yi + 1, zz), u), v);
  return lerp(plane(zi), plane(zi + 1), w);
}

// ---------- the code-drawn lily ----------

function drawPetal(g, len, rand) {
  const wd = len * 0.32;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.25, -wd, len * 0.75, -wd * 0.9, len, 0);
  g.bezierCurveTo(len * 0.75, wd * 0.9, len * 0.25, wd, 0, 0);
  const grad = g.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, '#4a0622');
  grad.addColorStop(0.25, '#a8114b');
  grad.addColorStop(0.7, '#d62f6d');
  grad.addColorStop(1, '#f2a3c4');
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = '#f7c6db';
  g.lineWidth = len * 0.015;
  g.stroke();

  // yellow-green throat stripe
  const stripe = g.createLinearGradient(0, 0, len * 0.5, 0);
  stripe.addColorStop(0, 'rgba(200, 220, 80, 0.95)');
  stripe.addColorStop(1, 'rgba(200, 220, 80, 0)');
  g.strokeStyle = stripe;
  g.lineWidth = len * 0.05;
  g.beginPath();
  g.moveTo(len * 0.04, 0);
  g.lineTo(len * 0.5, 0);
  g.stroke();

  // dark spots
  g.fillStyle = '#5c031d';
  for (let k = 0; k < 35; k++) {
    const px = len * (0.12 + rand() * 0.6);
    const maxY = wd * 0.6 * Math.sin(Math.PI * px / len);
    g.beginPath();
    g.arc(px, (rand() * 2 - 1) * maxY, len * (0.006 + rand() * 0.012), 0, Math.PI * 2);
    g.fill();
  }
}

function drawLily(g, x, y, r, rot, rand) {
  g.save();
  g.translate(x, y);
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate(rot + i * Math.PI / 3 + (i % 2 ? 0.1 : 0));
    drawPetal(g, r * (i % 2 ? 0.9 : 1), rand);
    g.restore();
  }
  // stamens with orange anthers
  for (let i = 0; i < 6; i++) {
    const a = rot + i * Math.PI / 3 + Math.PI / 6;
    const len = r * (0.7 + rand() * 0.2);
    const ex = Math.cos(a) * len, ey = Math.sin(a) * len;
    g.strokeStyle = '#c9d94c';
    g.lineWidth = r * 0.014;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(ex, ey);
    g.stroke();
    g.save();
    g.translate(ex, ey);
    g.rotate(a + Math.PI / 2);
    g.fillStyle = '#c4561d';
    g.beginPath();
    g.ellipse(0, 0, r * 0.055, r * 0.02, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.fillStyle = '#3d5a1c';
  g.beginPath();
  g.arc(0, 0, r * 0.05, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawLilies(g, w, h) {
  const rand = mulberry32(7);
  // the bouquet spans about 0.96s wide and 1.24s tall
  const s = Math.min(w * 0.95, h * 0.75);
  const cx = w / 2, cy = h / 2 - 0.13 * s;
  const flowers = [
    { x: cx - 0.2 * s, y: cy - 0.22 * s, r: 0.27 * s, rot: 0.3 },
    { x: cx + 0.2 * s, y: cy - 0.02 * s, r: 0.29 * s, rot: 1.1 },
    { x: cx - 0.1 * s, y: cy + 0.3 * s, r: 0.25 * s, rot: 2.0 },
  ];
  const base = { x: cx, y: cy + 0.75 * s };

  // stems
  g.strokeStyle = '#2f5a22';
  g.lineWidth = s * 0.012;
  for (const f of flowers) {
    g.beginPath();
    g.moveTo(base.x, base.y);
    g.quadraticCurveTo(base.x, (base.y + f.y) / 2, f.x, f.y);
    g.stroke();
  }
  // leaves
  g.fillStyle = '#4c7a2a';
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(base.x, base.y - s * (0.15 + i * 0.1));
    g.rotate((i % 2 ? 1 : -1) * (0.9 + rand() * 0.4));
    g.beginPath();
    g.ellipse(s * 0.09, 0, s * 0.1, s * 0.022, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  for (const f of flowers) drawLily(g, f.x, f.y, f.r, f.rot, rand);
}

// ---------- source picture -> pixels + edges ----------

function buildSource() {
  sctx.fillStyle = '#000';
  sctx.fillRect(0, 0, W, H);
  if (photo) {
    const k = Math.min(W / photo.width, H / photo.height);
    const w = photo.width * k, h = photo.height * k;
    sctx.drawImage(photo, (W - w) / 2, (H - h) / 2, w, h);
  } else {
    drawLilies(sctx, W, H);
  }
  pixels = sctx.getImageData(0, 0, W, H).data;

  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    lum[i] = 0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2];
  }
  edges = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = lum[i - W + 1] + 2 * lum[i + 1] + lum[i + W + 1]
               - lum[i - W - 1] - 2 * lum[i - 1] - lum[i + W - 1];
      const gy = lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1]
               - lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1];
      edges[i] = Math.min(1, Math.hypot(gx, gy) / 400);
    }
  }

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  for (const p of particles) spawn(p);
}

function isDark(i) {
  return pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2] < 45;
}

// ---------- particles ----------

function spawn(p) {
  for (let tries = 0; tries < 30; tries++) {
    p.x = Math.random() * W;
    p.y = Math.random() * H;
    if (!isDark((p.y | 0) * W + (p.x | 0))) break;
  }
  p.life = 20 + Math.random() * 80;
}

function setCount(n) {
  while (particles.length < n) {
    const p = {};
    spawn(p);
    particles.push(p);
  }
  particles.length = n;
}

function frame() {
  const fade = +ui.fade.value;
  const speed = +ui.speed.value * dpr;
  const glow = +ui.glow.value;
  const scale = 0.004 / dpr;

  ctx.fillStyle = `rgba(0, 0, 0, ${fade})`;
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round';
  t += 0.003;

  for (const p of particles) {
    const i = (p.y | 0) * W + (p.x | 0);
    if (isDark(i) || --p.life <= 0) { spawn(p); continue; }

    const a = noise(p.x * scale, p.y * scale, t) * Math.PI * 4;
    const nx = p.x + Math.cos(a) * speed;
    const ny = p.y + Math.sin(a) * speed;

    // mix toward pale lavender on edges for the glowing outline
    const e = edges[i] * glow;
    const r = pixels[i * 4] + (225 - pixels[i * 4]) * e;
    const g = pixels[i * 4 + 1] + (205 - pixels[i * 4 + 1]) * e;
    const b = pixels[i * 4 + 2] + (255 - pixels[i * 4 + 2]) * e;
    ctx.strokeStyle = `rgba(${r | 0}, ${g | 0}, ${b | 0}, 0.7)`;
    ctx.lineWidth = (0.8 + (1 - e) * 1.4) * dpr;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(nx, ny);
    ctx.stroke();

    // fine hairs sticking out of the edges
    if (e > 0.25 && Math.random() < e * 0.5) {
      const ha = Math.random() * Math.PI * 2;
      const hl = (3 + Math.random() * 10) * dpr;
      ctx.lineWidth = 0.6 * dpr;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(ha) * hl, p.y + Math.sin(ha) * hl);
      ctx.stroke();
    }

    p.x = nx;
    p.y = ny;
    if (p.x < 1 || p.y < 1 || p.x >= W - 1 || p.y >= H - 1) spawn(p);
  }
  requestAnimationFrame(frame);
}

// ---------- wiring ----------

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = view.width = src.width = Math.floor(innerWidth * dpr);
  H = view.height = src.height = Math.floor(innerHeight * dpr);
  buildSource();
}

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(resize, 150);
});

ui.count.addEventListener('input', () => setCount(+ui.count.value));

document.getElementById('upload').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    photo = await createImageBitmap(file);
  } catch {
    alert("This browser can't read that image. Try a JPG or PNG.");
    return;
  }
  buildSource();
});

document.getElementById('lily').addEventListener('click', () => {
  photo = null;
  buildSource();
});

const toggle = document.getElementById('toggle');
const panel = document.getElementById('panel');
function setPanel(open) {
  panel.hidden = !open;
  toggle.textContent = open ? 'Hide controls' : 'Show controls';
  toggle.setAttribute('aria-expanded', String(open));
}
toggle.addEventListener('click', () => setPanel(panel.hidden));
setPanel(innerWidth >= 600);

resize();
setCount(+ui.count.value);
requestAnimationFrame(frame);
