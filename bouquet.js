'use strict';
// For Divija: a bouquet of pink Stargazer lilies and red roses, with lily
// buds and greenery, built from about 410,000 coloured dots in 3D. It blooms
// from the centre outward when the page opens; a tap replays it.

const TAU = Math.PI * 2, DEG = Math.PI / 180, GOLDEN = 2.399963;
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

function frameAround(c, axis) {
  const z = unit(axis);
  const x = unit(cross(Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], z));
  return { c, x, y: cross(z, x), z };
}

// normal of a surface at(u, v) by finite differences
function surfaceNormal(at, u, v, p) {
  const du = u < 0.98 ? 0.01 : -0.01, dv = v < 0.98 ? 0.01 : -0.01;
  return unit(cross(sub(at(u + du, v), p), sub(at(u, v + dv), p)));
}

// ---------- the dome everything sits on ----------

const DOME_C = [0, 0.12, -0.45];
const DOME_R = 0.98;
const DOME = frameAround(DOME_C, [0, 0.08, 1]);
const domeDir = (polar, az) =>
  combo([DOME.z, Math.cos(polar)], [DOME.x, Math.cos(az) * Math.sin(polar)], [DOME.y, Math.sin(az) * Math.sin(polar)]);
const onDome = (dir, r) => add(DOME_C, mul(dir, r));

// ---------- lighting (baked into each dot's colour) ----------

const KEY = unit([-0.5, 0.65, 0.6]);
const HALF = unit(add(KEY, [0, 0, 1]));

// deeper inside the bouquet = darker, like the shadows between real flowers
function occlusion(p) {
  const d = Math.hypot(p[0] - DOME_C[0], p[1] - DOME_C[1], p[2] - DOME_C[2]);
  return 0.26 + 0.74 * smooth(DOME_R - 0.3, DOME_R + 0.12, d);
}

function lit(col, normal, p, gloss = 0) {
  const n = normal[2] < 0 ? mul(normal, -1) : normal; // use the side facing the viewer
  const diffuse = Math.max(0, (dot(n, KEY) + 0.35) / 1.35);
  const ao = occlusion(p);
  const k = (0.18 + 0.95 * diffuse) * ao * range(0.9, 1.08);
  const shine = gloss * Math.pow(Math.max(0, dot(n, HALF)), 30) * ao;
  return col.map(c => Math.min(1, c * k + shine));
}

// ---------- vertex store ----------
// Each vertex: open xyz, bud xyz, colour rgb, hair vector xyz,
// timing (appear, open start, open duration, seed), hair-tip flag, sway amount.

const FLOATS = 18;
const NONE = [0, 0, 0];
const makeLayer = () => ({ data: new Float32Array(FLOATS * 65536), size: 0 });
const layers = { dots: makeLayer(), hairs: makeLayer() };

function emit(layer, open, shut, col, timing, flex = 0, hair = NONE, tip = 0) {
  if (layer.size + FLOATS > layer.data.length) {
    const bigger = new Float32Array(layer.data.length * 2);
    bigger.set(layer.data);
    layer.data = bigger;
  }
  const d = layer.data;
  let i = layer.size;
  d[i++] = open[0]; d[i++] = open[1]; d[i++] = open[2];
  d[i++] = shut[0]; d[i++] = shut[1]; d[i++] = shut[2];
  d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2];
  d[i++] = hair[0]; d[i++] = hair[1]; d[i++] = hair[2];
  d[i++] = timing[0]; d[i++] = timing[1]; d[i++] = timing[2]; d[i++] = random();
  d[i++] = tip; d[i++] = flex;
  layer.size = i;
}
const dotAt = (open, shut, col, timing, flex) => emit(layers.dots, open, shut, col, timing, flex);

// ---------- roses ----------

function rosePoint(f, P, u, v, o) {
  const tilt = P.tilt * (0.2 + 0.8 * o);
  const roll = P.roll * (0.15 + 0.85 * o);
  const len = P.len * (0.62 + 0.38 * o);
  let r = P.base * (0.5 + 0.5 * o), h = 0;
  const steps = 6, step = (len * u) / steps;
  for (let k = 0; k < steps; k++) {
    const s = ((k + 0.5) / steps) * u, a = Math.min(1.9, tilt + roll * smooth(0.5, 1, s)); // never folds back past ~110°
    r += Math.sin(a) * step;
    h += Math.cos(a) * step;
  }
  // a petal has a real width, so near the centre it wraps further around
  const w = P.wid * (0.55 + 0.45 * o) * (0.45 + 0.55 * smooth(0, 0.5, u));
  const ang = P.phi + v * Math.min(1.4, w / (2 * Math.max(r, 0.004)));
  const rr = r + 0.025 * len * Math.sin(v * 3 + P.wave) * smooth(0.6, 1, u) + 0.04 * len * v * v * u;
  const cx = Math.cos(ang) * rr, cy = Math.sin(ang) * rr;
  // plain arithmetic: this runs over a million times while building
  return [
    f.c[0] + f.z[0] * h + f.x[0] * cx + f.y[0] * cy,
    f.c[1] + f.z[1] * h + f.x[1] * cx + f.y[1] * cy,
    f.c[2] + f.z[2] * h + f.x[2] * cx + f.y[2] * cy,
  ];
}

function rose(c, axis, R, when, dotsTotal) {
  const f = frameAround(c, axis);
  const N = 26, spin = range(0, TAU);
  const petals = [];
  let weight = 0;
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1);
    const P = {
      t,
      phi: spin + k * GOLDEN,
      base: R * (0.015 + 0.12 * t),
      len: R * (0.38 + 0.6 * t) * range(0.92, 1.08),
      wid: R * (0.3 + 0.75 * t),
      tilt: 0.22 + 0.75 * Math.pow(t, 1.4), // inner petals stand up, outer ones open out
      roll: 0.35 + 0.8 * Math.pow(t, 1.2), // how far the top edge rolls back
      wave: range(0, TAU),
    };
    P.share = Math.pow(P.len * P.wid, 0.7); // inner petals get a fair share of dots
    weight += P.share;
    petals.push(P);
  }
  const dark = [0.28, 0, 0.03], red = [0.66, 0.03, 0.08], light = [0.86, 0.1, 0.13];
  for (const P of petals) {
    const timing = [when, when + 0.25 + (1 - P.t) * 0.6, 1.6];
    const at = (u, v) => rosePoint(f, P, u, v, 1);
    const count = Math.round((dotsTotal * P.share) / weight);
    for (let i = 0; i < count; i++) {
      const v = range(-1, 1), u = random() * (1 - 0.2 * v * v); // rounded petal top
      const p = at(u, v);
      let col = blend(dark, red, smooth(0, 0.25, u));
      // rolled top edges and side edges catch the light, which shows the spiral
      col = blend(col, light, Math.min(1, smooth(0.78, 1, u) * 0.5 + smooth(0.85, 1, Math.abs(v)) * 0.25 + 0.08 * P.t));
      col = mul(col, 0.85 + 0.15 * P.t);
      dotAt(p, rosePoint(f, P, u, v, 0), lit(col, surfaceNormal(at, u, v, p), p, 0.12), timing, 0.12);
    }
  }
  // the tightly wrapped heart, with a spiral of petal edges
  const heartR = 0.2 * R, heartH = 0.34 * R;
  for (let i = 0; i < dotsTotal * 0.12; i++) {
    const rho = heartR * Math.sqrt(random()), th = range(0, TAU), k = rho / heartR;
    const groove = ((th + spin) / TAU + rho / (0.06 * R)) % 1;
    const h = heartH * (0.85 + 0.35 * k);
    const p = combo([f.c, 1], [f.z, h], [f.x, Math.cos(th) * rho], [f.y, Math.sin(th) * rho]);
    const shut = combo([f.c, 1], [f.z, h * 0.6], [f.x, Math.cos(th) * rho * 0.5], [f.y, Math.sin(th) * rho * 0.5]);
    const col = groove < 0.2 ? mul(dark, 1.3) : blend(red, light, 0.25 * random());
    const n = unit(combo([f.z, 1], [f.x, Math.cos(th) * 0.4 * k], [f.y, Math.sin(th) * 0.4 * k]));
    dotAt(p, shut, lit(col, n, p, 0.1), [when, when + 0.25, 1.6], 0.12);
  }
}

// ---------- pink Stargazer lilies ----------
// Six pointed tepals (three wide inner ones, three narrower outer ones) rise
// from a narrow trumpet, open out and roll back at the tips. Pink with white
// edges, a crimson stripe down the middle, dark freckles and a green-gold throat.

const LILY = {
  white: [0.98, 0.9, 0.93], pink: [0.92, 0.3, 0.55], crimson: [0.74, 0.06, 0.3],
  throat: [0.7, 0.8, 0.42], spot: [0.42, 0.02, 0.14],
};

const tepalWidth = (T, u) => T.wid * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.85);

function tepalPoint(f, T, u, v) {
  let r = 0.035 * T.len, h = 0, a = 0.5;
  const steps = 8, step = (T.len * u) / steps;
  for (let k = 0; k < steps; k++) {
    a = 0.5 + (T.tip - 0.5) * Math.pow(((k + 0.5) / steps) * u, 1.7); // trumpet, then open, then roll back
    r += Math.sin(a) * step;
    h += Math.cos(a) * step;
  }
  const w = tepalWidth(T, u);
  const ang = T.phi + v * Math.min(0.52, w / (2 * Math.max(r, 0.004)));
  // the edges lift toward the inside (a channel down the middle) and ruffle near the rim
  const lift = 0.1 * w * v * v
    + 0.02 * T.len * Math.sin(u * 26 + T.wave + v) * smooth(0.7, 1, Math.abs(v)) * smooth(0.25, 0.6, u);
  const rr = r - Math.cos(a) * lift, hh = h + Math.sin(a) * lift;
  const cx = Math.cos(ang) * rr, cy = Math.sin(ang) * rr;
  return [
    f.c[0] + f.z[0] * hh + f.x[0] * cx + f.y[0] * cy,
    f.c[1] + f.z[1] * hh + f.x[1] * cx + f.y[1] * cy,
    f.c[2] + f.z[2] * hh + f.x[2] * cx + f.y[2] * cy,
  ];
}

// the same tepal folded into the closed bud: a long club with a pointed tip
function tepalBud(f, T, u, v) {
  const h = 0.62 * T.len * u;
  const r = 0.12 * T.len * Math.pow(Math.sin(Math.PI * Math.pow(u, 1.5)), 0.7) + 0.035 * T.len * (1 - u);
  const ang = T.phi + v * 0.55;
  return combo([f.c, 1], [f.z, h], [f.x, Math.cos(ang) * r], [f.y, Math.sin(ang) * r]);
}

function lily(c, axis, L, when) {
  const f = frameAround(c, axis);
  const spin = range(0, TAU);
  const timing = [when, when + 0.3, 1.8];
  for (let k = 0; k < 6; k++) {
    const inner = k % 2 === 1;
    const T = {
      phi: spin + k * (TAU / 6) + range(-0.08, 0.08),
      len: L * (inner ? 1 : 0.96) * range(0.95, 1.05),
      wid: L * (inner ? 0.44 : 0.33),
      tip: range(1.85, 2.25),
      wave: range(0, TAU),
      spots: [],
    };
    for (let s = 0; s < 40; s++) { // freckles, thickest toward the throat
      T.spots.push({ u: 0.1 + 0.45 * Math.pow(random(), 1.5), v: range(-0.6, 0.6), r: range(0.004, 0.009) });
    }
    const at = (u, v) => tepalPoint(f, T, u, v);
    const count = inner ? 2700 : 2100;
    for (let i = 0; i < count; i++) {
      let u;
      do { u = random(); } while (random() * T.wid > tepalWidth(T, u)); // more dots where the tepal is wider
      const v = range(-1, 1), av = Math.abs(v);
      const p = at(u, v);
      let col = blend(LILY.crimson, LILY.pink, Math.min(1, smooth(0, 0.5, av) * 0.8 + 0.2 * smooth(0.6, 1, u)));
      col = blend(col, LILY.white, smooth(0.5, 1, av) * (0.55 + 0.45 * smooth(0.2, 0.9, u)));
      col = blend(col, LILY.throat, (1 - smooth(0.03, 0.15, u)) * (1 - smooth(0.2, 0.7, av)));
      const half = tepalWidth(T, u) * 0.5;
      for (const s of T.spots) {
        const du = (u - s.u) * T.len, dv = (v - s.v) * half;
        if (du * du + dv * dv < s.r * s.r) { col = LILY.spot; break; }
      }
      dotAt(p, tepalBud(f, T, u, v), lit(col, surfaceNormal(at, u, v, p), p, 0.15), timing, 0.12);
    }
  }

  // six stamens arch out of the throat, each tipped with a rust-brown anther
  const inside = [when, when + 0.6, 1.6];
  for (let k = 0; k < 6; k++) {
    const phi = spin + k * (TAU / 6) + range(-0.15, 0.15);
    const radial = combo([f.x, Math.cos(phi)], [f.y, Math.sin(phi)]);
    const across = combo([f.x, -Math.sin(phi)], [f.y, Math.cos(phi)]);
    const len = L * range(0.62, 0.72);
    const filament = s => combo([c, 1], [f.z, len * (0.85 * s - 0.05 * s * s)], [radial, len * (0.38 * s + 0.12 * s * s)]);
    for (let i = 0; i < 140; i++) {
      const s = random(), p = add(filament(s), jitter(0.002));
      dotAt(p, blend(c, p, 0.4), lit(blend([0.62, 0.78, 0.5], [0.92, 0.95, 0.85], s), radial, p), inside, 0.15);
    }
    const tip = filament(1);
    for (let i = 0; i < 200; i++) { // the anther lies crosswise on the tip
      const z = range(-1, 1), t = range(0, TAU), q = Math.sqrt(1 - z * z);
      const p = combo([tip, 1], [across, z * 0.055 * L], [radial, q * Math.cos(t) * 0.016 * L], [f.z, q * Math.sin(t) * 0.016 * L]);
      const col = random() < 0.35 ? [0.75, 0.3, 0.07] : [0.48, 0.15, 0.05]; // pollen on a brown anther
      dotAt(p, blend(c, p, 0.4), lit(col, combo([radial, Math.cos(t)], [f.z, Math.sin(t)]), p, 0.05), inside, 0.15);
    }
  }

  // the pistil, a little longer, ending in a three-lobed stigma
  const lean = combo([f.x, range(-0.15, 0.15)], [f.y, range(-0.15, 0.15)]);
  const style = s => combo([c, 1], [f.z, L * 0.78 * s], [lean, L * 0.78 * s * s]);
  for (let i = 0; i < 150; i++) {
    const s = random(), p = add(style(s), jitter(0.002));
    dotAt(p, blend(c, p, 0.4), lit([0.6, 0.74, 0.48], f.x, p), inside, 0.15);
  }
  const top = style(1);
  for (let i = 0; i < 220; i++) {
    const z = range(-1, 1), t = range(0, TAU), q = Math.sqrt(1 - z * z);
    const r = 0.028 * L * (1 + 0.3 * Math.cos(3 * t));
    const n = combo([f.x, q * Math.cos(t)], [f.y, q * Math.sin(t)], [f.z, z]);
    const p = combo([top, 1], [f.x, q * Math.cos(t) * r], [f.y, q * Math.sin(t) * r], [f.z, z * 0.6 * r]);
    dotAt(p, blend(c, p, 0.4), lit(blend([0.42, 0.5, 0.24], [0.55, 0.22, 0.32], random()), n, p, 0.2), inside, 0.15);
  }
}

// a closed lily bud on a short stalk: a long green club blushing pink at the top
function lilyBud(base, dir, len, when) {
  const f = frameAround(base, dir);
  const spin = range(0, TAU), stalk = 0.07;
  const timing = [when, when + range(0.2, 0.5), 1.4];
  for (let i = 0; i < 120; i++) {
    const s = random(), p = add(add(base, mul(f.z, s * stalk)), jitter(0.003));
    dotAt(p, blend(base, p, 0.3), lit([0.3, 0.46, 0.2], f.x, p), timing, 0.2);
  }
  for (let i = 0; i < 2200; i++) {
    const u = random(), th = range(0, TAU);
    const ridge = Math.cos(3 * (th - spin)); // three seams where the tepals meet
    const r = 0.15 * len * Math.pow(Math.sin(Math.PI * Math.pow(u, 1.4)), 0.75) * (1 + 0.06 * ridge);
    const radial = combo([f.x, Math.cos(th)], [f.y, Math.sin(th)]);
    const p = combo([base, 1], [f.z, stalk + len * u], [radial, r]);
    let col = blend([0.38, 0.58, 0.28], [0.88, 0.4, 0.6], smooth(0.35, 0.9, u));
    if (ridge < -0.85) col = blend(col, [0.3, 0.5, 0.22], 0.5);
    const n = unit(combo([radial, 1], [f.z, 1.5 * smooth(0.6, 1, u) - 0.3]));
    dotAt(p, blend(base, p, 0.3), lit(col, n, p, 0.2), timing, 0.2 + 0.3 * u);
  }
}

// ---------- foliage ----------

function leaf(base, dir, facing, L, widthRatio, colA, colB, gloss, count, when) {
  const D = unit(dir), S = unit(cross(facing, D)), N = cross(D, S);
  const W = widthRatio * L;
  const outline = u => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.8);
  const at = (u, v) => combo([base, 1], [D, u * L], [S, v * W * outline(u) * 0.5],
    [N, 0.18 * W * Math.abs(v) + 0.1 * L * u * (1 - u) - 0.08 * L * u * u]);
  for (let i = 0; i < count; i++) {
    let u;
    do { u = random(); } while (random() > outline(u));
    const v = range(-1, 1);
    const p = at(u, v);
    let col = blend(colA, colB, random() * 0.6 + 0.4 * u);
    if (Math.abs(v) < 0.06) col = blend(col, [0.6, 0.66, 0.4], 0.35); // midrib
    dotAt(p, blend(base, p, 0.1), lit(col, surfaceNormal(at, u, v, p), p, gloss), [when, when + u * 0.4, 0.8], 0.25 * u);
  }
}

// silver-dollar eucalyptus: round leaves in opposite pairs along a stem
function eucalyptus(base, dir, facing, len, when) {
  const D = unit(dir), S = unit(cross(facing, D)), N = cross(D, S);
  for (let i = 0; i < 160; i++) {
    const t = random(), p = add(base, mul(D, t * len));
    dotAt(p, blend(base, p, 0.1), lit([0.35, 0.18, 0.15], N, p), [when, when + 0.2, 0.8], 0.3 * t);
  }
  for (let j = 0; j < 4; j++) {
    const t = 0.25 + j * 0.24, node = add(base, mul(D, t * len));
    const r = 0.062 * (1 - 0.3 * t);
    for (const side of [-1, 1]) {
      const lx = unit(combo([S, side], [D, 0.25], [N, 0.15]));
      const centre = add(node, mul(lx, r * 0.95));
      const ln = unit(combo([N, 1], [lx, -0.25]));
      const ly = unit(cross(ln, lx));
      for (let k = 0; k < 210; k++) {
        const rho = r * Math.sqrt(random()), th = range(0, TAU);
        const p = combo([centre, 1], [lx, rho * Math.cos(th)], [ly, rho * Math.sin(th)], [ln, (0.3 * rho * rho) / r]);
        const col = blend([0.26, 0.38, 0.36], [0.44, 0.55, 0.52], random() * 0.6 + 0.4 * (rho / r));
        dotAt(p, blend(base, p, 0.1), lit(col, ln, p, 0.03), [when, when + 0.2 + t * 0.4, 0.9], 0.3 + 0.5 * t);
      }
    }
  }
}

// dark greenery deep inside the dome, so gaps read as shadow rather than holes
function filler(count) {
  for (let i = 0; i < count; i++) {
    const polar = Math.acos(1 - random()), dir = domeDir(polar, range(0, TAU));
    const p = onDome(dir, DOME_R - 0.16 + random() * 0.08);
    const col = random() < 0.5 ? [0.1, 0.2, 0.07] : [0.22, 0.03, 0.06];
    const when = 0.1 + (polar / (Math.PI / 2)) * 1.4; // grows outward with the flowers
    dotAt(p, p, lit(col, dir, p), [when, when, 0.01], 0);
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
      dotAt(open, shut, col, [start, start + range(0.1, 0.5), 2.2], 0);
    }
  }
}

// ---------- the bouquet ----------

function buildScene(family) {
  const maxPolar = 80 * DEG;
  const whenAt = polar => 0.15 + (polar / maxPolar) * 1.4 + range(0, 0.25); // centre first

  filler(12000);

  // the lilies: one in the middle and a ring around it, none at the bottom near the message
  const lilyDirs = [[8, 90], [58, 20], [45, 90], [58, 160], [54, 210], [54, 330]].map(([polar, az]) => {
    const dir = domeDir(polar * DEG, az * DEG);
    lily(onDome(dir, DOME_R + 0.08), unit(add(add(dir, [0, 0, 0.7]), jitter(0.08))), range(0.42, 0.47), whenAt(polar * DEG) + 0.3);
    return dir;
  });

  // closed lily buds poking up and out past the rim
  for (const az of [2, 52, 70, 110, 128, 178]) {
    const polar = range(58, 72) * DEG, dir = domeDir(polar, (az + range(-6, 6)) * DEG);
    lilyBud(onDome(dir, DOME_R - 0.05), unit(add(add(dir, [0, 0.5, 0.25]), jitter(0.12))), range(0.26, 0.32), whenAt(polar));
  }

  // red roses on an even spiral over the rest of the dome
  const slots = 38;
  for (let i = 0; i < slots; i++) {
    const polar = Math.acos(1 - ((i + 0.5) / slots) * (1 - Math.cos(maxPolar)));
    const dir = domeDir(polar, i * GOLDEN + range(-0.15, 0.15));
    if (lilyDirs.some(d => dot(d, dir) > Math.cos(9 * DEG))) continue; // a lily's throat sits right here
    const facing = unit(add(add(dir, [0, 0, 0.45]), jitter(0.12))); // edge flowers turn partly toward the viewer
    rose(onDome(dir, DOME_R - 0.03), facing, range(0.22, 0.27), whenAt(polar), 5500);
  }

  const tangentOf = dir => unit(cross(dir, unit(jitter(1))));
  for (let i = 0; i < 34; i++) { // glossy green leaves tucked between the flowers
    const polar = Math.acos(1 - random() * (1 - Math.cos(88 * DEG)));
    const dir = domeDir(polar, range(0, TAU));
    leaf(onDome(dir, DOME_R - 0.07), add(mul(dir, 0.6), tangentOf(dir)), dir, range(0.24, 0.36), 0.42,
      [0.14, 0.32, 0.11], [0.3, 0.5, 0.2], 0.5, 700, whenAt(polar));
  }
  for (let made = 0; made < 12;) { // a collar of leaves around the rim, none at the bottom
    const polar = range(78, 95) * DEG, dir = domeDir(polar, range(0, TAU));
    if (dir[1] < -0.8) continue;
    made++;
    leaf(onDome(dir, DOME_R * 0.95), add(dir, add(mul(tangentOf(dir), 0.4), [0, -0.1, 0])), DOME.z,
      range(0.3, 0.4), 0.4, [0.12, 0.3, 0.1], [0.28, 0.48, 0.18], 0.5, 700, whenAt(Math.min(polar, maxPolar)));
  }
  for (let i = 0; i < 10; i++) { // dark purple basil leaves
    const polar = Math.acos(1 - random() * (1 - Math.cos(85 * DEG)));
    const dir = domeDir(polar, range(0, TAU));
    leaf(onDome(dir, DOME_R - 0.04), add(mul(dir, 0.7), tangentOf(dir)), dir, range(0.18, 0.26), 0.5,
      [0.2, 0.04, 0.12], [0.42, 0.12, 0.26], 0.4, 700, whenAt(polar));
  }
  for (let made = 0; made < 7;) { // eucalyptus sprigs toward the edges, clear of the lilies
    const polar = range(50, 90) * DEG, dir = domeDir(polar, range(0, TAU));
    if (dir[1] < -0.8) continue;
    made++;
    eucalyptus(onDome(dir, DOME_R - 0.1), add(mul(dir, 0.8), tangentOf(dir)), unit(add(dir, [0, 0, 1.2])), range(0.45, 0.55), whenAt(Math.min(polar, maxPolar)));
  }

  message([
    { text: 'Happy Birthday', size: 0.32, y: -1.09, dots: 7000 },
    { text: 'Divija', size: 0.42, y: -1.42, dots: 8000 },
  ], family, 4.0);
}

// ---------- WebGL ----------

const VERT = `
attribute vec3 aOpen, aShut, aColor, aHair;
attribute vec4 aTime;   // appear, open start, open duration, seed
attribute vec2 aKind;   // hair-tip flag, sway amount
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
  p += aKind.x * aHair * bloom;

  // buds and leaf tips move in a light breeze; the whole bouquet breathes
  p += aKind.y * 0.03 * vec3(sin(uLife * 0.9 + p.y * 2.1 + seed * 0.5), 0.5 * sin(uLife * 0.7 + p.x * 1.7), sin(uLife * 0.8 + p.x * 1.3 + p.y));
  p += 0.004 * vec3(sin(uLife * 0.6 + p.y * 2.0), sin(uLife * 0.5 + p.x * 2.0), 0.0);

  vec3 q = uTurn * p;
  float w = 6.0 - q.z;
  gl_Position = vec4(q.x * uFocal / uAspect, (q.y + 0.12) * uFocal, -q.z * 0.25 * w, w);
  gl_PointSize = uDot * 6.0 / w;
  vColor = vec4(aColor, uAlpha * shown * (1.0 - 0.45 * aKind.x));
}`;

const FRAG = `precision mediump float;
uniform float uRound;
varying vec4 vColor;
void main() {
  if (uRound > 0.5) {
    vec2 d = gl_PointCoord - 0.5;
    if (dot(d, d) > 0.25) discard;
  }
  gl_FragColor = vColor;
}`;

function compile(type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

function start(family) {
  buildScene(family);
  hint.textContent = 'Tap anywhere to watch them bloom again';
  hint.classList.remove('show');

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  const ATTRS = [['aOpen', 3], ['aShut', 3], ['aColor', 3], ['aHair', 3], ['aTime', 4], ['aKind', 2]];
  const loc = Object.fromEntries(ATTRS.map(([n]) => [n, gl.getAttribLocation(prog, n)]));
  const uni = {};
  for (const n of ['uTurn', 'uClock', 'uLife', 'uFocal', 'uAspect', 'uDot', 'uAlpha', 'uRound']) {
    uni[n] = gl.getUniformLocation(prog, n);
  }

  const upload = layer => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, layer.data.subarray(0, layer.size), gl.STATIC_DRAW);
    return { buf, count: layer.size / FLOATS };
  };
  const buffers = { dots: upload(layers.dots), hairs: upload(layers.hairs) };
  layers.dots = layers.hairs = null; // the GPU has them now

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
    focal = Math.min(6 / 1.65, (6 * aspect) / 1.4); // fit about ±1.4 wide, ±1.65 tall
    const unitPx = (focal / 6) * (canvas.height / 2);
    dotSize = Math.min(8, Math.max(2, unitPx / 85));
  }
  window.addEventListener('resize', resize);
  resize();

  // ?at=9 jumps the bloom ahead, which is handy for screenshots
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
    const yaw = 0.1 * Math.sin(life * 0.2) + tilt.x * 0.3;
    const pitch = 0.04 * Math.sin(life * 0.15 + 1) + tilt.y * 0.12;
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
    gl.uniform1f(uni.uRound, 1);
    use(buffers.dots);
    gl.drawArrays(gl.POINTS, 0, buffers.dots.count);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(uni.uAlpha, 0.6);
    gl.uniform1f(uni.uRound, 0);
    use(buffers.hairs);
    gl.drawArrays(gl.LINES, 0, buffers.hairs.count);

    hint.classList.toggle('show', clock > 7.5 && clock < 13.5);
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
  hint.textContent = 'Picking flowers for Divija…';
  hint.classList.add('show');
  Promise.race([
    document.fonts.load(`700 160px ${family}`),
    new Promise(resolve => setTimeout(resolve, 2500)),
  ]).catch(() => {}).finally(() => {
    // let the loading line paint before the (heavy) build starts
    requestAnimationFrame(() => setTimeout(() => start(family), 0));
  });
}
