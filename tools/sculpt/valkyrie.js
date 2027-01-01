// one of Freya's riders
'use strict';
const B = require('./body.js'), { M, ball, ell, cone2, any, rope, curve, box, tube, ring, slab, spun, swell, within, both, less, noise, spin, Figure, HAND, sd, rgb, step, mix, clamp } = B, { sin, cos, PI, abs, max, min, hypot, atan2, floor } = Math;
module.exports = () => {
  const F = new Figure('valkyrie'), skin = M(0xeab592, 0.5), hair = M(0xe0a848, 0.55), steel = M(0xe6ecf4, 0.22, 0.7), gold = M(0xe8ab3c, 0.26, 0.9), cloth = M(0xf4ece0, 0.8), rose = M(0xff8ac4, 0.3, 0, { g: 2.6, n: 0 }), white = M(0xfbf6ec, 0.7, 0, { n: 0.1 });
  F.group('body', 0.012, 2600); B.torso(F, skin, { woman: 1 }); F.pair(s => { B.arm(F, s, skin, { woman: 1, bulk: 1.15, glove: gold, fist: 1.1 }); B.leg(F, s, cloth, steel, { woman: 1, bulk: 1.15 }); F.add(both(ell(0.288 * s, 1.58, 0.01, 0.1, 0.075, 0.1, [0, 0, -0.42 * s]), (x, y) => 1.56 - (x * s - 0.29) * 0.5 - y), gold, [['u' + sd(s), 0.65], ['chest', 0.35]], 0.004); });
  F.add(both(within(F.over(0.016), [0, 1.3, 0], 0.36), (x, y) => 1.04 - y, (x, y) => y - 1.56, x => abs(x) - 0.2), steel, 'chest', 0.004); F.add(ell(0, 1.44, -0.14, 0.03, 0.04, 0.02), rose, 'chest', 0.002); B.kilt(F, { top: 1.04, len: 0.55, rx: 0.16, rz: 0.13, flare: 0.36, pleats: 10, deep: 0.01, sway: 0.4 }, cloth, gold);
  F.group('head', 0.0095, 1500); B.face(F, skin, { woman: 1, brow: hair }); F.add(both(ell(0, 1.94, 0.02, 0.137, 0.135, 0.155), (x, y, z) => 1.93 - y - (z > 0 ? z * 0.7 : 0)), steel, 'head', 0.003); F.pair(s => { B.lock(F, [[0.08 * s, 1.9, 0.06], [0.11 * s, 1.72, 0.12], [0.13 * s, 1.5, 0.2], [0.1 * s, 1.3, 0.28]], 0.055, 0.015, hair, (x, y) => [['head', step(1.5, 1.76, y)], ['chest', 1 - step(1.5, 1.76, y)]], 0.3); for (let i = 0; i < 3; i++) B.feather(F, [0.13 * s, 1.98 + i * 0.012, -0.01], [0.35 * s, 0.8 + i * 0.15, 0.8 - i * 0.2], [s, 0.2, 0], 0.24, 0.035, gold, white, 'head', { nv: 2 }); });
  F.pair(s => B.wing(F, s, { m: white, mid: white, tip: M(0xffc0dc, 0.4, 0, { g: 0.7, n: 0 }), top: white, span: 1.25, lift: 1, n: 8 }));
  { const [x, y, z] = HAND(1); F.group('spear', 0.012, 420); F.add(cone2([x, 0.2, z], [x, 2.2, z], 0.018), gold, 'hR', 0); F.add(slab(x, 2.2, z, [[-0.016, 0], [-0.06, 0.1], [0, 0.42], [0.06, 0.1], [0.016, 0]], 0.018, 0.4, 0.001, [0, PI / 2, 0]), rose, 'hR', 0.002); }
  return F;
};
