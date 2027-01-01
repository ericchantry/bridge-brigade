/* A small sculpting kit. Figures are described as blended solids (signed distance fields), turned
   into a mesh, shaded with the light their own folds block, and then thinned out for phones.
   x is the figure's right, y is up, and the figure faces -z. One unit is about a metre. */
'use strict';
const { MeshoptSimplifier } = require('meshoptimizer');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const { sqrt, abs, max, min, sin, cos, hypot, PI } = Math;

/* ---------- shapes: f(x,y,z) is the distance, c and r a sphere that holds the shape ---------- */
function euler(e) {                                                       // XYZ order, returned as rows of the inverse
  const [x, y, z] = e, a = cos(x), b = sin(x), c = cos(y), d = sin(y), g = cos(z), f = sin(z);
  return [c * g, a * f + b * g * d, b * f - a * g * d, -c * f, a * g - b * f * d, b * g + a * f * d, d, -b * c, a * c];
}
function spin(s, e, at) {                                                  // turn a shape about a point
  const m = euler(e), [px, py, pz] = at || s.c, q = s.c.map((v, i) => v - [px, py, pz][i]);
  return { r: s.r, c: [m[0] * q[0] + m[3] * q[1] + m[6] * q[2] + px, m[1] * q[0] + m[4] * q[1] + m[7] * q[2] + py, m[2] * q[0] + m[5] * q[1] + m[8] * q[2] + pz], f: (x, y, z) => { x -= px; y -= py; z -= pz; return s.f(m[0] * x + m[1] * y + m[2] * z + px, m[3] * x + m[4] * y + m[5] * z + py, m[6] * x + m[7] * y + m[8] * z + pz); } };
}
const turned = (s, e) => e ? spin(s, e) : s;
const ball = (x, y, z, r) => ({ c: [x, y, z], r, f: (a, b, c) => hypot(a - x, b - y, c - z) - r });
const ell = (x, y, z, a, b, c, e) => turned({ c: [x, y, z], r: max(a, b, c), f: (X, Y, Z) => { X -= x; Y -= y; Z -= z; const k0 = sqrt((X / a) ** 2 + (Y / b) ** 2 + (Z / c) ** 2), k1 = sqrt((X / a / a) ** 2 + (Y / b / b) ** 2 + (Z / c / c) ** 2); return k1 < 1e-9 ? -min(a, b, c) : k0 * (k0 - 1) / k1; } }, e);
function cone2(a, b, r1, r2) {                                              // a limb: two spheres and everything between
  if (r2 === undefined) r2 = r1; const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2, rr = r1 - r2, a2 = l2 - rr * rr, il = 1 / l2;
  if (a2 <= 0) return r1 > r2 ? ball(...a, r1) : ball(...b, r2);
  return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r: sqrt(l2) / 2 + max(r1, r2), f: (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], Y = px * ba[0] + py * ba[1] + pz * ba[2], Z = Y - l2, x2 = (px * l2 - ba[0] * Y) ** 2 + (py * l2 - ba[1] * Y) ** 2 + (pz * l2 - ba[2] * Y) ** 2, y2 = Y * Y * l2, z2 = Z * Z * l2, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(Z) * a2 * z2 > k) return sqrt(x2 + z2) * il - r2; if (Math.sign(Y) * a2 * y2 < k) return sqrt(x2 + y2) * il - r1; return (sqrt(x2 * a2 * il) + Y * rr) * il - r1; } };
}
function any(list) {                                                        // several shapes as one
  let c = [0, 0, 0]; for (const s of list) c = c.map((v, i) => v + s.c[i] / list.length); const r = max(...list.map(s => hypot(...s.c.map((v, i) => v - c[i])) + s.r));
  return { c, r, f: (x, y, z) => { let d = 1e9; for (const s of list) { const q = hypot(x - s.c[0], y - s.c[1], z - s.c[2]) - s.r; if (q < d) d = min(d, s.f(x, y, z)); } return d; } };
}
const rope = (pts, r0, r1, pow = 1) => { const n = pts.length - 1, R = i => Array.isArray(r0) ? r0[i] : mix(r0, r1 === undefined ? r0 : r1, (i / n) ** pow); return any(pts.slice(1).map((p, i) => cone2(pts[i], p, R(i), R(i + 1)))); };
function curve(pts, n = 16) {                                                // a smooth path through the given points
  const out = [], m = pts.length - 1, P = i => pts[clamp(i, 0, m)];
  for (let q = 0; q <= n; q++) { const u = q / n * m, i = min(m - 1, Math.floor(u)), t = u - i, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); out.push([0, 1, 2].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); }
  return out;
}
const box = (x, y, z, a, b, c, q = 0.01, e) => turned({ c: [x, y, z], r: hypot(a, b, c), f: (X, Y, Z) => { X = abs(X - x) - a + q; Y = abs(Y - y) - b + q; Z = abs(Z - z) - c + q; return hypot(max(X, 0), max(Y, 0), max(Z, 0)) + min(max(X, Y, Z), 0) - q; } }, e);
const tube = (x, y, z, R, h, q = 0.006, e) => turned({ c: [x, y, z], r: hypot(R, h), f: (X, Y, Z) => { const a = hypot(X - x, Z - z) - R + q, b = abs(Y - y) - h + q; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - q; } }, e);
const ring = (x, y, z, R, r, e, sx = 1, sz = 1) => turned({ c: [x, y, z], r: max(sx, sz, 1) * R + r, f: (X, Y, Z) => { X = (X - x) / sx; Y -= y; Z = (Z - z) / sz; const k = hypot(X, Z), m = k < 1e-6 ? 1 : hypot(X * sx, Z * sz) / k; return hypot((k - R) * min(m, 1), Y) - r; } }, e);
function poly(pts) { const n = pts.length; return (x, y) => { let d = 1e9, s = 1; for (let i = 0, j = n - 1; i < n; j = i++) { const a = pts[i], b = pts[j], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-9), 0, 1); d = min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2); const c1 = y >= a[1], c2 = y < b[1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * sqrt(d); }; }
// a flat outline in x,y given a thickness in z; bevel > 0 grinds the rim to an edge, like a blade
function slab(x, y, z, pts, h, bevel = 0, q = 0.003, e) { const P = poly(pts), R = max(...pts.map(p => hypot(...p))); return turned({ c: [x, y, z], r: hypot(R, h), f: (X, Y, Z) => { const d = P(X - x, Y - y) + q, k = bevel ? min(h, max(0, -d) * bevel + 0.001) : h, w = (abs(Z - z) - k + q) * (bevel ? 0.8 : 1); return hypot(max(d, 0), max(w, 0)) + min(max(d, w), 0) - q; } }, e); }
function spun(x, y, z, pts, e, sx = 1, sz = 1) { const P = poly(pts), R = max(...pts.map(p => hypot(...p))); return turned({ c: [x, y, z], r: R * max(1, sx, sz), f: (X, Y, Z) => { X = (X - x) / sx; Z = (Z - z) / sz; return P(hypot(X, Z), Y - y) * min(1, sx, sz); } }, e); }   // turned on a lathe
const swell = (s, q) => ({ c: s.c, r: s.r + q, f: (x, y, z) => s.f(x, y, z) - q });
const shell = (s, t) => ({ c: s.c, r: s.r + t, f: (x, y, z) => abs(s.f(x, y, z)) - t });
const within = (s, c, r) => ({ c, r, f: s.f });                                                // same shape, but only looked at inside this sphere
const both = (s, ...cuts) => ({ c: s.c, r: s.r, f: (x, y, z) => { let d = s.f(x, y, z); for (const q of cuts) d = max(d, q.f ? q.f(x, y, z) : q(x, y, z)); return d; } });      // only where all overlap
const less = (s, ...cuts) => ({ c: s.c, r: s.r, f: (x, y, z) => { let d = s.f(x, y, z); for (const q of cuts) d = max(d, -(q.f ? q.f(x, y, z) : q(x, y, z))); return d; } });

/* ---------- noise ---------- */
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); const g = (q, w, e) => hash(i + q, j + w, k + e); return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), a), mix(g(0, 1, 0), g(1, 1, 0), a), b), mix(mix(g(0, 0, 1), g(1, 0, 1), a), mix(g(0, 1, 1), g(1, 1, 1), a), b), c); }

/* ---------- materials ---------- */
const lin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const rgb = h => [lin((h >> 16 & 255) / 255), lin((h >> 8 & 255) / 255), lin((h & 255) / 255)];
// colour, roughness, metal 0..1, glow 0..8, and n: how blotchy it is
const M = (c, r = 0.6, e = 0, o = {}) => Object.assign({ c: rgb(c), r, e, g: 0, n: 0.1 }, o);

class Figure {
  constructor(name) { this.name = name; this.groups = []; this.sheets = []; this.item = null; }
  // group: solids that melt into each other. res is the mesh size, tris the budget after thinning.
  group(id, res, tris, o = {}) { this.g = Object.assign({ id, res, tris, ops: [], item: 0 }, o); this.groups.push(this.g); return this; }
  add(s, m, b, o = {}) { this.g.ops.push(Object.assign({ op: 0, s, m, b, k: 0.02, w: 0 }, typeof o === 'number' ? { k: o } : o)); return this; }
  cut(s, k = 0.01, m) { this.g.ops.push({ op: 1, s, k, m }); return this; }
  paint(s, m, h = 0) { this.g.ops.push({ op: 2, s, m, h, k: 0.004 }); return this; }        // recolour what is inside s, and raise (or sink) it by h
  warp(s, fn) { this.g.ops.push({ op: 3, s, fn, k: 0.02 }); return this; }                    // add fn(x,y,z) to the distance inside s
  // everything sculpted so far in this group, as one shape grown by t: for armour and cloth that fits
  over(t) { const ops = this.g.ops.filter(o => o.op < 2); return { c: [0, 1.2, 0], r: 1.5, f: (x, y, z) => dist(ops, x, y, z) - t }; }
  pair(fn) { fn(1); fn(-1); return this; }
  // sheet: cloth or feathers, given directly as a grid of points
  sheet(nu, nv, at, m, b, o = {}) { this.sheets.push(Object.assign({ nu, nv, at, m, b, w: 0, item: 0 }, o)); return this; }
}

/* ---------- evaluating ---------- */
function dist(ops, x, y, z, out) {
  let d = 1e9, m = null;
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i], s = o.s, far = hypot(x - s.c[0], y - s.c[1], z - s.c[2]) - s.r;
    if (o.op === 0) {
      if (far > d + o.k) continue; const q = s.f(x, y, z), k = o.k;
      if (k > 0 && abs(q - d) < k) { const h = k - abs(q - d); if (q < d) m = o.m; d = min(d, q) - h * h / (4 * k); } else if (q < d) { d = q; m = o.m; }
    } else if (o.op === 1) {
      if (far > 0.05) continue; const q = -s.f(x, y, z), k = o.k; if (k > 0 && abs(q - d) < k) { const h = k - abs(q - d); if (q > d && o.m) m = o.m; d = max(d, q) + h * h / (4 * k); } else if (q > d) { d = q; if (o.m) m = o.m; }
    } else if (o.op === 2) { if (far > 0.01 || d > 0.05 || d < -0.05) continue; const q = s.f(x, y, z); if (q < 0) { if (o.m && !(o.only && o.only !== m)) m = o.m; if (o.h) d -= o.h * step(0, abs(o.h) * 1.2, -q); } }
    else if (far < 0) { const q = s.f(x, y, z); if (q < 0) d += o.fn(x, y, z, m) * step(0, 0.02, -q); }
  }
  if (out) out.m = m; return d;
}
const near = (ops, c, r) => ops.filter(o => hypot(c[0] - o.s.c[0], c[1] - o.s.c[1], c[2] - o.s.c[2]) - o.s.r < r + o.k + 0.02);
function grad(ops, p, e = 0.0012) { const g = [dist(ops, p[0] + e, p[1], p[2]) - dist(ops, p[0] - e, p[1], p[2]), dist(ops, p[0], p[1] + e, p[2]) - dist(ops, p[0], p[1] - e, p[2]), dist(ops, p[0], p[1], p[2] + e) - dist(ops, p[0], p[1], p[2] - e)], l = hypot(...g) || 1; return g.map(v => v / l); }

/* ---------- surface nets, only where the surface is ---------- */
function mesh(g) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], h = g.res; for (const o of g.ops) if (o.op === 0) for (let i = 0; i < 3; i++) { lo[i] = min(lo[i], o.s.c[i] - o.s.r - 0.03); hi[i] = max(hi[i], o.s.c[i] + o.s.r + 0.03); }
  const B = 8, n = lo.map((v, i) => Math.ceil((hi[i] - v) / h / B) * B + 1), [nx, ny, nz] = n, D = new Float32Array(nx * ny * nz).fill(1e3), at = (i, j, k) => (k * ny + j) * nx + i, live = [];
  const R = B * h * 0.87; for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) {
    const c = [lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h], ops = near(g.ops, c, R); if (!ops.some(o => o.op === 0)) continue;
    if (abs(dist(ops, ...c)) > R * 1.45 + 0.03) continue; live.push([i, j, k]);
    for (let w = 0; w <= B; w++) for (let v = 0; v <= B; v++) for (let u = 0; u <= B; u++) { const q = at(i + u, j + v, k + w); if (D[q] > 999) D[q] = dist(ops, lo[0] + (i + u) * h, lo[1] + (j + v) * h, lo[2] + (k + w) * h); }
  }
  const pos = [], idx = [], id = new Map(), S = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (const [i0, j0, k0] of live) for (let w = 0; w < B; w++) for (let v = 0; v < B; v++) for (let u = 0; u < B; u++) {
    const i = i0 + u, j = j0 + v, k = k0 + w, d = S.map(s => D[at(i + s[0], j + s[1], k + s[2])]); let neg = 0; for (const q of d) if (q < 0) neg++; if (!neg || neg === 8) continue;
    let c = [0, 0, 0], m = 0; for (const [a, b] of ED) if (d[a] < 0 !== d[b] < 0) { const t = d[a] / (d[a] - d[b]); for (let q = 0; q < 3; q++) c[q] += mix(S[a][q], S[b][q], t); m++; }
    id.set(at(i, j, k), pos.length / 3); pos.push(lo[0] + (i + c[0] / m) * h, lo[1] + (j + c[1] / m) * h, lo[2] + (k + c[2] / m) * h);
  }
  const quad = (a, b, c, d, flip) => { a = id.get(a); b = id.get(b); c = id.get(c); d = id.get(d); if ([a, b, c, d].includes(undefined)) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (const [i0, j0, k0] of live) for (let w = 0; w < B; w++) for (let v = 0; v < B; v++) for (let u = 0; u < B; u++) {
    const i = i0 + u, j = j0 + v, k = k0 + w, a = D[at(i, j, k)] < 0;
    if (j && k && a !== D[at(i + 1, j, k)] < 0) quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), !a);
    if (i && k && a !== D[at(i, j + 1, k)] < 0) quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), !a);
    if (i && j && a !== D[at(i, j, k + 1)] < 0) quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), !a);
  }
  return { pos, idx };
}

/* ---------- baking a figure ---------- */
const val = (v, p) => typeof v === 'function' ? v(...p) : v;
function weigh(list) { const t = {}; let s = 0; for (const [b, w] of list) { t[b] = (t[b] || 0) + w; } const q = Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 2); s = q.reduce((a, v) => a + v[1], 0) || 1; return q.length < 2 ? [q[0][0], q[0][0], 1] : [q[0][0], q[1][0], q[0][1] / s]; }
function shadeOf(all, p, n) { let o = 0, w = 1, t = 0; for (const h of [0.012, 0.03, 0.06, 0.11, 0.18]) { const q = dist(all, p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h); o += w * clamp((h - q) / h, 0, 1); t += w; w *= 0.8; } return 1 - o / t; }
async function bake(fig, bones) {
  await MeshoptSimplifier.ready; const solid = fig.groups.filter(g => !g.item).flatMap(g => g.ops), parts = [];
  const finish = (pos, nor, idx, at, tris, item) => {                     // at(i) gives [colour, rough, metalOrGlow, [bone, bone, weight], sway]
    const n = pos.length / 3, A = new Float32Array(n * 8), P = new Float32Array(pos), info = []; for (let i = 0; i < n; i++) { const q = at(i); info.push(q); A.set([nor[i * 3] * 0.5, nor[i * 3 + 1] * 0.5, nor[i * 3 + 2] * 0.5, sqrt(q[0][0]), sqrt(q[0][1]), sqrt(q[0][2]), q[1] * 0.5, q[2] * 0.3], i * 8); }
    let I = new Uint32Array(idx); if (tris && I.length / 3 > tris) I = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, 8, [0.35, 0.35, 0.35, 1, 1, 1, 0.6, 0.6], null, tris * 3, 0.02, [])[0];
    const map = new Map(), out = { pos: [], nor: [], col: [], mat: [], bone: [], sway: [], idx: [], item }; for (const v of I) { if (!map.has(v)) { map.set(v, map.size); const q = info[v]; out.pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); out.nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); out.col.push(...q[0]); out.mat.push(q[1], q[2]); out.bone.push(q[3]); out.sway.push(q[4]); } out.idx.push(map.get(v)); }
    parts.push(out); return out.idx.length / 3;
  };
  const tint = (m, p, ao, edge) => { const k = (1 + (noise(p[0] * 9, p[1] * 9, p[2] * 9) + 0.5 * noise(p[0] * 31, p[1] * 31, p[2] * 31) - 0.75) * 2 * m.n) * (m.g ? 1 : mix(0.24, 1, ao) * (1 + edge)), t = m.p ? m.p(...p) : 1, c = Array.isArray(t) ? t : m.c.map(v => v * t); return c.map((v, i) => clamp(v * k * (m.g ? 1 : mix([1, 0.86, 0.8][i], 1, ao)), 0, 1)); };
  // heroes have a slightly larger head, set lower on the neck
  const settle = (pos, o, b) => { const h = (b[0] === 'head' ? b[2] : 0) + (b[1] === 'head' && b[0] !== 'head' ? 1 - b[2] : 0), big = fig.big === undefined ? 0.06 : fig.big, drop = fig.drop || 0; if (h) { pos[o] *= 1 + h * big; pos[o + 1] += h * ((pos[o + 1] - 1.72) * big - drop); pos[o + 2] *= 1 + h * big; } };
  const log = [];
  for (const g of fig.groups) {
    const { pos, idx } = mesh(g), n = pos.length / 3, nor = new Float32Array(n * 3), rows = [], out = {};
    for (let i = 0; i < n; i++) {
      let p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; const ops = near(g.ops, p, 0.03); for (let q = 0; q < 2; q++) { const N = grad(ops, p), d = clamp(dist(ops, ...p), -g.res, g.res); p = p.map((v, a) => v - N[a] * d * 0.9); }
      const N = grad(ops, p), e = g.res * 1.2; dist(ops, ...p, out); const m = out.m || ops.find(o => o.op === 0).m; for (let a = 0; a < 3; a++) { pos[i * 3 + a] = p[a]; nor[i * 3 + a] = N[a]; }
      const t1 = abs(N[1]) < 0.9 ? [N[2], 0, -N[0]] : [0, -N[2], N[1]], l = hypot(...t1), T = t1.map(v => v / l), U = [N[1] * T[2] - N[2] * T[1], N[2] * T[0] - N[0] * T[2], N[0] * T[1] - N[1] * T[0]]; let bend = 0; for (const t of [T, U]) for (const s of [e, -e]) bend += dist(ops, p[0] + t[0] * s, p[1] + t[1] * s, p[2] + t[2] * s); bend = clamp(bend / (4 * e), -0.5, 0.5);
      const ao = shadeOf(near(g.item ? g.ops : solid, p, 0.2), p, N), list = []; let best = 1e9; for (const o of ops) if (o.op === 0) { const d = o.s.f(...p); list.push([o, d]); best = min(best, d); }
      const B = [], sw = [0, 0]; for (const [o, d] of list) { const w = Math.exp(-(d - best) / 0.016); if (w < 0.02) continue; const b = val(o.b, p); if (Array.isArray(b)) for (const [q, v] of b) B.push([q, w * v]); else B.push([b, w]); sw[0] += w * val(o.w, p); sw[1] += w; }
      const wb = weigh(B); rows.push([tint(m, p, ao, bend * (m.e > 0.3 ? 1.1 : 0.5)), val(m.r, p), m.g ? 1 + m.g : m.e, wb, sw[0] / sw[1]]); settle(pos, i * 3, wb);
    }
    log.push(g.id + ' ' + idx.length / 3 + '>' + finish(pos, nor, idx, i => rows[i], g.tris, g.item));
  }
  for (const s of fig.sheets) {
    const pos = [], idx = [], W = s.nu + 1, rows = [], nor = new Float32Array(W * (s.nv + 1) * 3); for (let j = 0; j <= s.nv; j++) for (let i = 0; i <= s.nu; i++) pos.push(...s.at(i / s.nu, j / s.nv));
    for (let j = 0; j <= s.nv; j++) for (let i = 0; i <= s.nu; i++) {
      const u = i / s.nu, v = j / s.nv, e = 0.01, a = s.at(min(1, u + e), v), b = s.at(max(0, u - e), v), c = s.at(u, min(1, v + e)), d = s.at(u, max(0, v - e)), A = a.map((q, k) => q - b[k]), C = c.map((q, k) => q - d[k]); let N = [A[1] * C[2] - A[2] * C[1], A[2] * C[0] - A[0] * C[2], A[0] * C[1] - A[1] * C[0]]; const l = hypot(...N) || 1, o = (j * W + i) * 3; N = N.map(q => q / l); nor.set(N, o);
      const p = [pos[o], pos[o + 1], pos[o + 2]], m = typeof s.m === 'function' ? s.m(u, v) : s.m, fold = s.fold ? s.fold(u, v) : 1, b0 = typeof s.b === 'function' ? s.b(u, v, p) : s.b; const wb = Array.isArray(b0) ? weigh(b0) : [b0, b0, 1]; rows.push([tint(m, p, fold, 0), m.r, m.g ? 1 + m.g : m.e, wb, typeof s.w === 'function' ? s.w(u, v) : s.w]); settle(pos, o, wb);
      if (i < s.nu && j < s.nv) { const q = j * W + i; idx.push(q, q + 1, q + W + 1, q, q + W + 1, q + W); }
    }
    finish(pos, nor, idx, i => rows[i], 0, s.item);
  }
  return { buf: pack(parts, bones, fig), log: log.join(', ') };
}
// body first, then the loose item; 18 bytes a vertex, 16-bit indices per chunk
function pack(parts, bones, fig) {
  const names = Object.keys(bones), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of parts) for (let i = 0; i < p.pos.length; i++) { lo[i % 3] = min(lo[i % 3], p.pos[i]); hi[i % 3] = max(hi[i % 3], p.pos[i]); }
  const chunks = []; for (const item of [0, 1]) { const list = parts.filter(p => (p.item ? 1 : 0) === item); if (!list.length) continue; const c = { item, pos: [], nor: [], col: [], mat: [], bone: [], wgt: [], sway: [], idx: [] }; let base = 0; for (const p of list) { for (const k of ['pos', 'nor', 'col', 'mat', 'sway']) for (const v of p[k]) c[k].push(v); for (const b of p.bone) { const a = names.indexOf(b[0]), d = names.indexOf(b[1]); if (a < 0 || d < 0) throw new Error('no bone ' + b); c.bone.push(a, d); c.wgt.push(b[2]); } for (const v of p.idx) c.idx.push(v + base); base += p.pos.length / 3; } if (base > 65535) throw new Error(fig.name + ' has too many points: ' + base); chunks.push(c); }
  const head = { bones, lo, hi, chunks: chunks.map(c => ({ item: c.item, n: c.pos.length / 3, t: c.idx.length })) }, js = Buffer.from(JSON.stringify(head)), out = [Buffer.alloc(4), js, Buffer.alloc((4 - js.length % 4) % 4, 32)]; out[0].writeUInt32LE(js.length + out[2].length);
  const u8 = (a, f) => { const b = Buffer.from(Uint8Array.from(a, f)); out.push(b, Buffer.alloc((4 - b.length % 4) % 4)); };
  for (const c of chunks) { const p = Uint16Array.from(c.pos, (v, i) => Math.round((v - lo[i % 3]) / (hi[i % 3] - lo[i % 3]) * 65535)); const pb = Buffer.from(p.buffer); out.push(pb, Buffer.alloc((4 - pb.length % 4) % 4)); u8(c.nor, v => Math.round(clamp(v, -1, 1) * 127) & 255); u8(c.col, v => Math.round(sqrt(clamp(v, 0, 1)) * 255)); u8(c.mat, (v, i) => i % 2 ? v > 1 ? 128 + Math.round(min(8, v - 1) * 15) : Math.round(v * 100) : Math.round(clamp(v, 0, 1) * 255)); u8(c.bone, v => v); u8(c.wgt, v => Math.round(v * 255)); u8(c.sway, v => Math.round(clamp(v, 0, 1) * 255)); const ib = Buffer.from(Uint16Array.from(c.idx).buffer); out.push(ib, Buffer.alloc((4 - ib.length % 4) % 4)); }
  return Buffer.concat(out);
}
module.exports = { clamp, mix, step, spin, ball, ell, cone2, any, rope, curve, box, tube, ring, poly, slab, spun, swell, shell, within, both, less, noise, M, rgb, Figure, bake };
