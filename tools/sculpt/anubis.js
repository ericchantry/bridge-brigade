'use strict';
const B = require('./body.js'), { M, ball, ell, cone2, any, rope, curve, box, tube, ring, slab, swell, within, both, less, Figure, HAND, sd, rgb } = B, { sin, cos, PI, abs, max, hypot } = Math;
module.exports = () => {
  const F = new Figure('anubis'), fur = M(0x14151c, 0.42, 0, { n: 0.25 }), gold = M(0xe0a030, 0.25, 0.9), lapis = M(0x1238a0, 0.3, 0.2), linen = M(0xeadfc8, 0.8), soul = M(0x35f0c8, 0.3, 0, { g: 3.4, n: 0 }), dark = M(0x0b0c12, 0.3);
  const bands = [rgb(0x1a44b0), rgb(0xe6a52e), rgb(0x12a08a), rgb(0xe6a52e), rgb(0xa8281c)];
  F.group('body', 0.0095, 13000); B.torso(F, fur, { bulk: 1.06 });
  F.pair(s => { B.arm(F, s, fur, { bulk: 1.12, fist: 1.15 }); B.leg(F, s, fur, fur, { bulk: 1.08 }); });
  F.pair(s => {
    const n = sd(s), up = 'u' + n; F.add(cone2([0.545 * s, 1.288, 0.014], [0.655 * s, 1.16, 0], 0.062, 0.05), gold, 'f' + n, 0.003); for (const t of [0.15, 0.5, 0.85]) F.paint({ c: [0.6 * s, 1.224, 0], r: 0.13, f: (x, y, z) => abs((x * s - 0.545) * 0.65 - (y - 1.288) * 0.76 - t * 0.169) - 0.013 }, t === 0.5 ? soul : lapis, -0.002);
    F.add(both(swell(ell(0.395 * s, 1.453, 0.012, 0.075, 0.075, 0.075), 0), (x, y) => abs((x * s - 0.395) * 0.69 - (y - 1.453) * 0.72) - 0.02), gold, up, 0.003);
    F.add(both(ell(0.292 * s, 1.59, 0.01, 0.118, 0.085, 0.115, [0, 0, -0.35 * s]), (x, y) => 1.575 - (x * s - 0.29) * 0.6 - y), gold, [[up, 0.65], ['chest', 0.35]], 0.004); for (let i = 0; i < 5; i++) F.paint({ c: [0.3 * s, 1.58, 0], r: 0.16, f: (x, y, z) => abs(hypot(x * s - 0.2, z - 0.01) - 0.06 - i * 0.034) - 0.005 }, i % 2 ? lapis : dark, -0.003);
    F.add(both(cone2([0.118 * s, 0.47, -0.014], [0.125 * s, 0.13, 0.012], 0.072, 0.056), (x, y, z) => z - 0.03), gold, 's' + n, 0.003); F.paint(slab(0.121 * s, 0.31, -0.08, [[-0.012, -0.12], [0.012, -0.12], [0.02, 0.12], [-0.02, 0.12]], 0.06), lapis, -0.002); F.add(ring(0.126 * s, 0.135, 0.018, 0.058, 0.012), gold, 's' + n, 0.003);
  });
  B.collar(F, bands, 0.085, 0.232, 0.017);
  // scarab holding the sun, over the heart
  F.add(ell(0, 1.43, -0.152, 0.036, 0.045, 0.02), soul, 'chest', 0.002); F.pair(s => { for (let i = 0; i < 4; i++) F.add(rope(curve([[0.03 * s, 1.435 - i * 0.008, -0.15], [(0.1 + i * 0.006) * s, 1.475 - i * 0.022, -0.15], [(0.165 - i * 0.012) * s, 1.5 - i * 0.036, -0.13]], 6), 0.0095, 0.005), gold, 'chest', 0.002); });
  F.add(B.band(1.03, 0.172, 0.14, 0.03, 0.013), gold, 'hips', 0.003); B.kilt(F, { top: 1.03, len: 0.44, rx: 0.17, rz: 0.142, flare: 0.3, pleats: 30, sway: 0.05 }, linen, gold);
  F.add(both(B.band(0.83, 0.205, 0.178, 0.2, 0.012), (x, y, z) => z + 0.02, (x, y) => abs(x) - 0.06 + (1.03 - y) * -0.06), M(0x1238a0, 0.35, 0.3, { p: (x, y) => sin(y * 120) > 0.2 ? rgb(0xe0a030) : rgb(0x1540b8) }), B.hang(1, 0.6, 0.7), 0.003); F.add(tube(0, 1.03, -0.15, 0.042, 0.012, 0.005, [PI / 2, 0, 0]), gold, 'hips', 0.003); F.paint(ball(0, 1.03, -0.163, 0.022), soul);
  // the jackal
  F.group('head', 0.0062, 8000); const H = 'head'; F.add(ell(0, 1.9, 0.01, 0.098, 0.1, 0.125), fur, H, 0); F.add(cone2([0, 1.885, -0.08], [0, 1.862, -0.27], 0.06, 0.03), fur, H, 0.05); F.add(cone2([0, 1.838, -0.05], [0, 1.828, -0.235], 0.045, 0.02), fur, H, 0.02); F.add(ell(0, 1.872, -0.292, 0.022, 0.017, 0.018), dark, H, 0.008); F.add(cone2([0, 1.62, 0.01], [0, 1.85, 0.02], 0.07, 0.07), fur, H, 0.04);
  F.cut(ell(0, 1.845, -0.2, 0.05, 0.004, 0.1, [-0.06, 0, 0]), 0.004); F.pair(s => { F.add(ell(0.05 * s, 1.925, -0.085, 0.03, 0.016, 0.045, [0.2, 0.35 * s, 0.35 * s]), fur, H, 0.02); F.add(ell(0.052 * s, 1.9, -0.095, 0.019, 0.0125, 0.032, [0.16, 0.42 * s, 0]), soul, H, 0.001); F.paint(ell(0.055 * s, 1.895, -0.095, 0.034, 0.022, 0.062, [0.16, 0.42 * s, 0]), gold, 0.002); F.paint(ell(0.052 * s, 1.9, -0.095, 0.021, 0.0145, 0.036, [0.16, 0.42 * s, 0]), soul, 0.001);
    F.add(less(cone2([0.058 * s, 1.97, 0.0], [0.11 * s, 2.25, 0.02], 0.052, 0.007), ell(0.088 * s, 2.06, -0.048, 0.024, 0.13, 0.034, [-0.08, 0, -0.17 * s])), fur, H, 0.012); F.paint(ell(0.088 * s, 2.06, -0.046, 0.03, 0.14, 0.032, [-0.08, 0, -0.17 * s]), M(0x7c5a22, 0.5, 0.5)); F.add(ring(0.068 * s, 2.0, 0.002, 0.052, 0.008, [0, 0, -0.18 * s]), gold, H, 0.003); });
  B.nemes(F, 0xe0a030, 0x143a9c, { front: -0.03 }); B.cobra(F, 0, 1.965, -0.115, 1.25, gold, soul);
  // was-sceptre and a glowing ankh
  { const [x, y, z] = HAND(1), T = 'hR'; F.group('staff', 0.0085, 2400); F.add(cone2([x, 0.14, z], [x, 2.05, z], 0.0165, 0.0165), gold, T, 0); F.pair(s => F.add(cone2([x, 0.2, z], [x, 0.06, z + 0.035 * s], 0.014, 0.008), gold, T, 0.006)); F.add(rope(curve([[x, 2.03, z], [x, 2.1, z - 0.02], [x, 2.12, z - 0.1], [x, 2.07, z - 0.19]], 8), [0.022, 0.028, 0.034, 0.036, 0.034, 0.03, 0.026, 0.021, 0.015]), gold, T, 0.01); F.pair(s => F.add(cone2([x + 0.014 * s, 2.13, z], [x + 0.03 * s, 2.24, z + 0.05], 0.014, 0.004), gold, T, 0.006)); F.add(ball(x, 2.125, z - 0.05, 0.02), soul, T, 0); for (const q of [1.9, 1.3, 0.8, 0.5]) F.add(tube(x, q, z, 0.024, 0.018), lapis, T, 0.002); F.add(ring(x, 1.96, z, 0.03, 0.009), soul, T, 0.001); }
  { const [x, y, z] = HAND(-1), T = 'hL'; F.group('ankh', 0.008, 1000); F.add(cone2([x, y - 0.06, z], [x, y - 0.28, z], 0.012, 0.018), soul, T, 0); F.add(cone2([x, y - 0.1, z - 0.085], [x, y - 0.1, z + 0.085], 0.015, 0.015), soul, T, 0.01); F.add(B.spin(ring(x, y + 0.012, z, 0.055, 0.013, null, 1, 1.35), [0, 0, PI / 2]), soul, T, 0.008); }
  B.cloak(F, { top: 1.56, len: 1.02, wide: 0.17, flare: 0.3, back: 0.15, out: 0.2, folds: 6, nu: 30, nv: 20, m: (u, v) => M(Math.floor(v * 9) % 2 ? 0x0f1730 : 0x141f42, 0.7), hem: gold, band: 0.04, side: 0.06, at: 0.8 });
  return F;
};
