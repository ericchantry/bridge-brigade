// one of Anubis's jackal warriors
'use strict';
const B = require('./body.js'), { M, ball, ell, cone2, any, rope, curve, box, tube, ring, slab, spun, swell, within, both, less, noise, spin, Figure, HAND, sd, rgb, step, mix, clamp } = B, { sin, cos, PI, abs, max, min, hypot, atan2, floor } = Math;
module.exports = () => {
  const F = new Figure('jackal'), fur = M(0x1a2a30, 0.45, 0, { n: 0.2 }), gold = M(0xd8a030, 0.3, 0.8), soul = M(0x35f0c8, 0.3, 0, { g: 3, n: 0 }), cloth = M(0x2f8f86, 0.7), H = 'head';
  F.group('body', 0.013, 2300); B.torso(F, fur, { bulk: 1.1 }); F.pair(s => { B.arm(F, s, fur, { bulk: 1.25, fist: 1.2 }); B.leg(F, s, fur, fur, { bulk: 1.2 }); F.add(cone2([0.54 * s, 1.294, 0.014], [0.658 * s, 1.157, 0], 0.07, 0.056), gold, 'f' + sd(s), 0.003); F.add(both(ell(0.292 * s, 1.59, 0.01, 0.12, 0.085, 0.118, [0, 0, -0.38 * s]), (x, y) => 1.575 - (x * s - 0.29) * 0.55 - y), gold, [['u' + sd(s), 0.65], ['chest', 0.35]], 0.004); });
  B.kilt(F, { top: 1.03, len: 0.4, rx: 0.17, rz: 0.14, flare: 0.34, pleats: 10, deep: 0.006 }, cloth, gold); F.add(tube(0, 1.44, -0.13, 0.05, 0.03, 0.006, [PI / 2, 0, 0]), soul, 'chest', 0.002);
  F.group('head', 0.011, 900); F.add(ell(0, 1.9, 0.01, 0.1, 0.1, 0.125), fur, H, 0); F.add(cone2([0, 1.885, -0.08], [0, 1.862, -0.27], 0.062, 0.03), fur, H, 0.05); F.add(cone2([0, 1.62, 0.01], [0, 1.85, 0.02], 0.08, 0.075), fur, H, 0.04); F.pair(s => { F.add(cone2([0.058 * s, 1.97, 0], [0.11 * s, 2.25, 0.02], 0.054, 0.01), fur, H, 0.012); F.add(ell(0.055 * s, 1.905, -0.095, 0.024, 0.018, 0.034, [0.16, 0.42 * s, 0]), soul, H, 0.001); }); F.add(both(swell(ell(0, 1.72, 0, 0.12, 0.05, 0.12), 0), () => -1), gold, H, 0.004);
  { const [x, y, z] = HAND(1); F.group('khopesh', 0.012, 420); F.add(cone2([x, y - 0.08, z], [x, y + 0.2, z], 0.018), gold, 'hR', 0); F.add(slab(x, y + 0.19, z, [[-0.02, 0], [-0.02, 0.12], [-0.1, 0.27], [-0.11, 0.42], [-0.04, 0.56], [0.03, 0.58], [-0.02, 0.42], [0, 0.26], [0.02, 0.12], [0.02, 0]], 0.014, 0.4, 0.001, [0, -PI / 2, 0]), soul, 'hR', 0.002); }
  return F;
};
