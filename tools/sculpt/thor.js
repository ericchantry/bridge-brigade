'use strict';
const B = require('./body.js'), { M, ball, ell, cone2, any, rope, curve, box, tube, ring, slab, spun, swell, within, both, less, noise, Figure, HAND, sd } = B, { sin, cos, PI, abs, max, hypot, atan2 } = Math;
module.exports = () => {
  const F = new Figure('thor'), skin = M(0xd4906a, 0.5, 0, { n: 0.14 }), hair = M(0xa8380f, 0.68, 0, { n: 0.25 }), iron = M(0x59636f, 0.34, 1), dark = M(0x2b3038, 0.42, 1), gold = M(0xd99a2b, 0.28, 0.85), hide = M(0x4a2b17, 0.7), cloth = M(0x1d2a3a, 0.85), bolt = M(0x4fc4ff, 0.3, 0, { g: 3.2, n: 0 }), fur1 = M(0x6b5644, 0.95, 0, { n: 0.3 }), fur2 = M(0x8d7860, 0.95, 0, { n: 0.3 }), fur3 = M(0x4a3a2d, 0.95, 0, { n: 0.3 });
  F.group('body', 0.0095, 12500); B.torso(F, skin, { bulk: 1.16 });
  F.pair(s => { B.arm(F, s, skin, { bulk: 1.28, glove: iron, sleeve: skin, fist: 1.32 }); B.leg(F, s, cloth, hide, { bulk: 1.3 }); });
  // breastplate of overlapping iron scales with a storm-lit disc
  F.add(both(within(F.over(0.02), [0, 1.33, 0], 0.33), (x, y) => 1.06 - y, (x, y, z) => y - 1.57, (x, y, z) => 0.095 - hypot(x, y - 1.64, z), (x, y, z) => (abs(x) - 0.225 - (y > 1.5 ? 0 : 0))), iron, (x, y) => [['chest', B.step(1.16, 1.3, y)], ['spine', 1 - B.step(1.16, 1.3, y)]], 0.005);
  F.warp(ell(0, 1.3, 0, 0.3, 0.27, 0.22), (x, y, z, m) => m === iron ? 0.0055 * (() => { const a = atan2(x, -z) * 7.5, r = y * 24, i = Math.floor(r), q = ((a + (i % 2) * 0.5) % 1 + 1) % 1 - 0.5, t = r - i; return -max(0, 1 - hypot(q * 1.6, (t - 0.2) * 0.95) * 1.1) * 1.5; })() : 0);
  F.add(tube(0, 1.42, -0.165, 0.068, 0.014, 0.006, [PI / 2, 0, 0]), gold, 'chest', 0.004); F.add(ball(0, 1.42, -0.167, 0.032), bolt, 'chest', 0.002); for (let i = 0; i < 6; i++) F.paint(box(0.05 * cos(i * PI / 3), 1.42 + 0.05 * sin(i * PI / 3), -0.18, 0.016, 0.005, 0.02, 0.001, [0, 0, i * PI / 3]), bolt);
  F.add(rope([[0.19, 1.57, -0.06], [0.1, 1.5, -0.15], [0.06, 1.46, -0.165]], 0.016), hide, 'chest', 0.004); F.add(rope([[-0.19, 1.57, -0.06], [-0.1, 1.5, -0.15], [-0.06, 1.46, -0.165]], 0.016), hide, 'chest', 0.004);
  // the belt of strength
  F.add(B.band(1.045, 0.178, 0.142, 0.04, 0.014), hide, 'hips', 0.004); for (const y of [1.012, 1.078]) F.add(B.band(y, 0.184, 0.148, 0.007, 0.014), gold, 'hips', 0.002); F.add(tube(0, 1.045, -0.158, 0.062, 0.014, 0.006, [PI / 2, 0, 0]), gold, 'hips', 0.004); F.paint(slab(0, 1.045, -0.172, [[-0.014, -0.045], [0.016, -0.004], [0.002, -0.002], [0.018, 0.045], [-0.016, 0.004], [-0.002, 0.002]], 0.02), bolt);
  B.skirt(F, 9, { top: 1.02, len: 0.3, rx: 0.18, rz: 0.15, flare: 0.28, point: 0.5, t: 0.009 }, hide, iron);
  F.pair(s => {                                                             // shoulders, gauntlets, greaves
    const n = sd(s), up = 'u' + n; for (let i = 0; i < 3; i++) F.add(both(swell(ell(0.3 * s, 1.575 - i * 0.045, 0.01, 0.118 - i * 0.008, 0.1, 0.122 - i * 0.008, [0, 0, -0.3 * s]), 0), (x, y) => (1.56 - i * 0.05 - (x * s - 0.3) * 0.55) - y), i % 2 ? dark : iron, [[up, 0.7], ['chest', 0.3]], 0.003);
    F.paint({ c: [0.3 * s, 1.55, 0], r: 0.16, f: (x, y, z) => abs(y - 1.57 + (x * s - 0.3) * 0.55) - 0.009 }, gold, 0.003); F.add(cone2([0.33 * s, 1.67, 0.01], [0.37 * s, 1.75, 0.01], 0.022, 0.004), gold, [[up, 0.7], ['chest', 0.3]], 0.006);
    F.add(cone2([0.535 * s, 1.3, 0.015], [0.66 * s, 1.155, 0], 0.074, 0.058), iron, 'f' + n, 0.004); for (const t of [0.05, 0.5, 0.95]) { const x = 0.535 + 0.125 * t, y = 1.3 - 0.145 * t; F.add(ring(x * s, y, 0.015 - 0.015 * t, 0.073 - 0.015 * t, 0.0085, [0, 0, 0.71 * s]), gold, 'f' + n, 0.002); } F.paint(slab(0.6 * s, 1.225, -0.05, [[-0.012, -0.05], [0.014, -0.006], [0.003, -0.004], [0.016, 0.05], [-0.014, 0.006], [-0.002, 0.004]], 0.05, 0, 0.001, [0, 0, 0.71 * s]), bolt);
    F.add(both(cone2([0.118 * s, 0.5, -0.022], [0.125 * s, 0.14, 0.004], 0.07, 0.053), (x, y, z) => z - 0.02), iron, 's' + n, 0.003); F.add(ell(0.118 * s, 0.535, -0.055, 0.05, 0.055, 0.03), gold, 's' + n, 0.004); F.add(ring(0.124 * s, 0.17, 0.015, 0.055, 0.012), gold, 's' + n, 0.003);
    B.fur(F, 15, 1, a => [[0.118 * s + cos(a * 2 * PI) * 0.066, 0.465, 0.01 + sin(a * 2 * PI) * 0.066], [cos(a * 2 * PI) * 0.35, -0.9, sin(a * 2 * PI) * 0.35]], [fur1, fur2], 's' + n, { len: 0.06, r: 0.017 });
    F.paint(box(0.135 * s, 0.03, -0.15, 0.07, 0.03, 0.05), iron, 0.004);
  });
  // wolf-fur mantle
  F.group('fur', 0.011, 3600); F.add(ring(0, 1.625, 0.03, 0.125, 0.052, [0.16, 0, 0], 1.3, 1), fur1, 'chest', 0);
  B.fur(F, 26, 3, (a, j) => { const t = a * 2 * PI, c = cos(t), q = sin(t); return [[c * (0.165 + j * 0.05), 1.66 - j * 0.045 - (q < 0 ? 0.02 : 0), 0.03 + q * (0.12 + j * 0.035)], [c * 0.8, -0.55, q * 0.8]]; }, [fur1, fur2, fur3, fur1], 'chest', { len: 0.085, r: 0.021 });
  // head: wild red mane, braided beard, iron brow band
  F.group('head', 0.0062, 8000); B.face(F, skin, { brow: hair, stern: 0.42, eye: bolt, white: M(0xbfeaff, 0.2, 0, { g: 1.2, n: 0 }), blank: 1 });
  F.add(both(swell(ell(0, 1.925, 0.022, 0.128, 0.132, 0.142), 0.004), (x, y, z) => -(y - 1.9 + (z + 0.02) * 1.5) * 0.7), hair, 'head', 0.01);
  for (const [x, a] of [[0.1, 1], [0.125, 0.4], [0.12, -0.3], [0.085, -1], [0.03, -1.3]]) F.pair(s => B.lock(F, [[x * s * 0.8, 1.98, 0.02 - a * 0.05], [x * s * 1.28, 1.9, 0.035 - a * 0.085], [x * s * 1.42, 1.78, 0.06 - a * 0.07], [x * s * 1.7, 1.64, 0.075 - a * 0.05], [x * s * 1.55 + 0.02 * s, 1.55, 0.1 - a * 0.03]], 0.045, 0.012, hair, (X, Y) => [['head', B.step(1.58, 1.78, Y)], ['chest', 1 - B.step(1.58, 1.78, Y)]], 0.04));
  F.add(ell(0, 1.76, -0.09, 0.088, 0.07, 0.066), hair, 'head', 0.03); F.add(ell(0, 1.67, -0.11, 0.066, 0.11, 0.05), hair, 'head', 0.03); F.pair(s => { F.add(cone2([0.095 * s, 1.865, -0.045], [0.06 * s, 1.77, -0.09], 0.02, 0.035), hair, 'head', 0.02); F.add(rope([[0.008 * s, 1.834, -0.145], [0.045 * s, 1.818, -0.14], [0.07 * s, 1.775, -0.13], [0.072 * s, 1.72, -0.125]], [0.014, 0.019, 0.015, 0.005]), hair, 'head', 0.008); B.braid(F, [[0.05 * s, 1.7, -0.13], [0.062 * s, 1.6, -0.165], [0.066 * s, 1.5, -0.195]], 0.026, hair, 'head', 0.02, 7, gold); });
  F.cut(ell(0, 1.806, -0.158, 0.034, 0.011, 0.03), 0.004, M(0x5a1d14, 0.6)); F.add(ell(0, 1.803, -0.131, 0.027, 0.008, 0.012), M(0xa85a48, 0.45), 'head', 0.003);
  F.warp(ball(0, 1.8, 0, 0.4), (x, y, z, m) => m === hair ? B.strands(24, 0.003)(x, y, z) : 0);
  F.add(both(swell(ell(0, 1.925, 0.02, 0.126, 0.13, 0.14), 0.013), (x, y) => abs(y - 1.958) - 0.017), iron, 'head', 0.003); F.paint({ c: [0, 1.958, 0], r: 0.2, f: (x, y, z) => max(abs(y - 1.958) - 0.008, 0.134 - hypot(x, z - 0.02)) }, gold, 0.002); F.add(slab(0, 1.97, -0.137, [[-0.026, 0.012], [0, -0.045], [0.026, 0.012], [0, 0.036]], 0.011), gold, 'head', 0.003); F.add(ball(0, 1.972, -0.148, 0.011), bolt, 'head', 0.001);
  B.cloak(F, { top: 1.585, len: 1.3, wide: 0.25, flare: 0.58, back: 0.165, m: M(0x21364f, 0.85, 0, { n: 0.2 }), hem: M(0x58c8ff, 0.4, 0, { g: 1.3, n: 0 }), band: 0.035, side: 0.02 });
  // Mjolnir: short in the handle
  const [hx, hy, hz] = HAND(1), T = 'hR', stone = M(0x69737f, 0.3, 1, { n: 0.2 }); F.group('hammer', 0.0075, 2600, { item: 1 });
  F.add(tube(hx, hy + 0.07, hz, 0.0185, 0.17), hide, T, 0); for (let i = 0; i < 6; i++) F.add(ring(hx, hy - 0.05 + i * 0.03, hz, 0.019, 0.005, [0.3, 0, 0]), gold, T, 0.002); F.add(ball(hx, hy - 0.11, hz, 0.027), gold, T, 0.004);
  const hd = box(hx, hy + 0.3, hz, 0.105, 0.095, 0.19, 0.02); F.add(both(hd, (x, y, z) => { const a = abs(x - hx), b = abs(y - hy - 0.3), c = abs(z - hz); return (a + b - 0.165) * 0.7 + max(0, 0); }, (x, y, z) => (abs(z - hz) + abs(y - hy - 0.3) * 0.5 - 0.215) * 0.85), stone, T, 0);
  for (const q of [-0.125, 0.125]) F.paint({ c: [hx, hy + 0.3, hz + q], r: 0.16, f: (x, y, z) => abs(z - hz - q) - 0.014 }, gold, 0.005);
  F.paint({ c: [hx, hy + 0.3, hz], r: 0.14, f: (x, y, z) => { const v = y - hy - 0.3, w = z - hz; if (abs(w) > 0.1) return 1; const k = abs(v - 0.045 * sin(w * 62)) - 0.0075, l = abs(v + 0.045 * sin(w * 62)) - 0.0075; return Math.min(k, l); } }, bolt, -0.004);
  return F;
};
