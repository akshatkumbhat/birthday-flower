'use strict';
// For Divija: narcissus and holly (the December birth flowers) built from
// ~150,000 coloured dots in 3D, with fine hairs along every edge.
// The bouquet grows and blooms when the page opens; a tap replays it.

const TAU = Math.PI * 2;
const canvas = document.getElementById('scene');
const hint = document.getElementById('hint');
const gl = canvas.getContext('webgl', { antialias: true });

// ---------- small maths ----------

let rngState = 1312; // 13/12
function random() {
  rngState ^= rngState << 13;
  rngState ^= rngState >>> 17;
  rngState ^= rngState << 5;
  return (rngState >>> 0) / 4294967296;
}
const range = (a, b) => a + (b - a) * random();
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const blend = (a, b, t) => add(a, mul(sub(b, a), t));
const jitter = k => [range(-k, k), range(-k, k), range(-k, k)];

// weighted sum of vectors: combo([v1, k1], [v2, k2], ...)
function combo(...terms) {
  const r = [0, 0, 0];
  for (const [v, k] of terms) { r[0] += v[0] * k; r[1] += v[1] * k; r[2] += v[2] * k; }
  return r;
}

// ---------- lighting (baked into each dot's colour) ----------

const LIGHT = unit([-0.45, 0.6, 0.66]);
const HALF = unit(add(LIGHT, [0, 0, 1]));

function lit(col, normal, gloss = 0) {
  let n = normal, d = dot(n, LIGHT);
  if (d < 0) { n = mul(n, -1); d = -d; }
  const k = (0.32 + 0.78 * d) * range(0.85, 1.12);
  const shine = gloss * Math.pow(Math.max(0, dot(n, HALF)), 28);
  return col.map(c => Math.min(1, c * k + shine));
}

// ---------- vertex store ----------
// Each vertex: open xyz, bud xyz, colour rgb, hair vector xyz,
// timing (appear, open start, open duration, seed), hair-tip flag.

const FLOATS = 17;
const layers = { dots: [], hairs: [], threads: [] };
const anchors = []; // sample of surface points, for the streak threads
const NONE = [0, 0, 0];

function emit(layer, open, shut, col, timing, hair = NONE, tip = 0) {
  layer.push(open[0], open[1], open[2], shut[0], shut[1], shut[2], col[0], col[1], col[2],
    hair[0], hair[1], hair[2], timing[0], timing[1], timing[2], random(), tip);
}

// a hair is one line; its tip is pushed out along `vec` as the flower opens
function emitHair(base, baseShut, vec, colRoot, colTip, timing) {
  emit(layers.hairs, base, baseShut, colRoot, timing, vec, 0);
  emit(layers.hairs, base, baseShut, colTip, timing, vec, 1);
}

// ---------- narcissus ----------

function frameAround(c, axis) {
  const z = unit(axis);
  const x = unit(cross(Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], z));
  return { c, x, y: cross(z, x), z };
}

// tilt: angle of the tepal from the flower's axis; curl: extra bend toward the tip
const OPEN = { tilt: 1.3, curl: 0.35, len: 1, wid: 1, cup: 0.16 };
const BUD = { tilt: 0.2, curl: 0.1, len: 0.5, wid: 0.5, cup: 0.6 };

const tepalWidth = u => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.85);

function tepalPoint(f, phi, L, W, shape, u, v, wave) {
  const radial = combo([f.x, Math.cos(phi)], [f.y, Math.sin(phi)]);
  const across = combo([f.x, -Math.sin(phi)], [f.y, Math.cos(phi)]);
  // walk along the curved midrib
  let r = 0.05 * L, h = 0;
  const steps = 6, step = (L * shape.len * u) / steps;
  for (let k = 0; k < steps; k++) {
    const s = ((k + 0.5) / steps) * u, a = shape.tilt + shape.curl * s * s;
    r += Math.sin(a) * step;
    h += Math.cos(a) * step;
  }
  const a = shape.tilt + shape.curl * u * u;
  const front = combo([radial, -Math.cos(a)], [f.z, Math.sin(a)]);
  const w = W * shape.wid * tepalWidth(u);
  const lift = shape.cup * w * v * v + 0.025 * L * Math.sin(u * 7 + wave + v * 1.7) * v;
  return combo([f.c, 1], [radial, r], [f.z, h], [across, v * w], [front, lift]);
}

function tepal(f, phi, L, W, timing, count, hairs) {
  const wave = range(0, TAU);
  const at = (u, v, shape) => tepalPoint(f, phi, L, W, shape, u, v, wave);
  const base = [0.8, 0.86, 0.5], ivory = [0.98, 0.96, 0.9], edge = [1, 0.99, 0.97];

  for (let i = 0; i < count; i++) {
    let u;
    do { u = random(); } while (random() > tepalWidth(u));
    const v = range(-1, 1);
    const p = at(u, v, OPEN);
    const du = u < 0.98 ? 0.01 : -0.01, dv = v < 0.98 ? 0.01 : -0.01;
    const normal = unit(cross(sub(at(u + du, v, OPEN), p), sub(at(u, v + dv, OPEN), p)));
    let col = blend(base, ivory, smooth(0, 0.22, u));
    col = blend(col, edge, smooth(0.7, 1, Math.abs(v)) * 0.7);
    if (Math.abs(Math.sin(v * 10 + u * 3)) < 0.07) col = mul(col, 0.9); // faint veins
    emit(layers.dots, p, at(u, v, BUD), lit(col, normal), timing);
    if (i % 12 === 0) anchors.push(p);
  }

  for (let i = 0; i < hairs; i++) {
    const u = range(0.08, 1), side = random() < 0.5 ? -1 : 1;
    const p = at(u, side, OPEN);
    const out = unit(add(sub(at(u, side * 1.25, OPEN), p), mul(sub(at(Math.min(1, u + 0.05), side, OPEN), p), 0.3)));
    const dir = unit(add(out, jitter(0.5)));
    const len = L * range(0.025, 0.08) * (random() < 0.07 ? 2 : 1);
    emitHair(p, at(u, side, BUD), mul(dir, len), [0.9, 0.88, 1], [1, 1, 1], timing);
  }
}

function corona(f, L, small, timing) {
  const count = small ? 450 : 3000;
  const rb = 0.07 * L, rt = (small ? 0.15 : 0.21) * L, depth = (small ? 0.07 : 0.2) * L;
  const ruffle = range(0, TAU);
  const inner = small ? [1, 0.93, 0.55] : [1, 0.78, 0.14];
  const rim = small ? [1, 0.82, 0.3] : [1, 0.4, 0.06];

  for (let i = 0; i < count; i++) {
    const s = random(), psi = range(0, TAU);
    const out = combo([f.x, Math.cos(psi)], [f.y, Math.sin(psi)]);
    const edge = smooth(0.78, 1, s);
    const rho = rb + (rt - rb) * Math.pow(s, 0.7) + 0.022 * L * edge * Math.sin(psi * 11 + ruffle);
    const open = combo([f.c, 1], [f.z, s * depth], [out, rho]);
    const shut = combo([f.c, 1], [f.z, s * depth * 0.35], [out, rho * 0.3]);
    emit(layers.dots, open, shut, lit(blend(inner, rim, edge), unit(combo([out, 1], [f.z, 0.35]))), timing);
  }
  // stamens peeking out of the cup
  for (let i = 0; i < (small ? 40 : 160); i++) {
    const psi = range(0, TAU), rr = rb * 0.7 * Math.sqrt(random());
    const p = combo([f.c, 1], [f.z, depth * range(0.3, 0.75)], [f.x, Math.cos(psi) * rr], [f.y, Math.sin(psi) * rr]);
    emit(layers.dots, p, combo([f.c, 1], [f.z, depth * 0.2]), lit([1, 0.88, 0.35], f.z), timing);
  }
}

function narcissus(c, axis, L, small, appearAt) {
  const f = frameAround(c, axis);
  const spin = range(0, TAU);
  for (let i = 0; i < 6; i++) {
    const inner = i % 2 === 1;
    // inner tepals sit just in front of the outer ones
    const fi = inner ? { ...f, c: add(c, mul(f.z, 0.012 * L)) } : f;
    const phi = spin + (i * TAU) / 6 + range(-0.08, 0.08);
    const len = L * (inner ? 0.9 : 1) * range(0.95, 1.05);
    const timing = [appearAt, appearAt + 0.5 + i * 0.06, 1.9];
    tepal(fi, phi, len, len * (inner ? 0.34 : 0.4), timing, small ? 1000 : 3300, small ? 90 : 300);
  }
  corona(f, L, small, [appearAt, appearAt + 0.8, 1.8]);
}

// ---------- stems, holly, berries ----------

function stem(a, ctrl, b, radius, count, appearAt, growFor) {
  for (let i = 0; i < count; i++) {
    const t = random(), m = 1 - t;
    const p = combo([a, m * m], [ctrl, 2 * m * t], [b, t * t]);
    const tan = unit(combo([sub(ctrl, a), 2 * m], [sub(b, ctrl), 2 * t]));
    const side = unit(cross(tan, [0, 0, 1])), up = cross(side, tan);
    const ang = range(0, TAU);
    const nrm = combo([side, Math.cos(ang)], [up, Math.sin(ang)]);
    const pos = add(p, mul(nrm, radius));
    const when = appearAt + t * growFor; // grows from a toward b
    emit(layers.dots, pos, pos, lit([0.22, 0.46, 0.16], nrm), [when, when, 0.01]);
  }
}

function hollyLeaf(base, dir, facing, L, appearAt) {
  const D = unit(dir), S = unit(cross(facing, D)), N = cross(D, S);
  const W = 0.24 * L;
  const outline = u => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.7);
  const at = (u, v) => {
    const spike = Math.pow(1 - Math.abs(Math.sin(Math.PI * 4 * u)), 5); // spines at u = 0.25, 0.5, 0.75
    const hw = W * outline(u) * (0.72 + 0.38 * spike);
    const off = 0.3 * W * Math.abs(v) // folded along the midrib
      + 0.22 * W * Math.sin(Math.PI * 4 * u) * v * Math.abs(v) // wavy edge
      + 0.12 * L * u * (1 - u); // gentle arch
    return combo([base, 1], [D, u * L], [S, v * hw], [N, off]);
  };
  const timing = u => [appearAt + u * 0.5, appearAt + u * 0.5, 0.7];
  const furled = p => blend(base, p, 0.08);

  for (let i = 0; i < 2600; i++) {
    let u;
    do { u = random(); } while (random() > outline(u));
    const v = range(-1, 1);
    const p = at(u, v);
    const du = u < 0.98 ? 0.01 : -0.01, dv = v < 0.98 ? 0.01 : -0.01;
    const nrm = unit(cross(sub(at(u + du, v), p), sub(at(u, v + dv), p)));
    let col = blend([0.03, 0.16, 0.05], [0.1, 0.33, 0.09], random() * 0.6 + 0.3 * u);
    if (Math.abs(v) < 0.05) col = blend(col, [0.55, 0.62, 0.25], 0.6);
    emit(layers.dots, p, furled(p), lit(col, nrm, 0.55), timing(u));
    if (i % 12 === 0) anchors.push(p);
  }

  const spine = [0.5, 0.62, 0.28], spineTip = [0.85, 0.9, 0.6];
  for (const u of [0.25, 0.5, 0.75]) for (const side of [-1, 1]) for (let k = 0; k < 10; k++) {
    const p = at(u, side);
    const d = unit(combo([S, side], [D, 0.35], [N, 0.25], [jitter(0.3), 1]));
    emitHair(p, furled(p), mul(d, L * range(0.04, 0.09)), spine, spineTip, timing(u));
  }
  for (let k = 0; k < 12; k++) {
    const p = at(1, 0);
    emitHair(p, furled(p), mul(unit(add(D, jitter(0.3))), L * range(0.04, 0.09)), spine, spineTip, timing(1));
  }
  for (let k = 0; k < 140; k++) {
    const u = range(0.05, 0.98), side = random() < 0.5 ? -1 : 1;
    const p = at(u, side);
    const d = unit(add(mul(S, side), jitter(0.5)));
    emitHair(p, furled(p), mul(d, L * range(0.015, 0.04)), [0.35, 0.5, 0.25], [0.7, 0.8, 0.55], timing(u));
  }
}

function berry(c, r, appearAt) {
  const timing = [appearAt, appearAt, 0.6];
  const cap = unit([0.2, 0.3, 0.93]);
  for (let i = 0; i < 280; i++) {
    const z = range(-1, 1), a = range(0, TAU), s = Math.sqrt(1 - z * z);
    const n = [s * Math.cos(a), s * Math.sin(a), z];
    const col = dot(n, cap) > 0.93 ? [0.12, 0.04, 0.03] : [0.8, 0.03, 0.06];
    emit(layers.dots, add(c, mul(n, r)), add(c, mul(n, r * 0.05)), lit(col, n, 0.9), timing);
  }
}

// ---------- the message ----------

function message(lines, family, appearAt) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d', { willReadFrequently: true });
  const px = 160;

  for (const line of lines) {
    const font = `700 ${px}px ${family}`;
    g.font = font;
    cv.width = Math.ceil(g.measureText(line.text).width) + 40;
    cv.height = Math.ceil(px * 1.5);
    g.font = font; // resizing the canvas resets its state
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText(line.text, cv.width / 2, cv.height / 2);

    const data = g.getImageData(0, 0, cv.width, cv.height).data;
    const filled = [];
    for (let i = 3; i < data.length; i += 4) if (data[i] > 140) filled.push((i - 3) / 4);
    const perUnit = Math.max(px / line.size, cv.width / 2.3); // keep each line within 2.3 units wide

    for (let k = 0; k < line.dots; k++) {
      const idx = filled[(random() * filled.length) | 0];
      const x = ((idx % cv.width) - cv.width / 2) / perUnit;
      const y = line.y - (((idx / cv.width) | 0) - cv.height / 2) / perUnit;
      const open = [x, y, 0.3 + range(-0.015, 0.015)];
      // each dot starts somewhere in a wide cloud and flies into place
      const a = range(0, TAU), z = range(-1, 1), s = Math.sqrt(1 - z * z), rr = range(0.6, 2.4);
      const shut = [s * Math.cos(a) * rr, s * Math.sin(a) * rr, z * rr];
      const col = mul(blend([1, 0.74, 0.32], [1, 0.95, 0.82], random()), range(0.75, 1.1)).map(c => Math.min(1, c));
      const start = appearAt + range(0, 0.6);
      emit(layers.dots, open, shut, col, [start, start + range(0.1, 0.5), 2.2]);
    }
  }
}

// faint horizontal threads between surface points at the same height
function threads(count, appearAt) {
  const bins = new Map(), bin = 0.025;
  for (const p of anchors) {
    const k = Math.round(p[1] / bin);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(p);
  }
  let made = 0;
  for (let tries = 0; made < count && tries < count * 40; tries++) {
    const a = anchors[(random() * anchors.length) | 0];
    const row = bins.get(Math.round(a[1] / bin));
    const b = row[(random() * row.length) | 0];
    const dx = Math.abs(a[0] - b[0]);
    if (dx < 0.25 || dx > 1.1) continue;
    const z = Math.min(a[2], b[2]) - range(0.25, 0.6);
    const g = range(0.3, 0.85), col = [g, g * 0.92, g * 0.82];
    const when = appearAt + range(0, 1.5);
    const t = [when, when, 0.01];
    emit(layers.threads, [a[0], a[1], z], [a[0], a[1], z], col, t);
    emit(layers.threads, [b[0], b[1], z], [b[0], b[1], z], col, t);
    made++;
  }
}

// ---------- the bouquet ----------

function buildScene(family) {
  const root = [0, -0.55, 0.05]; // where the stems are gathered
  const flowers = [
    { c: [-0.45, 0.72, 0.12], axis: [-0.35, 0.22, 0.91], L: 0.5 },
    { c: [0.42, 0.92, 0.05], axis: [0.32, 0.3, 0.9], L: 0.5 },
    { c: [0.05, 0.2, 0.32], axis: [0.04, 0.12, 1], L: 0.54 },
    { c: [-0.68, 1.36, -0.12], axis: [-0.2, 0.45, 0.87], L: 0.2, small: true },
    { c: [-0.4, 1.52, -0.18], axis: [0.05, 0.5, 0.86], L: 0.19, small: true },
    { c: [-0.95, 1.12, -0.08], axis: [-0.45, 0.3, 0.84], L: 0.18, small: true },
    { c: [0.9, 1.42, -0.15], axis: [0.35, 0.45, 0.82], L: 0.19, small: true },
  ];

  flowers.forEach((fl, i) => {
    const ax = unit(fl.axis);
    const end = sub(fl.c, mul(ax, 0.05 * fl.L));
    const ctrl = [end[0] * 0.35, (root[1] + end[1]) / 2, (root[2] + end[2]) / 2 - 0.1];
    const grow = range(0.9, 1.2);
    stem(root, ctrl, end, fl.small ? 0.009 : 0.016, fl.small ? 1200 : 2200, 0.1, grow);
    narcissus(fl.c, ax, fl.L, !!fl.small, 0.1 + grow + i * 0.12);
  });

  for (let k = 0; k < 7; k++) { // cut ends below the gathering point
    const end = [range(-0.12, 0.12), root[1] - range(0.22, 0.32), range(-0.05, 0.1)];
    stem(root, blend(root, end, 0.5), end, 0.012, 300, 0.1, 0.3);
  }

  [[155, 0.48], [200, 0.44], [25, 0.46], [-15, 0.42], [120, 0.38], [62, 0.36]].forEach(([deg, L], i) => {
    const a = (deg * Math.PI) / 180;
    hollyLeaf(add(root, [0, 0.05, 0.12]), [Math.cos(a), Math.sin(a), 0.25], [0, 0.25, 1], L, 0.3 + i * 0.08);
  });

  [[-0.1, -0.47, 0.3], [0.14, -0.5, 0.28], [0.02, -0.38, 0.34]].forEach((cl, i) => {
    for (let k = 0; k < 4; k++) {
      berry(add(cl, [range(-0.05, 0.05), range(-0.05, 0.05), range(0, 0.04)]), range(0.032, 0.042), 1.4 + i * 0.15 + k * 0.05);
    }
  });

  message([
    { text: 'Happy Birthday', size: 0.42, y: -1.1, dots: 9000 },
    { text: 'Divija', size: 0.55, y: -1.52, dots: 10000 },
  ], family, 3.6);

  threads(2800, 5.0);
}

// ---------- WebGL ----------

const VERT = `
attribute vec3 aOpen, aShut, aColor, aHair;
attribute vec4 aTime;   // appear, open start, open duration, seed
attribute float aTip;
uniform mat3 uTurn;
uniform float uClock, uLife, uFocal, uAspect, uDot, uAlpha;
varying vec4 vColor;

void main() {
  float shown = smoothstep(aTime.x, aTime.x + 0.3, uClock);
  if (shown <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    vColor = vec4(0.0);
    return;
  }
  float bloom = smoothstep(aTime.y, aTime.y + aTime.z, uClock);
  float seed = aTime.w;
  vec3 p = mix(aShut, aOpen, bloom);
  p += aTip * aHair * bloom * (0.85 + 0.3 * sin(uLife * 1.3 + seed * 37.0));

  // sway from the gathering point: the higher, the more it moves
  float h = max(p.y + 0.55, 0.0);
  float sway = 0.03 * h * sin(uLife * 0.6 + p.y * 0.9);
  p.x += sway;
  p.z += 0.4 * sway * cos(uLife * 0.45);
  // slow breathing plus a fine shimmer
  p += 0.01 * vec3(sin(uLife * 0.8 + p.y * 3.1 + seed), sin(uLife * 1.05 + p.x * 2.7), sin(uLife * 0.7 + (p.x + p.y) * 2.3));
  p += 0.0028 * vec3(sin(uLife * 3.3 + seed * 91.0), cos(uLife * 2.6 + seed * 57.0), 0.0);

  vec3 q = uTurn * p;
  float w = 6.0 - q.z;
  gl_Position = vec4(q.x * uFocal / uAspect, (q.y + 0.04) * uFocal, -q.z * 0.25 * w, w);
  gl_PointSize = uDot * 6.0 / w;
  vColor = vec4(aColor, uAlpha * shown * (1.0 - 0.45 * aTip));
}`;

const FRAG = `precision mediump float;
varying vec4 vColor;
void main() { gl_FragColor = vColor; }`;

function compile(type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function start(family) {
  buildScene(family);

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  const ATTRS = [['aOpen', 3], ['aShut', 3], ['aColor', 3], ['aHair', 3], ['aTime', 4], ['aTip', 1]];
  const loc = Object.fromEntries(ATTRS.map(([n]) => [n, gl.getAttribLocation(prog, n)]));
  const uni = {};
  for (const n of ['uTurn', 'uClock', 'uLife', 'uFocal', 'uAspect', 'uDot', 'uAlpha']) uni[n] = gl.getUniformLocation(prog, n);

  const upload = data => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { buf, count: data.length / FLOATS };
  };
  const buffers = { dots: upload(layers.dots), hairs: upload(layers.hairs), threads: upload(layers.threads) };

  const use = b => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    let off = 0;
    for (const [name, size] of ATTRS) {
      gl.enableVertexAttribArray(loc[name]);
      gl.vertexAttribPointer(loc[name], size, gl.FLOAT, false, FLOATS * 4, off * 4);
      off += size;
    }
  };

  let aspect = 1, focal = 1, dotSize = 2;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    aspect = canvas.width / canvas.height;
    focal = Math.min(6 / 2.05, (6 * aspect) / 1.32); // fit about ±1.32 wide, ±2.05 tall
    const unitPx = (focal / 6) * (canvas.height / 2);
    dotSize = Math.min(7, Math.max(1.5, unitPx / 115));
  }
  window.addEventListener('resize', resize);
  resize();

  // ?at=8 jumps the bloom ahead, which is handy for screenshots
  const skip = Number(new URLSearchParams(location.search).get('at')) || 0;
  const born = performance.now();
  let bloomStart = born - skip * 1000;

  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  let press = null;
  window.addEventListener('pointermove', e => {
    tilt.tx = (e.clientX / innerWidth) * 2 - 1;
    tilt.ty = (e.clientY / innerHeight) * 2 - 1;
  });
  window.addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  window.addEventListener('pointerup', e => {
    const tap = press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12 && performance.now() - press.t < 400;
    if (tap) bloomStart = performance.now();
    press = null;
  });

  function draw(now) {
    const clock = (now - bloomStart) / 1000, life = (now - born) / 1000;
    tilt.x += (tilt.tx - tilt.x) * 0.05;
    tilt.y += (tilt.ty - tilt.y) * 0.05;
    const yaw = 0.12 * Math.sin(life * 0.2) + tilt.x * 0.35;
    const pitch = 0.05 * Math.sin(life * 0.15 + 1) + tilt.y * 0.15;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    // pitch * yaw, column-major
    const turn = [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy];

    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    gl.uniformMatrix3fv(uni.uTurn, false, turn);
    gl.uniform1f(uni.uClock, clock);
    gl.uniform1f(uni.uLife, life);
    gl.uniform1f(uni.uFocal, focal);
    gl.uniform1f(uni.uAspect, aspect);
    gl.uniform1f(uni.uDot, dotSize);

    gl.disable(gl.BLEND);
    gl.uniform1f(uni.uAlpha, 1);
    use(buffers.dots);
    gl.drawArrays(gl.POINTS, 0, buffers.dots.count);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(uni.uAlpha, 0.16);
    use(buffers.threads);
    gl.drawArrays(gl.LINES, 0, buffers.threads.count);
    gl.uniform1f(uni.uAlpha, 0.75);
    use(buffers.hairs);
    gl.drawArrays(gl.LINES, 0, buffers.hairs.count);

    hint.classList.toggle('show', clock > 7 && clock < 13);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}

if (!gl) {
  hint.textContent = 'This needs WebGL, which is turned off in this browser.';
  hint.classList.add('show');
} else {
  // wait (briefly) for the script font so the message is drawn with it
  const family = '"Dancing Script", Georgia, serif';
  Promise.race([
    document.fonts.load(`700 160px ${family}`),
    new Promise(resolve => setTimeout(resolve, 2500)),
  ]).catch(() => {}).finally(() => start(family));
}
