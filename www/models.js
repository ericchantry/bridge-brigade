/* Geometry for every character and prop. Each vertex carries colour plus how rough and how metallic
   it is, so helmets shine, cloth stays matte and blades glint while sharing one draw call. */
(function () {
  'use strict';
  const T = THREE, C = h => new T.Color(h), SKIN = 0xe9a477;
  const CLOTH = [0.86, 0], PAINT = [0.24, 0], STEEL = [0.32, 1], LEATHER = [0.6, 0], FLESH = [0.55, 0], BONE = [0.42, 0], GLOW = [0.3, 0], GOLD = [0.3, 0.42];
  // part(geometry, colour, surface, x,y,z, rotation, scale). Colours are darkened towards the ground side: baked sky light.
  function part(g, color, surf = CLOTH, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    g = g.index ? g.toNonIndexed() : g;
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz)));
    const n = g.attributes.position.count, c = C(color), a = new Float32Array(n * 3), m = new Float32Array(n * 2), N = g.attributes.normal;
    for (let i = 0; i < n; i++) { const k = surf === GLOW ? 1.6 : 0.66 + 0.34 * Math.min(1, Math.max(0, N.getY(i) * 0.6 + 0.62)); a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; m[i * 2] = surf[0]; m[i * 2 + 1] = surf[1]; }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aMat', new T.BufferAttribute(m, 2)); return g;
  }
  function merge(list) {
    const out = new T.BufferGeometry();
    for (const [k, w] of [['position', 3], ['normal', 3], ['color', 3], ['aMat', 2]]) {
      const len = list.reduce((s, g) => s + g.attributes[k].array.length, 0), a = new Float32Array(len); let o = 0;
      for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
      out.setAttribute(k, new T.BufferAttribute(a, w));
    }
    return out;
  }
  const ball = (r, w = 14, h = 9) => new T.SphereGeometry(r, w, h);
  const cap = (r, l, n = 8) => new T.CapsuleGeometry(r, l, n > 12 ? 4 : 2, n);
  const box = (x, y, z) => new T.BoxGeometry(x, y, z);
  const tube = (a, b, h, n = 16) => new T.CylinderGeometry(a, b, h, n);
  const cone = (r, h, n = 10) => new T.ConeGeometry(r, h, n);
  const ringG = (r, t, a = Math.PI * 2, n = 20) => new T.TorusGeometry(r, t, 7, n, a);
  const lathe = (pts, n = 20) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), n);
  const horn = (s, len = 0.34) => { const c = new T.CatmullRomCurve3([[0, 0, 0], [0.13 * s, 0.03, 0], [0.22 * s, 0.14, 0], [0.22 * s, len, 0]].map(p => new T.Vector3(...p))); const g = new T.TubeGeometry(c, 8, 0.062, 8); const P = g.attributes.position, q = new T.Vector3(); for (let i = 0; i <= 8; i++) { c.getPointAt(i / 8, q); const k = 1 - i / 8 * 0.92; for (let j = 0; j <= 8; j++) { const v = i * 9 + j; P.setXYZ(v, q.x + (P.getX(v) - q.x) * k, q.y + (P.getY(v) - q.y) * k, q.z + (P.getZ(v) - q.z) * k); } } g.computeVertexNormals(); return g; };
  const helmet = lathe([[0, 0.3], [0.09, 0.292], [0.18, 0.25], [0.25, 0.17], [0.285, 0.06], [0.29, -0.02], [0.345, -0.05], [0.35, -0.075], [0.3, -0.07], [0.27, -0.04]], 24);

  // --- blue trooper, facing away from the camera
  const soldier = (cloth, main, dark, trim, extra) => ({
    body: merge([...extra,
      part(cap(0.225, 0.28, 16), cloth, CLOTH, 0, 0.93, 0, 0, 0, 0, 1.12, 1, 0.9),
      part(box(0.4, 0.34, 0.3), dark, LEATHER, 0, 1.0, -0.08), part(box(0.13, 0.12, 0.08), dark, LEATHER, 0.12, 0.93, -0.26), part(box(0.13, 0.12, 0.08), dark, LEATHER, -0.12, 0.93, -0.26),
      part(tube(0.262, 0.25, 0.1, 18), 0x3a2a1c, LEATHER, 0, 0.72, 0), part(box(0.1, 0.09, 0.03), 0xd9a92c, GOLD, 0, 0.72, 0.26),
      part(box(0.36, 0.4, 0.19), main, LEATHER, 0, 1.03, 0.26), part(tube(0.085, 0.085, 0.4, 12), 0x8b97a5, STEEL, 0, 1.28, 0.28, 0, 0, Math.PI / 2), part(box(0.3, 0.06, 0.03), 0xffc428, PAINT, 0, 1.07, 0.365), part(box(0.05, 0.4, 0.21), dark, LEATHER, 0.1, 1.03, 0.265), part(box(0.05, 0.4, 0.21), dark, LEATHER, -0.1, 1.03, 0.265),
      part(ball(0.12, 12, 9), main, PAINT, 0.29, 1.18, 0, 0, 0, 0, 1, 0.8, 1), part(ball(0.12, 12, 9), main, PAINT, -0.29, 1.18, 0, 0, 0, 0, 1, 0.8, 1),
      part(ball(0.195), SKIN, FLESH, 0, 1.42, 0), part(helmet.clone(), main, PAINT, 0, 1.47, 0), part(ringG(0.292, 0.032, Math.PI, 22), trim, PAINT, 0, 1.47, 0, 0, Math.PI / 2, 0), part(ringG(0.286, 0.02), dark, LEATHER, 0, 1.475, 0, Math.PI / 2),
      part(box(0.1, 0.14, 0.44), 0x27303d, STEEL, 0.05, 1.05, -0.42), part(box(0.075, 0.2, 0.1), 0x1a2029, LEATHER, 0.05, 0.93, -0.36), part(tube(0.036, 0.036, 0.42, 12), 0x5a6573, STEEL, 0.05, 1.07, -0.82, Math.PI / 2), part(tube(0.055, 0.055, 0.13, 12), 0xffb91c, PAINT, 0.05, 1.07, -1.0, Math.PI / 2), part(box(0.05, 0.06, 0.18), 0x1a2029, STEEL, 0.05, 1.16, -0.44)
    ]),
    leg: merge([part(cap(0.112, 0.22), main, CLOTH, 0, -0.18, 0), part(cap(0.1, 0.2), main, CLOTH, 0, -0.4, 0), part(box(0.13, 0.1, 0.06), dark, PAINT, 0, -0.32, -0.1), part(cap(0.105, 0.09), 0x2a2320, LEATHER, 0, -0.51, 0), part(cap(0.09, 0.15), 0x2a2320, LEATHER, 0, -0.585, -0.06, Math.PI / 2)]),
    arm: merge([part(cap(0.09, 0.14), cloth, CLOTH, 0, -0.12, 0), part(cap(0.078, 0.15), cloth, CLOTH, 0, -0.29, 0), part(ringG(0.07, 0.024), dark, LEATHER, 0, -0.38, 0, Math.PI / 2), part(ball(0.092, 12, 9), 0x33291f, LEATHER, 0, -0.45, 0)])
  });
  const trooper = soldier(0x9fd0ea, 0x0d5fc0, 0x0a3f85, 0xf4f7fa, []);
  // heroes: the same build in their own colours, each with one thing you can spot from behind
  const plus = (z, s, c) => [part(box(0.26 * s, 0.09 * s, 0.03), c, PAINT, 0, 1.05, z), part(box(0.09 * s, 0.26 * s, 0.03), c, PAINT, 0, 1.05, z)];
  const heroes = {
    medic: soldier(0xf2f5f7, 0xe9edf0, 0x2f9e5b, 0x2fbf6a, [part(box(0.4, 0.42, 0.06), 0xf7f9fa, PAINT, 0, 1.05, 0.38), ...plus(0.42, 1.15, 0x1fae5a)]),
    sniper: soldier(0x51624a, 0x3d4d38, 0x26301f, 0x9db36a, [part(tube(0.03, 0.034, 1.25, 10), 0x2a3038, STEEL, 0.05, 1.09, -1.0, Math.PI / 2), part(tube(0.055, 0.055, 0.32, 12), 0x11151a, STEEL, 0.05, 1.21, -0.5, Math.PI / 2), part(box(0.5, 0.75, 0.05), 0x55663f, CLOTH, 0, 0.95, 0.4, 0.12)]),
    guardian: soldier(0xd9a92c, 0xc99a35, 0x5b3a12, 0xfff1c0, [part(box(1.15, 1.25, 0.09), 0xb8862a, GOLD, 0, 0.92, -0.72), part(box(0.95, 1.05, 0.12), 0x1f5fb5, PAINT, 0, 0.92, -0.72), part(ball(0.2, 16, 10), 0xffd45c, GOLD, 0, 0.92, -0.8, 0, 0, 0, 1, 1, 0.5)])
  };

  // --- red raider, same facing; the scene turns him round
  const raiderHead = (big) => [
    part(ball(0.2), SKIN, FLESH, 0, 1.42, 0), part(ball(0.036, 8, 6), 0x140808, PAINT, 0.075, 1.425, -0.18), part(ball(0.036, 8, 6), 0x140808, PAINT, -0.075, 1.425, -0.18),
    part(box(0.09, 0.022, 0.03), 0x3b1d0e, CLOTH, 0.075, 1.475, -0.185, 0, 0, -0.35), part(box(0.09, 0.022, 0.03), 0x3b1d0e, CLOTH, -0.075, 1.475, -0.185, 0, 0, 0.35),
    part(cone(0.15, 0.26, 12), big ? 0xd8671c : 0x5b2c12, CLOTH, 0, 1.27, -0.1, Math.PI + 0.25, 0, 0, 1.1, big ? 1.5 : 1, 0.75), part(ball(0.045, 8, 6), 0xd98a63, FLESH, 0, 1.39, -0.21),
    part(helmet.clone(), 0xc50d18, PAINT, 0, 1.5, 0, -0.1), part(ringG(0.292, 0.026), 0xb8862a, GOLD, 0, 1.49, 0, Math.PI / 2 - 0.1), part(box(0.05, 0.16, 0.03), 0xb8862a, GOLD, 0, 1.45, -0.27),
    part(horn(1), 0xf1e2c0, BONE, 0.24, 1.58, 0), part(horn(-1), 0xf1e2c0, BONE, -0.24, 1.58, 0)
  ];
  const raider = {
    body: merge([
      part(cap(0.24, 0.26, 16), 0x571019, CLOTH, 0, 0.93, 0, 0, 0, 0, 1.18, 1, 0.92), part(ball(0.2, 14, 10), 0xc98560, FLESH, 0, 1.06, -0.1, 0, 0, 0, 0.75, 0.9, 0.7),
      part(ringG(0.2, 0.085), 0x8a5a33, CLOTH, 0, 1.2, 0, Math.PI / 2 - 0.15, 0, 0, 1.15, 1.1, 1), part(box(0.07, 0.62, 0.03), 0x3a2314, LEATHER, 0.02, 0.98, -0.255, 0.06, 0, 0.62),
      part(tube(0.275, 0.26, 0.11, 18), 0x2b1a10, LEATHER, 0, 0.71, 0), part(ringG(0.06, 0.02), 0xc99a35, GOLD, 0, 0.71, -0.27), part(box(0.2, 0.2, 0.04), 0x6d1420, CLOTH, 0, 0.58, -0.22), part(box(0.2, 0.2, 0.04), 0x6d1420, CLOTH, 0, 0.58, 0.22),
      ...raiderHead(false)
    ]),
    leg: merge([part(cap(0.118, 0.22), 0xb0101b, CLOTH, 0, -0.18, 0), part(cap(0.105, 0.18), 0x8d0c16, CLOTH, 0, -0.38, 0), part(cap(0.12, 0.1), 0x6b4526, CLOTH, 0, -0.49, 0), part(cap(0.095, 0.15), 0x2b1a10, LEATHER, 0, -0.585, -0.06, Math.PI / 2)]),
    arm: merge([part(cap(0.1, 0.14), SKIN, FLESH, 0, -0.12, 0), part(cap(0.088, 0.14), SKIN, FLESH, 0, -0.3, 0), part(tube(0.1, 0.092, 0.14, 12), 0x3a2314, LEATHER, 0, -0.33, 0), part(ball(0.11, 12, 9), 0xe9e2d2, LEATHER, 0, -0.46, 0)])
  };
  // what is left once the magic has had its way
  const OLD = 0xe9dfc3, bone = (len, r) => [part(tube(r * 0.62, r * 0.62, len, 8), OLD, BONE, 0, -len / 2, 0), part(ball(r * 1.15, 8, 6), OLD, BONE, 0, 0, 0), part(ball(r * 1.1, 8, 6), OLD, BONE, 0, -len, 0)];
  const at = (list, x, y, z) => list.map(g => { g.translate(x, y, z); return g; });
  const skeleton = {
    body: merge([
      part(ball(0.19, 16, 12), OLD, BONE, 0, 1.46, 0, 0, 0, 0, 0.94, 1.05, 1.08), part(box(0.2, 0.12, 0.17), OLD, BONE, 0, 1.3, -0.07), part(box(0.17, 0.018, 0.03), 0x1a1210, PAINT, 0, 1.305, -0.155),
      ...[1, -1].flatMap(s => [part(ball(0.056, 10, 8), 0x140c0a, PAINT, 0.075 * s, 1.45, -0.158), part(ball(0.026, 8, 6), 0x7dff9a, GLOW, 0.075 * s, 1.45, -0.2)]), part(cone(0.026, 0.06, 5), 0x140c0a, PAINT, 0, 1.385, -0.19),
      ...Array.from({ length: 8 }, (_, i) => part(ball(0.047, 8, 6), OLD, BONE, 0, 0.72 + i * 0.072, 0.05, 0, 0, 0, 1, 0.7, 1)),
      ...Array.from({ length: 5 }, (_, i) => part(ringG(0.2 - Math.abs(i - 1.6) * 0.018, 0.02, Math.PI * 1.72, 18), OLD, BONE, 0, 0.88 + i * 0.075, -0.03, Math.PI / 2 - 0.18, 0, Math.PI * 0.64, 1, 0.82, 1)),
      part(box(0.05, 0.3, 0.03), OLD, BONE, 0, 1.03, -0.19), part(cap(0.028, 0.42, 6), OLD, BONE, 0, 1.19, -0.06, 0, 0, Math.PI / 2), part(ball(0.15, 12, 8), OLD, BONE, 0, 0.68, 0.01, 0, 0, 0, 1.15, 0.55, 0.75),
      part(horn(1), 0xf1e2c0, BONE, 0.14, 1.56, 0), part(horn(-1), 0xf1e2c0, BONE, -0.14, 1.56, 0)
    ]),
    leg: merge([...bone(0.27, 0.042), ...at(bone(0.27, 0.036), 0, -0.29, 0), part(box(0.09, 0.05, 0.22), OLD, BONE, 0, -0.62, -0.05)]),
    arm: merge([...bone(0.2, 0.036), ...at(bone(0.2, 0.031), 0, -0.22, 0), ...[-1, 0, 1].map(i => part(cap(0.014, 0.09, 5), OLD, BONE, i * 0.032, -0.49, 0, 0, 0, i * 0.2))])
  };
  const club = (len, r) => { const a = [part(tube(0.035, 0.045, len, 10), 0x5b3a1e, LEATHER, 0, -0.46, -len / 2 + 0.1, Math.PI / 2), part(tube(r, r * 0.8, len * 0.42, 14), 0x4a5058, STEEL, 0, -0.46, -len + 0.12, Math.PI / 2)]; for (let i = 0; i < 12; i++) { const t = i / 4 * Math.PI * 2 + (i >> 2) * 0.5; a.push(part(cone(0.035, 0.13, 7), 0xb9c0c8, STEEL, Math.cos(t) * (r + 0.03), -0.46 + Math.sin(t) * (r + 0.03), -len + 0.0 + (i >> 2) * len * 0.13, 0, 0, t - Math.PI / 2)); } return a; };
  const chief = {
    body: merge([
      part(cap(0.31, 0.24, 20), 0x571019, CLOTH, 0, 0.93, 0, 0, 0, 0, 1.22, 1, 0.98), part(ball(0.27, 18, 12), 0xc98560, FLESH, 0, 0.98, -0.12, 0, 0, 0, 0.95, 1, 0.8),
      part(ringG(0.27, 0.12, Math.PI * 2, 26), 0x7a4b28, CLOTH, 0, 1.23, 0, Math.PI / 2 - 0.12, 0, 0, 1.25, 1.1, 1.1), part(box(0.6, 0.8, 0.05), 0x7d0f1a, CLOTH, 0, 0.86, 0.33, 0.1),
      part(tube(0.36, 0.34, 0.14, 22), 0x2b1a10, LEATHER, 0, 0.7, 0), part(ball(0.11, 14, 10), 0xd9a92c, GOLD, 0, 0.7, -0.34, 0, 0, 0, 1.2, 1.1, 0.5), part(box(0.34, 0.26, 0.05), 0x8a6a2a, GOLD, 0, 0.55, -0.3),
      ...[1, -1].flatMap(s => [part(ball(0.2, 16, 10), 0x5b636d, STEEL, 0.42 * s, 1.22, 0, 0, 0, 0, 1, 0.75, 1), part(cone(0.05, 0.22, 8), 0xf1e2c0, BONE, 0.47 * s, 1.42, 0, 0, 0, -0.35 * s), part(cone(0.045, 0.18, 8), 0xf1e2c0, BONE, 0.58 * s, 1.33, 0, 0, 0, -0.9 * s)]),
      ...raiderHead(true), part(cone(0.05, 0.22, 8), 0xd9a92c, GOLD, 0, 1.88, 0)
    ]),
    leg: merge([part(cap(0.15, 0.2), 0x8d0c16, CLOTH, 0, -0.18, 0), part(cap(0.14, 0.16), 0x6b4526, CLOTH, 0, -0.42, 0), part(box(0.2, 0.2, 0.08), 0x5b636d, STEEL, 0, -0.36, -0.13), part(cap(0.12, 0.18), 0x2b1a10, LEATHER, 0, -0.57, -0.06, Math.PI / 2)]),
    arm: merge([part(cap(0.135, 0.14), SKIN, FLESH, 0.05, -0.12, 0), part(cap(0.12, 0.14), SKIN, FLESH, 0.03, -0.32, 0), part(tube(0.14, 0.125, 0.18, 14), 0x5b636d, STEEL, 0.02, -0.34, 0), part(ball(0.13, 12, 9), 0x2b1a10, LEATHER, 0, -0.47, 0), ...club(1.05, 0.13)])
  };
  const SHELL = 0xc8430f, crab = {
    body: merge([part(ball(0.42, 20, 12), SHELL, PAINT, 0, 0.52, 0, 0, 0, 0, 1.25, 0.56, 0.95), part(ball(0.36, 16, 8), 0xf0b58a, FLESH, 0, 0.45, 0, 0, 0, 0, 1.2, 0.5, 0.95), ...[-0.25, 0, 0.25].map(x => part(ball(0.06, 8, 6), 0xe8662a, PAINT, x, 0.73 - Math.abs(x) * 0.12, 0.05)), ...[1, -1].flatMap(s => [part(tube(0.03, 0.035, 0.2, 8), SHELL, PAINT, 0.14 * s, 0.78, -0.24), part(ball(0.075, 12, 8), 0xffffff, PAINT, 0.14 * s, 0.9, -0.24), part(ball(0.04, 8, 6), 0x100808, PAINT, 0.14 * s, 0.9, -0.3)])]),
    leg: merge([-0.2, 0, 0.2].flatMap(z => [1].map(() => part(cap(0.045, 0.34, 8), 0xa8350a, PAINT, 0, -0.32, z, 0, 0, 0.5)))),
    arm: merge([part(cap(0.07, 0.24, 8), SHELL, PAINT, 0.1, -0.3, 0), part(ball(0.17, 12, 9), SHELL, PAINT, 0.1, -0.56, 0, 0, 0, 0, 0.8, 1.1, 0.6), part(cone(0.09, 0.28, 8), 0xf0884a, PAINT, 0.03, -0.78, 0, Math.PI, 0, 0.2), part(cone(0.07, 0.24, 8), 0xf0884a, PAINT, 0.19, -0.76, 0, Math.PI, 0, -0.25)])
  };

  // --- props
  const plate = merge([part(box(0.98, 1.18, 0.07), 0x6a4423, LEATHER), part(box(1.02, 0.09, 0.12), 0x767e88, STEEL, 0, 0.56), part(box(1.02, 0.09, 0.12), 0x767e88, STEEL, 0, -0.56), part(box(0.09, 1.2, 0.12), 0x767e88, STEEL, 0.47), part(box(0.09, 1.2, 0.12), 0x767e88, STEEL, -0.47), part(box(0.2, 1.06, 0.09), 0x9c1220, PAINT), part(ball(0.18, 16, 10), 0xc99a35, GOLD, 0, 0, 0.04, 0, 0, 0, 1, 1, 0.7), ...[-1, 1].flatMap(x => [-1, 1].map(y => part(ball(0.04, 8, 6), 0xd5dbe2, STEEL, x * 0.34, y * 0.42, 0.05)))]);
  const keg = merge([part(lathe([[0, -0.32], [0.24, -0.32], [0.3, -0.12], [0.31, 0], [0.3, 0.12], [0.24, 0.32], [0, 0.32]], 18), 0x20232c, PAINT), part(tube(0.315, 0.315, 0.07, 18), 0xff6a14, PAINT, 0, 0.13), part(tube(0.315, 0.315, 0.07, 18), 0xff6a14, PAINT, 0, -0.13), part(tube(0.03, 0.03, 0.2, 6), 0xcdb98a, CLOTH, 0, 0.41), part(ball(0.075, 8, 6), 0xffd54a, GLOW, 0, 0.53)]);
  const chest = merge([part(box(1.86, 0.92, 1.24), 0x7b4a1f, LEATHER, 0, 0.46), part(tube(0.62, 0.62, 1.86, 20), 0x8c5626, LEATHER, 0, 0.92, 0, 0, 0, Math.PI / 2), ...[-0.82, 0, 0.82].flatMap(x => [part(box(0.16, 0.98, 1.32), 0xe0a92a, GOLD, x, 0.47), part(ringG(0.63, 0.06, Math.PI, 18), 0xe0a92a, GOLD, x, 0.92, 0, 0, Math.PI / 2, 0, 1, 1, 1.4)]), part(box(1.96, 0.13, 1.34), 0xe0a92a, GOLD, 0, 0.92), part(box(0.34, 0.4, 0.1), 0xffd45c, GOLD, 0, 0.86, 0.68), part(box(0.07, 0.14, 0.04), 0x20140a, PAINT, 0, 0.83, 0.74)]);
  const mine = (() => { const a = [part(ball(0.55, 24, 16), 0x2b303a, STEEL), part(ringG(0.555, 0.035), 0x171a20, STEEL, 0, 0, 0, Math.PI / 2)]; for (let i = 0; i < 14; i++) { const y = 1 - (i + 0.5) / 7, r = Math.sqrt(1 - y * y), t = i * 2.4, v = new T.Vector3(Math.cos(t) * r, y, Math.sin(t) * r), q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v); for (const [g0, o] of [[part(cone(0.085, 0.3, 9), 0xaeb6bf, STEEL), 0.68], [part(ball(0.045, 8, 6), 0xff2a1a, GLOW), 0.83]]) { g0.applyQuaternion(q); g0.translate(v.x * o, v.y * o, v.z * o); a.push(g0); } } return merge(a); })();
  const coin = merge([part(tube(0.42, 0.42, 0.09, 28), 0xffa81a, GOLD, 0, 0, 0, Math.PI / 2), part(ringG(0.4, 0.035, Math.PI * 2, 28), 0xffc22e, GOLD, 0, 0, 0.03), part(ringG(0.4, 0.035, Math.PI * 2, 28), 0xffc22e, GOLD, 0, 0, -0.03), ...[0.05, -0.05].map(z => part(new T.CircleGeometry(0.2, 5), 0xffe07a, GOLD, 0, 0, z * 1.05, 0, z < 0 ? Math.PI : 0, Math.PI / 10))]);
  const spear = merge([part(tube(0.022, 0.026, 1.5, 7), 0x6a4423, LEATHER, 0, 0, 0, Math.PI / 2), part(cone(0.07, 0.3, 8), 0xc9d0d8, STEEL, 0, 0, 0.88, Math.PI / 2), part(cone(0.06, 0.2, 6), 0xc50d18, CLOTH, 0, 0, -0.7, Math.PI / 2)]);
  const rail = merge([part(tube(0.05, 0.06, 1.35, 10), 0x59616b, STEEL, 0, 0.67), part(ball(0.075, 10, 8), 0x7d8792, STEEL, 0, 1.36), part(tube(0.042, 0.042, 2, 8), 0x8c96a1, STEEL, 0, 1.32, 1, Math.PI / 2), part(tube(0.042, 0.042, 2, 8), 0x8c96a1, STEEL, 0, 0.86, 1, Math.PI / 2)]);

  // --- the war wagon: hull, spiked roller, turret
  const IRON = 0x565e69, wagonHull = merge([
    part(box(4.4, 1.5, 3.4), 0x4b3320, LEATHER, 0, 1.75), part(box(4.7, 0.3, 3.7), IRON, STEEL, 0, 2.55), part(box(4.7, 0.25, 3.7), IRON, STEEL, 0, 1.05),
    ...[-2.1, -0.7, 0.7, 2.1].flatMap(x => [part(box(0.22, 1.5, 0.16), IRON, STEEL, x, 1.8, 1.76), ...[1.3, 1.8, 2.3].map(y => part(ball(0.07, 8, 6), 0xaab2bc, STEEL, x, y, 1.86))]),
    part(box(3.6, 0.9, 0.18), 0x9c1220, PAINT, 0, 1.8, 1.72), ...[-1, 1].flatMap(s => [part(ball(0.2, 14, 10), 0xffb52a, GLOW, 1.15 * s, 1.95, 1.86, 0, 0, 0, 1.2, 0.75, 0.4), part(horn(s, 0.9), 0xf1e2c0, BONE, 1.9 * s, 2.6, 0.9, 0, 0, 0, 3, 2.2, 3)]),
    ...Array.from({ length: 7 }, (_, i) => part(cone(0.13, 0.45, 8), 0xdfe4ea, STEEL, (i - 3) * 0.5, 1.28, 1.95, Math.PI / 2 + 0.3))
  ]), wagonWheel = merge([part(tube(1.02, 1.02, 0.55, 28), 0x33251a, LEATHER, 0, 0, 0, 0, 0, Math.PI / 2), part(ringG(1.02, 0.1, Math.PI * 2, 30), IRON, STEEL, 0.2, 0, 0, 0, Math.PI / 2), part(ringG(1.02, 0.1, Math.PI * 2, 30), IRON, STEEL, -0.2, 0, 0, 0, Math.PI / 2), part(tube(0.25, 0.25, 0.75, 16), 0xc99a35, GOLD, 0, 0, 0, 0, 0, Math.PI / 2), ...[0, 1, 2, 3].map(i => part(box(0.62, 1.8, 0.18), 0x6a4423, LEATHER, 0, 0, 0, i * Math.PI / 4)), ...Array.from({ length: 10 }, (_, i) => { const t = i / 10 * Math.PI * 2; return part(cone(0.1, 0.3, 7), 0xaab2bc, STEEL, 0, Math.cos(t) * 1.17, Math.sin(t) * 1.17, t); })
  ]), turret = merge([part(lathe([[1.3, 0], [1.25, 0.35], [0.95, 0.85], [0.5, 1.1], [0, 1.18]], 26), 0x8d0f1b, PAINT), part(ringG(1.28, 0.1, Math.PI * 2, 30), IRON, STEEL, 0, 0.05, 0, Math.PI / 2), part(lathe([[0.3, -0.3], [0.42, 0], [0.38, 0.5], [0.3, 1.5], [0.42, 1.6], [0.42, 1.9], [0.28, 1.9], [0.26, 1.2]], 20), 0x3b424c, STEEL, 0, 0.55, 0.7, 1.05), ...Array.from({ length: 8 }, (_, i) => { const t = i / 8 * Math.PI * 2; return part(ball(0.07, 8, 6), 0xc99a35, GOLD, Math.cos(t) * 1.13, 0.55, Math.sin(t) * 1.13); })]);

  // --- the kraken's head; its arms are bent in the shader
  const krakenHead = (() => {
    const g = new T.SphereGeometry(1, 48, 36), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const up = Math.max(0, y), k = 1 + 0.55 * up; y = y * (1 + up * 0.95); const b = 0.035 * Math.sin(x * 11) * Math.sin(y * 9) * Math.sin(z * 11) + 0.02 * Math.sin(y * 23 + x * 9); x *= 1 + b + 0.16 * Math.sin(Math.min(1, up) * 3); z *= (1 + b) * 0.92; P.setXYZ(i, x * 2.15, y * 2.15 + 0.4, z * 2.15 - up * 1.1); }
    g.computeVertexNormals(); const SK = [0.34, 0], eye = s => [part(ball(0.62, 22, 16), 0xf6d24a, GLOW, 1.22 * s, 2.35, 1.5, 0, 0, 0, 1, 1.12, 0.62), part(box(0.17, 0.86, 0.1), 0x0a0508, PAINT, 1.25 * s, 2.35, 1.88), part(ball(0.72, 22, 14), 0x7c1f5e, SK, 1.2 * s, 2.72, 1.36, -0.5, 0, -0.32 * s, 1.12, 0.62, 0.78)];
    return merge([part(g, 0x7d1a63, SK), ...eye(1), ...eye(-1), ...Array.from({ length: 16 }, (_, i) => { const a = i * 2.4, y = 3.1 + (i % 5) * 0.45; return part(ball(0.15 + (i % 3) * 0.07, 10, 8), 0xc2478f, SK, Math.cos(a) * 1.75 * (1.15 - y * 0.12), y, Math.sin(a) * 1.4 - 1.0); }), part(cone(0.52, 1.1, 14), 0x2a1a14, PAINT, 0, 0.9, 2.0, Math.PI - 0.45)]);
  })();
  const arm = (() => { const g = new T.CylinderGeometry(1, 1, 1, 14, 34, false), s = []; g.translate(0, 0.5, 0); s.push(part(g, 0x7d1a63, [0.34, 0])); for (let i = 0; i < 15; i++) for (const x of [-0.4, 0.4]) s.push(part(ball(0.3, 8, 6), 0xf2a6c8, [0.4, 0], x, 0.2 + i * 0.052, 0.86, 0, 0, 0, 1, 0.045, 0.5)); return merge(s); })();

  const cage = merge([part(tube(1.0, 1.05, 0.16, 24), 0x4a5058, STEEL, 0, 0.08), part(tube(1.02, 1.0, 0.14, 24), 0x4a5058, STEEL, 0, 2.2), part(ringG(1.0, 0.04), 0x4a5058, STEEL, 0, 1.15, 0, Math.PI / 2), part(cone(0.95, 0.4, 24), 0x7d0f1a, PAINT, 0, 2.46), part(ball(0.14, 12, 9), 0xd9a92c, GOLD, 0, 2.7), ...Array.from({ length: 12 }, (_, i) => { const t = i / 12 * Math.PI * 2; return part(tube(0.04, 0.04, 2.1, 8), 0x7d858f, STEEL, Math.cos(t) * 0.95, 1.12, Math.sin(t) * 0.95); })]);
  // scenery: jagged peaks, coloured by height
  function peak(seed, rock, top, snowAt) {
    let g = new T.ConeGeometry(1, 1, 14, 9); const P = g.attributes.position, h = (x, y, z) => Math.sin(x * 7 + seed) * Math.cos(z * 6 - seed * 2) + 0.6 * Math.sin(y * 13 + x * 11 + seed * 3) + 0.4 * Math.cos(z * 17 + y * 9);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i) + 0.5, z = P.getZ(i), k = 1 + 0.17 * h(x, y, z) * (1 - y * 0.6); P.setXYZ(i, x * k, y * (1 + 0.05 * h(z, x, y)), z * k); }
    g = g.toNonIndexed(); g.computeVertexNormals(); const N = g.attributes.normal, Q = g.attributes.position, c = new Float32Array(Q.count * 3), m = new Float32Array(Q.count * 2), A = C(rock), B = C(top);
    for (let i = 0; i < Q.count; i++) { const f = Math.floor(i / 3) * 3, y = (Q.getY(f) + Q.getY(f + 1) + Q.getY(f + 2)) / 3, s = y + N.getY(f) * 0.3 > snowAt ? 1 : 0, sh = 0.8 + 0.4 * Math.abs(Math.sin(f * 12.9)); c[i * 3] = (s ? B.r : A.r * sh); c[i * 3 + 1] = (s ? B.g : A.g * sh); c[i * 3 + 2] = (s ? B.b : A.b * sh); m[i * 2] = 0.9; }
    g.setAttribute('color', new T.BufferAttribute(c, 3)); g.setAttribute('aMat', new T.BufferAttribute(m, 2)); return g;
  }
  window.Models = { skeleton, heroes, cage, peak, trooper, raider, chief, crab, plate, keg, chest, mine, coin, spear, rail, wagonHull, wagonWheel, turret, krakenHead, arm, part, merge, ball, box, tube, cone, ringG, lathe, C, STEEL, PAINT, LEATHER, CLOTH };
})();
