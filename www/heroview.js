/* Draws the chosen hero: loads the sculpted figure, moves its joints, and plays powers and signature moves. */
window.HeroView = function (X) {
  'use strict';
  const { T, scene, real, U, COL, calm } = X, { sin, cos, PI, abs, min, max, hypot, random } = Math, clamp = Sim.clamp;
  const V3 = (x, y, z) => new T.Vector3(x, y, z), mix = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const UP = { hips: null, spine: 'hips', chest: 'spine', head: 'chest', uR: 'chest', uL: 'chest', fR: 'uR', fL: 'uL', hR: 'fR', hL: 'fL', tR: 'hips', tL: 'hips', sR: 'tR', sL: 'tL', oR: 'sR', oL: 'sL', wR: 'chest', wL: 'chest', vR: 'wR', vL: 'wL', tail: 'hips' };

  /* ---------- the hero's skin: metal, cloth and glowing parts in one material, with a coloured rim of light ---------- */
  const look = { uRim: { value: new T.Vector3(0.1, 0.17, 0.28) }, uPow: { value: 1 }, uTrail: { value: 0 }, uLock: { value: 0 } };
  const VH = 'attribute float aSway; uniform float uTime,uTrail;', VB = 'transformed+=aSway*vec3(sin(uTime*2.7+position.y*5.+position.z*6.)*.045,uTrail*.16+sin(uTime*3.3+position.x*8.)*.02,uTrail*.55+sin(uTime*4.1+position.y*6.+position.x*7.)*(.03+.07*uTrail));';
  const FR = f => f.replace('#include <common>', '#include <common>\nuniform vec3 uRim; uniform float uPow,uLock;').replace('float metalnessFactor=vMat.y;', 'float metalnessFactor=vMat.y>1.02?0.:vMat.y;')
    // gold should stay gold under a blue sky
    .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance=mix(radiance,vec3(dot(radiance,vec3(.3,.55,.15)))*vec3(1.08,1.,.9),.72); iblIrradiance=mix(iblIrradiance,vec3(dot(iblIrradiance,vec3(.3,.55,.15))),.4);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(vMat.y>1.02) totalEmissiveRadiance+=diffuseColor.rgb*(vMat.y-1.)*uPow; { float rm=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.); totalEmissiveRadiance+=uRim*rm*(.35+.65*clamp(normal.y*.5+.7,0.,1.)); }')
    // a hero who has not joined yet is only a dark outline
    .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.01,.016,.03)+uRim*3.5*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.),uLock);');
  const mat = real({ vertexColors: true, side: T.DoubleSide, shadowSide: T.FrontSide }, { verts: 1, key: 'god', uniforms: look, vHead: VH, vBody: VB, frag: FR });

  /* ---------- loading ---------- */
  const store = new Map();
  function load(id) {
    const old = store.get(id); if (old && (!old.retry || performance.now() < old.retry)) return old.wait; const e = { wait: null, kit: null, retry: 0 }; store.set(id, e);
    e.wait = fetch('gods/' + id + '.bin').then(r => { if (!r.ok) throw new Error(id); return r.arrayBuffer(); }).then(b => e.kit = unpack(b)).catch(() => { e.retry = performance.now() + 6000; return null; }); return e.wait;
  }
  function unpack(buf) {
    const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n; const take = (A, c) => { const a = new A(buf, o, c); o += Math.ceil(a.byteLength / 4) * 4; return a; };
    const out = { bones: head.bones, names: Object.keys(head.bones), geos: [] };
    for (const c of head.chunks) {
      const p = take(Uint16Array, c.n * 3), nr = take(Int8Array, c.n * 3), cl = take(Uint8Array, c.n * 3), mt = take(Uint8Array, c.n * 2), bn = take(Uint8Array, c.n * 2), wg = take(Uint8Array, c.n), sw = take(Uint8Array, c.n), ix = take(Uint16Array, c.t), g = new T.BufferGeometry(), F = (k, a) => new T.BufferAttribute(new Float32Array(a * c.n), a);
      const P = F(0, 3), N = F(0, 3), C = F(0, 3), M = F(0, 2), W = F(0, 4), S = F(0, 1), B = new T.BufferAttribute(new Uint16Array(4 * c.n), 4);
      for (let i = 0; i < c.n; i++) { for (let k = 0; k < 3; k++) { const j = i * 3 + k; P.array[j] = head.lo[k] + p[j] / 65535 * (head.hi[k] - head.lo[k]); N.array[j] = nr[j] / 127; C.array[j] = (cl[j] / 255) ** 2; } M.array[i * 2] = mt[i * 2] / 255; const m = mt[i * 2 + 1]; M.array[i * 2 + 1] = m >= 128 ? 1 + (m - 128) / 15 : m / 100; B.array[i * 4] = bn[i * 2]; B.array[i * 4 + 1] = bn[i * 2 + 1]; W.array[i * 4] = wg[i] / 255; W.array[i * 4 + 1] = 1 - wg[i] / 255; S.array[i] = sw[i] / 255; }
      g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('color', C); g.setAttribute('aMat', M); g.setAttribute('aSway', S); g.setAttribute('skinIndex', B); g.setAttribute('skinWeight', W); g.setIndex(new T.BufferAttribute(ix.slice(), 1)); g.userData.item = c.item; out.geos.push(g);
    }
    return out;
  }

  /* ---------- a figure on its bones ---------- */
  function rig(kit) {
    const b = {}, list = kit.names.map(n => { const q = new T.Bone(); q.name = n; b[n] = q; return q; }), root = new T.Group(); for (const n of kit.names) { const p = UP[n], a = kit.bones[n], c = p ? kit.bones[p] : [0, 0, 0]; b[n].position.set(a[0] - c[0], a[1] - c[1], a[2] - c[2]); b[n].rest = b[n].position.clone(); if (p) b[p].add(b[n]); else root.add(b[n]); }
    root.updateMatrixWorld(true); const sk = new T.Skeleton(list), r = { root, b, kit, meshes: [], item: null };
    for (const g of kit.geos) { const m = new T.SkinnedMesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; root.add(m); m.bind(sk, new T.Matrix4()); r.meshes.push(m); if (g.userData.item) r.item = m; }
    for (const s of ['R', 'L']) { r['du' + s] = b['f' + s].rest.clone().normalize(); r['df' + s] = b['h' + s].rest.clone().normalize(); } root.visible = false; scene.add(root); return r;
  }
  const rigs = new Map(); let busy = '';
  function get(id) { if (rigs.has(id)) return rigs.get(id); const e = store.get(id); if (e && e.kit) { const r = rig(e.kit); rigs.set(id, r); return r; } load(id); return null; }

  /* ---------- posing. Arms are given as directions (x right, y up, z back), hands as the tilt of what they hold ---------- */
  const q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion(), qc = new T.Quaternion(), eu = new T.Euler(), va = V3(0, 0, 0);
  const rot = (bone, x, y, z) => bone.quaternion.setFromEuler(eu.set(x, y, z, 'YXZ'));
  function blend(a, b, k) { const o = {}; for (const n in a) o[n] = b[n] === undefined ? a[n] : Array.isArray(a[n]) ? a[n].map((v, i) => mix(v, b[n][i], k)) : mix(a[n], b[n], k); for (const n in b) if (o[n] === undefined) o[n] = b[n]; return o; }
  const REST = { hips: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], RU: [0.35, -0.9, 0.05], RF: [0.15, -0.7, -0.6], RH: [-0.3, 0, 0], LU: [-0.35, -0.9, 0.05], LF: [-0.15, -0.7, -0.6], LH: [-0.3, 0, 0], legs: [0.06, -0.1, -0.1, -0.12], y: 0, wings: 0, flap: 0.15 };
  function pose(r, p) {
    const b = r.b; b.hips.position.copy(b.hips.rest).y += p.y; rot(b.hips, ...p.hips); rot(b.spine, p.chest[0] * 0.4, p.chest[1] * 0.4, p.chest[2] * 0.4); rot(b.chest, p.chest[0] * 0.6, p.chest[1] * 0.6, p.chest[2] * 0.6); rot(b.head, ...p.head);
    qc.copy(b.hips.quaternion).multiply(b.spine.quaternion).multiply(b.chest.quaternion);
    for (const s of ['R', 'L']) {
      q1.setFromUnitVectors(r['du' + s], va.set(...p[s + 'U']).normalize()); q2.setFromUnitVectors(r['df' + s], va.set(...p[s + 'F']).normalize()); b['u' + s].quaternion.copy(q1); b['f' + s].quaternion.copy(q1).invert().multiply(q2);
      q3.copy(qc).multiply(q2).invert(); b['h' + s].quaternion.setFromEuler(eu.set(...p[s + 'H'], 'YXZ')).premultiply(q3);
      const w = s === 'R' ? 1 : -1; const fo = p.fold || 0; rot(b['w' + s], 0.15 * p.wings - 0.25 * fo, w * (-0.25 * p.wings - 1.05 * fo), w * (p.wings * 0.55 + p.flap + 0.15 * fo)); rot(b['v' + s], 0, w * (-0.2 * p.wings - 0.35 * fo), w * (p.wings * 0.3 + p.flap * 1.2));
    }
    rot(b.tR, p.legs[0], 0, 0.07); rot(b.tL, p.legs[1], 0, -0.07); rot(b.sR, min(0, p.legs[2]), 0, 0); rot(b.sL, min(0, p.legs[3]), 0, 0); rot(b.oR, -p.legs[0] * 0.5 - p.legs[2] * 0.5, 0, 0); rot(b.oL, -p.legs[1] * 0.5 - p.legs[3] * 0.5, 0, 0);
  }
  const run = (p, t, k) => { const s = sin(t), c = cos(t); return Object.assign({}, p, { legs: [mix(p.legs[0], s * 0.85 + 0.1, k), mix(p.legs[1], -s * 0.85 + 0.1, k), mix(p.legs[2], -0.25 - 1.15 * max(0, c), k), mix(p.legs[3], -0.25 - 1.15 * max(0, -c), k)], y: p.y + k * (abs(c) * 0.055 - 0.03), hips: [p.hips[0], p.hips[1] + s * 0.12 * k, p.hips[2]], chest: [p.chest[0] - 0.14 * k, p.chest[1] - s * 0.2 * k, p.chest[2]], head: [p.head[0] + 0.1 * k, p.head[1] + s * 0.06 * k, p.head[2]] }); };

  /* ---------- how each hero carries themselves: on the march, at every attack, and during the signature move ---------- */
  const STAFF = { RU: [0.5, -0.8, 0.05], RF: [0.2, -0.28, -0.9], RH: [-0.14, 0, 0] }, RAISE = { RU: [0.4, 0.9, -0.15], RF: [0.1, 1, -0.15], RH: [0.05, 0, 0], LU: [-0.75, 0.25, -0.45], LF: [-0.35, 0.6, -0.7], chest: [0.16, 0, 0], head: [0.22, 0, 0], wings: 1, fold: 0 }, THRUST = { RU: [0.3, -0.05, -1], RF: [0.05, 0.15, -1], RH: [-1.2, 0, 0], chest: [-0.12, 0.35, 0] }, HOVER = { legs: [0.22, 0.02, -0.5, -0.28] };
  const LOOK = {
    thor: { hold: { RU: [0.5, -0.85, 0.15], RF: [0.3, -0.55, -0.75], RH: [-0.9, 0, 0] }, act: { RU: [0.2, 0.15, -1], RF: [0, 0.1, -1], RH: [-1.3, 0, 0], chest: [-0.2, 0.5, 0] }, cast: RAISE },
    anubis: { hold: STAFF, act: RAISE, cast: RAISE },
    medusa: { slither: 1, hold: { RU: [0.7, -0.6, 0], RF: [0.4, -0.1, -0.9], RH: [-0.4, 0, 0], LU: [-0.7, -0.6, 0], LF: [-0.5, 0, -0.85] }, act: { chest: [-0.2, 0, 0], head: [-0.15, 0, 0], LU: [-0.9, 0.1, -0.3], LF: [-0.5, 0.6, -0.5], fold: 0.3 }, cast: Object.assign({}, RAISE, { LU: [-0.8, 0.5, -0.2], LF: [-0.5, 0.9, -0.3], head: [-0.05, 0, 0] }) },
    raven: { hold: { LU: [-0.5, -0.8, 0], LF: [-0.2, -0.2, -0.95], LH: [0, 0, 0] }, act: { RU: [0.5, 0.3, -0.8], RF: [0.3, 0.4, -0.9], chest: [0, 0.3, 0], fold: 0.5 }, cast: Object.assign({}, RAISE, { LU: [-0.3, 0.8, -0.5], LF: [0.1, 0.9, -0.5], RU: [0.3, 0.8, -0.5], RF: [-0.1, 0.9, -0.5] }) },
    freya: { hold: { RU: [0.5, -0.8, 0.1], RF: [0.3, -0.2, -0.9], RH: [-0.7, 0, 0] }, act: RAISE, cast: Object.assign({}, RAISE, { RU: [0.3, 0.7, -0.6], RF: [0.05, 0.75, -0.7], RH: [-0.6, 0, 0] }) },
    sekhmet: { hold: { RU: [0.7, -0.7, 0.1], RF: [0.5, -0.1, -0.85], RH: [-0.5, 0, 0], LU: [-0.7, -0.7, 0.1], LF: [-0.5, -0.1, -0.85], LH: [-0.5, 0, 0], chest: [-0.12, 0, 0], head: [0.1, 0, 0] }, act: {}, cast: { RU: [0.85, -0.2, 0.5], RF: [0.6, -0.3, 0.7], RH: [0.9, 0, -0.5], LU: [-0.85, -0.2, 0.5], LF: [-0.6, -0.3, 0.7], LH: [0.9, 0, 0.5], chest: [-0.35, 0, 0], head: [0.4, 0, 0] } },
    gluskabe: { size: 1.95, hold: { LU: [-0.55, -0.75, -0.1], LF: [-0.3, -0.35, -0.9], LH: [-0.25, 0, 0] }, act: { LU: [-0.15, 0.1, -1], LF: [-0.02, 0.1, -1], LH: [0, 0, 0], RU: [0.75, 0.1, -0.15], RF: [-0.5, 0.05, -0.75], chest: [0, -0.5, 0], head: [0, 0.3, 0] }, cast: Object.assign({}, RAISE, { LU: [-0.6, 0.7, -0.2], LF: [-0.4, 0.9, -0.2] }) },
    athena: { hold: Object.assign({}, STAFF, { LU: [-0.55, -0.7, -0.25], LF: [-0.15, -0.15, -1], LH: [0, 0, 0] }), act: { LU: [-0.3, -0.05, -1], LF: [0.1, 0.25, -1], LH: [0, 0, 0] }, cast: Object.assign({}, RAISE, { LU: [-0.3, 0, -1], LF: [0.1, 0.2, -1], LH: [0, 0, 0] }) },
    odin: { hold: STAFF, act: { LU: [-0.4, 0.3, -0.9], LF: [-0.1, 0.3, -1] }, cast: RAISE },
    skywoman: { hover: 0.3, hold: { RU: [0.45, -0.6, -0.5], RF: [0.1, 0.1, -1], RH: [0, 0, 0], LU: [-0.7, -0.6, 0], LF: [-0.6, -0.2, -0.7] }, act: { RU: [0.4, 0.2, -0.8], RF: [0.1, 0.7, -0.7], RH: [0, 0, 0] }, cast: Object.assign({}, RAISE, { LU: [-0.9, 0.4, -0.2], LF: [-0.7, 0.8, -0.2], RU: [0.9, 0.4, -0.2], RF: [0.7, 0.8, -0.2] }) },
    poseidon: { size: 1.85, hold: STAFF, act: THRUST, cast: RAISE },
    ra: { size: 1.8, hover: 0.32, hold: STAFF, act: { LU: [-0.6, 0.1, -0.8], LF: [-0.2, 0.2, -1], fold: 0.72 }, cast: Object.assign({}, RAISE, { LU: [-0.7, 0.7, -0.2], LF: [-0.3, 1, -0.2] }) }
  };
  const EXTRA = { anubis: 'jackal', freya: 'valkyrie', gluskabe: 'eagle', raven: 'crow', odin: 'crow' }, HUE = {}; for (const h of Heroes.LIST) HUE[h.id] = new T.Color(h.hue);
  const want = id => { load(id); if (EXTRA[id]) load(EXTRA[id]); }, sizeOf = id => LOOK[id].size || 1.75;
  function walk(r, id, t, dt, o) {                                           // o: act, cast, won, still: how far into each pose
    const L = LOOK[id]; let p = Object.assign({}, REST, { fold: 1, wings: 0.15, flap: 0 }, L.hover ? HOVER : 0, L.hold); if (o.act > 0) p = blend(p, Object.assign({}, p, L.act), ease(o.act)); if (o.cast > 0) p = blend(p, Object.assign({}, p, L.cast), ease(o.cast)); if (o.won) p = Object.assign(p, RAISE); if (o.lost) p = Object.assign(p, { y: -0.36, legs: [1.15, -0.2, -1.6, -1.5], chest: [-0.4, 0, 0], head: [-0.4, 0, 0], LU: [-0.3, -0.9, -0.3], LF: [0.1, -0.9, -0.5] });
    if (o.proud) Object.assign(p, { fold: 0, wings: 0.25 }); if (!r.cur) r.cur = p; r.cur = blend(r.cur, p, 1 - Math.exp(-dt * 13)); let q = r.cur;
    if (L.hover) q = Object.assign({}, q, { y: q.y + sin(t * 2.2) * 0.04 }); else if (!L.slither) q = run(q, t * 7.5, o.still ? 0 : 1); q = Object.assign({}, q, { flap: q.fold > 0.5 ? 0.02 * sin(t * 15) : 0.08 * sin(t * (o.cast > 0 ? 7 : 2.4)) + 0.05, chest: [q.chest[0] + sin(t * 2) * 0.012, q.chest[1], q.chest[2]] }); pose(r, q);
    if (L.slither) { rot(r.b.tail, 0, sin(t * 3.2) * 0.22, 0); r.b.hips.rotation.y += sin(t * 3.2 + 1) * 0.12; }
    return (L.hover || 0) + (o.won ? abs(sin(t * 8)) * 0.35 : 0);
  }

  /* ---------- made of light: spirits, domes, waves, rings and beams ---------- */
  const fx = X.fx, glowU = c => ({ uC: { value: new T.Vector3(...c) }, uA: { value: 0 }, uTime: U.uTime, uK: { value: 0 } }), NOISE = 'float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); } float fb(vec2 p){ return n2(p)*.55+n2(p*2.1+3.7)*.3+n2(p*4.3+9.1)*.15; }';
  const light = (geo, frag, c, o = {}) => { const m = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: Object.assign(glowU(c), o.u), vertexShader: o.vert || 'varying vec2 vU; varying vec3 vN,vV,vP; void main(){ vU=uv; vP=position; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }', fragmentShader: 'varying vec2 vU; varying vec3 vN,vV,vP; uniform vec3 uC; uniform float uA,uTime,uK;' + NOISE + 'void main(){' + frag + '}', transparent: true, depthWrite: false, side: T.DoubleSide, blending: o.solid ? T.NormalBlending : T.AdditiveBlending })); m.visible = false; m.frustumCulled = false; m.renderOrder = o.order || 5; scene.add(m); m.u = m.material.uniforms; return m; };
  const spirit = { value: new T.Vector3(0.1, 0.9, 0.75) }, ghost = real({ vertexColors: true, transparent: true, side: T.DoubleSide, shadowSide: T.FrontSide }, { verts: 1, key: 'ghost', uniforms: Object.assign({ uGhost: spirit }, look), vHead: VH, vBody: VB, frag: f => FR(f).replace('uniform vec3 uRim;', 'uniform vec3 uRim,uGhost;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float gr=pow(1.-abs(dot(normalize(vViewPosition),normal)),1.8); totalEmissiveRadiance+=uGhost*(.16+1.5*gr); diffuseColor.a=.62+.38*gr; }') });
  const plane = new T.PlaneGeometry(1, 1);
  // a ring of light on the road. Each tradition has its own: a Norse braid, Egyptian sun rays, a Greek key; the others get plain ripples of light, with no symbols
  const STYLE = { Norse: 1, Egyptian: 2, Greek: 3 }, styleOf = id => STYLE[Heroes.byId(id).from] || 0;
  const circle = () => { const m = light(plane, `vec2 p=vU*2.-1.; float r=length(p); if(r>1.) discard; float a=atan(p.y,p.x),q=a+uTime*.35,l=smoothstep(.016,.0,abs(r-.96))+.1*(1.-r)*r*2.;
    if(uK<.5){ float w=fract(r*3.-uTime*.55); l+=smoothstep(.1,.0,abs(w-.5))*(1.-r)*1.3+smoothstep(.5,1.,sin(q*18.)*.5+.5)*smoothstep(.07,.0,abs(r-.87))*.9; }
    else if(uK<1.5){ float s1=.855+.05*sin(q*14.),s2=.855-.05*sin(q*14.),over=step(0.,cos(q*14.)); float l1=smoothstep(.02,.008,abs(r-s1)),l2=smoothstep(.02,.008,abs(r-s2)); l+=max(l1*mix(smoothstep(.02,.04,abs(r-s2)),1.,over),l2*mix(1.,smoothstep(.02,.04,abs(r-s1)),over)); l+=smoothstep(.014,.0,abs(r-.75))+smoothstep(.014,.0,abs(r-.3))*.7; }
    else if(uK<2.5){ float k=6.2832/20.,e=abs(mod(q,k)-k*.5)/k*2.,h=(r-.5)/.36; l+=smoothstep(.1,.02,abs(e-(1.-h)))*step(0.,h)*step(h,1.)+.28*step(e,1.-h)*step(0.,h)*step(h,1.)+smoothstep(.014,.0,abs(r-.48))+smoothstep(.01,.0,abs(r-.9))*.8; }
    else { float v=(r-.76)/.15,u=q*22./6.2832; if(v>0.&&v<1.){ float row=floor((1.-v)*5.),c=floor(fract(u)*6.),b=row<.5?62.:row<1.5?34.:row<2.5?46.:row<3.5?32.:63.; l+=mod(floor(b/exp2(5.-c)+.001),2.); } l+=smoothstep(.01,.0,abs(r-.7))+smoothstep(.014,.0,abs(r-.3))*.6; }
    gl_FragColor=vec4(uC*l*uA,1.);`, [1, 1, 1], { order: 1 }); m.rotation.x = -PI / 2; return m; };
  const aura = circle(), sigil = circle(), ringGeo = new T.CylinderGeometry(1, 1.02, 1, 72, 1, true), sweeps = [0, 1, 2].map(() => light(ringGeo, 'float n=fb(vec2(vU.x*46.,vU.y*2.-uTime*3.)); gl_FragColor=vec4(uC*uA*pow(1.-vU.y,1.3)*(.45+1.1*n),1.);', [1, 1, 1])); let si = 0; for (const s of sweeps) s.t = 9;
  function sweep(x, d, c, o = {}) { const s = sweeps[si++ % 3]; s.t = 0; s.x = x; s.d = d; s.h = o.h || 2.6; s.v = o.v || 34; s.life = o.life || 1.1; s.u.uC.value.set(...c); }
  const beamGeo = new T.CylinderGeometry(1, 1, 1, 24, 1, true); beamGeo.translate(0, 0.5, 0); const beams = [0, 1, 2, 3].map(() => light(beamGeo, 'float e=abs(dot(vN,vV)); float n=fb(vec2(vU.x*9.,vU.y*7.-uTime*uK)); gl_FragColor=vec4(uC*uA*(pow(e,1.6)*1.3+pow(e,7.)*2.)*(.6+.8*n),1.);', [1, 1, 1])); let bi = 0;
  const qa = new T.Vector3(), qb = new T.Vector3(0, 1, 0);
  function beam(a, b, w, c, k, speed = 3, w2) { const m = beams[bi++]; if (!m) return; m.visible = true; qa.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const l = qa.length() || 0.01; m.position.set(...a); m.quaternion.setFromUnitVectors(qb, qa.divideScalar(l)); m.scale.set(w, l, w); m.u.uC.value.set(...c); m.u.uA.value = k; m.u.uK.value = speed; }
  // a cone of fire or wind that starts at the hero and widens up the bridge
  const coneGeo = new T.CylinderGeometry(1, 0.07, 1, 40, 10, true); coneGeo.translate(0, 0.5, 0); coneGeo.rotateX(-PI / 2); const cones = [0, 1, 2].map(i => light(coneGeo, `float v=vU.y,e=pow(abs(dot(vN,vV)),.9); float n=fb(vec2(vU.x*${i < 2 ? '9.' : '22.'},v*${i < 2 ? '5.' : '2.4'}-uTime*${['5.5', '8.', '4.'][i]})+${i}.3); float a=smoothstep(uK,uK-.25,v)*smoothstep(0.,.05,v); ${i < 2 ? 'float f=smoothstep(.4,.68,n+.12*(1.-v)); gl_FragColor=vec4(mix(uC,uC*vec3(1.2,2.4,3.),f*f*(1.-v)*.8)*uA*f*a*(.3+e),1.);' : 'float f=smoothstep(.55,.72,n); gl_FragColor=vec4(uC*uA*f*a*e,1.);'}`, [1, 1, 1]));
  // the Great Turtle's shell: six-sided plates, laid out from the top
  const dome = light(new T.SphereGeometry(1, 56, 28, 0, PI * 2, 0, PI / 2), 'float fr=pow(1.-abs(dot(vN,vV)),2.); vec2 h=vP.xz/(1.+vP.y)*4.2,R=vec2(1.,1.732),a=mod(h,R)-R*.5,b=mod(h-R*.5,R)-R*.5,g=dot(a,a)<dot(b,b)?a:b; vec2 ag=abs(g); float e=.5-max(dot(ag,normalize(R)),ag.x); float l=smoothstep(.07,.015,e),l2=smoothstep(.03,.0,abs(e-.17))*.5,l3=smoothstep(.03,.0,abs(e-.3))*.3; gl_FragColor=vec4(uC*uA*(l*1.25+l2+l3+fr*1.1+.07+.1*fb(h*2.+uTime*.4)),1.);', [0.25, 1, 0.4]);
  // Poseidon's wave: one curled sheet of water
  const wave = light(new T.PlaneGeometry(1, 1, 64, 40), 'float foam=smoothstep(.5,.78,fb(vec2(vU.x*26.,vH*5.-uTime*2.6))+.5*smoothstep(.55,1.,vH)-.18); float fc=smoothstep(.48,.66,vU.y); vec3 c=mix(vec3(.004,.07,.1),vec3(.02,.42,.46),vH)+vec3(.05,.55,.5)*pow(vH,3.)*fc; c+=vec3(.5,.8,.85)*pow(max(0.,1.-abs(dot(vN,vV))),3.)*.35; c=mix(c,vec3(1.25,1.4,1.42),foam); gl_FragColor=vec4(c,uA*(.9+.1*foam));', [1, 1, 1], { solid: 1, vert: 'varying vec2 vU; varying vec3 vN,vV,vP; varying float vH; uniform float uTime,uK; vec3 wv(vec2 u){ float x=(u.x-.5)*26., H=uK*(1.+.1*sin(x*.9+uTime*3.)+.07*sin(x*2.3-uTime*4.)), v=u.y; vec3 p; if(v<.5){ float s=v*2.; p=vec3(x,H*pow(s,1.7),mix(6.5,.2,s)); } else if(v<.72){ float s=(v-.5)/.22,a=s*3.5; p=vec3(x,H-.5*H*.33*(1.-cos(a)),.2-H*.36*sin(a*.62)-.5*s); } else { float s=(v-.72)/.28; p=vec3(x,H*.68*(1.-s),.2-H*.36*sin(2.17)-.5+.9*sin(s*2.2)+.3*s); } p.z+=.5*sin(x*.5+uTime*2.); return p; } void main(){ vU=uv; vec3 a=wv(uv),b=wv(uv+vec2(.01,0.)),c=wv(uv+vec2(0.,.01)); vP=a; vH=clamp(a.y/max(.1,uK),0.,1.); vec4 mv=modelViewMatrix*vec4(a,1.); vN=normalize(normalMatrix*cross(b-a,c-a)); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }', order: 2 }); wave.material.fragmentShader = 'varying float vH;' + wave.material.fragmentShader; wave.material.depthWrite = true;
  // Ra's sun
  const sunBall = light(new T.SphereGeometry(1, 48, 32), 'float f=abs(dot(vN,vV)); float n=fb(vP.xy*3.2+vec2(0.,uTime*.8))*.6+fb(vP.zx*5.-uTime*.6)*.5; vec3 c=mix(vec3(3.2,.7,.06),vec3(6.5,4.2,1.3),smoothstep(.35,.75,n)); c+=vec3(3.,1.1,.15)*pow(1.-f,2.5); gl_FragColor=vec4(c*uA,1.);', [1, 1, 1], { solid: 1 }); sunBall.material.depthWrite = true;
  const spouts = [0, 1, 2].map(() => { const m = light(new T.CylinderGeometry(0.75, 1, 1, 28, 8, true), 'float n=fb(vec2(vU.x*12.,vU.y*3.-uTime*6.)); float a=smoothstep(.25,.7,n+.25*(1.-vU.y))*smoothstep(1.,.7,vU.y); gl_FragColor=vec4(mix(vec3(.03,.4,.5),vec3(1.3,1.5,1.5),smoothstep(.45,.75,n)),a*uA);', [1, 1, 1], { solid: 1 }); m.t = 9; return m; }); let gi = 0;

  /* ---------- loose things: thrown weapons, birds, warriors, riders, shields ---------- */
  const books = new Map(), v0 = V3(0, 0, 0), v1 = V3(0, 0, 0);
  // a few frozen frames of a creature, so a whole pack of them can be drawn at once
  function book(id, poses, n, m) {
    if (books.has(id)) return books.get(id); const r = get(id); if (!r) return null; const list = poses.map(p => {
      r.root.position.set(0, 0, 0); r.root.rotation.set(0, 0, 0); r.root.scale.setScalar(1); pose(r, Object.assign({}, REST, { fold: 0 }, p)); r.root.updateMatrixWorld(true); const src = r.meshes[0], g = src.geometry.clone(), P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) { v0.fromBufferAttribute(src.geometry.attributes.position, i); v1.fromBufferAttribute(src.geometry.attributes.normal, i).multiplyScalar(0.01).add(v0); src.applyBoneTransform(i, v0); src.applyBoneTransform(i, v1); P.setXYZ(i, v0.x, v0.y, v0.z); v1.sub(v0).normalize(); N.setXYZ(i, v1.x, v1.y, v1.z); }
      g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); const q = new T.InstancedMesh(g, m, n); q.frustumCulled = false; q.castShadow = true; q.count = 0; q.visible = false; scene.add(q); return q; });
    r.root.visible = false; const b = { list, add(k, x, y, z, s, rx, ry, rz) { const q = list[((k % list.length) + list.length) % list.length]; if (q.count >= n) return; eu.set(rx || 0, ry || 0, rz || 0, 'YXZ'); q1.setFromEuler(eu); mm.compose(va.set(x, y, z), q1, v0.setScalar(s)); q.setMatrixAt(q.count++, mm); q.visible = true; q.instanceMatrix.needsUpdate = true; }, begin() { for (const q of list) { q.count = 0; q.visible = false; } } }; books.set(id, b); return b;
  }
  const mm = new T.Matrix4(), step = t => Object.assign(run(Object.assign({}, REST, { RU: [0.5, 0.2, -0.3], RF: [0.2, 0.9, -0.5], RH: [-0.5, 0, 0], LU: [-0.4, -0.5, -0.5], LF: [-0.1, -0.1, -1], chest: [-0.25, 0, 0] }), t, 1));
  const pack = () => book('jackal', [0, 1, 2, 3, 4, 5].map(i => step(i / 6 * 2 * PI)), 14, ghost), birds = id => book(id || 'crow', [0.75, 0.3, -0.25, -0.6, -0.25, 0.3].map(f => ({ flap: f, wings: 0 })), 10, mat);
  const loose = new Map();                                                   // the weapon on its own, centred on the grip
  function weapon(id, dy = 0) { if (loose.has(id)) return loose.get(id); const r = get(id); if (!r || !r.item) return null; const g = r.item.geometry.clone(); g.translate(-0.72, -1.075 - dy, 0.005); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); const m = new T.Mesh(g, mat); m.frustumCulled = false; m.castShadow = true; m.visible = false; scene.add(m); const e = { geo: g, mesh: m }; loose.set(id, e); return e; }
  let shields = null; function phalanx() { const r = get('athena'); if (shields || !r || !r.item) return shields; const g = r.item.geometry.clone(); g.translate(0.72, -1.115, 0.095); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); shields = new T.InstancedMesh(g, mat, 11); shields.frustumCulled = false; shields.castShadow = true; shields.visible = false; scene.add(shields); return shields; }
  const riders = []; function rider(i) { if (!riders[i]) { const e = store.get('valkyrie'); if (!e || !e.kit) return null; riders[i] = rig(e.kit); } return riders[i]; }
  let eagle = null; const flights = [], darts = [], blooms = [], petals = [], DAY = [1, 0.8, 0.4];

  /* ---------- events from the rules ---------- */
  const S = { id: '', t: 99, dur: 0, x: 0 }, rgb = (c, k = 1) => [c.r * k, c.g * k, c.b * k]; let holdT = 9, spear = null;
  function effect(e, g) {
    const B = fx.burst, c = HUE[e.id] || COL.white, lite = rgb(c, 1);
    if (e.e === 'cast') { S.id = e.id; S.t = 0; S.dur = e.dur; S.x = e.x; fx.shake(0.45); fx.glare(e.x, 1, 5, ...lite); sweep(e.x, 0, rgb(c, 2.2), { h: 1.6, v: 20, life: 0.6 }); for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * PI; fx.chip({ x: e.x + cos(a) * 2.6, y: 0.1, d: sin(a) * 2.6, vx: -cos(a), vd: -sin(a), vy: 3 + random() * 5, s: 0.08, life: 0.7 + random() * 0.5, col: c, hot: 6, g: -2 }); } return; }
    const x = e.x, d = e.d;
    switch (e.k) {
      case 'shock': B(x, 1.1, d, 16, COL.bolt, 7, 0.1, 7); fx.glare(x, d, 3.2, 0.5, 0.8, 1); fx.shake(0.16); for (const a of e.arcs) zig([a[0], 1.1, -a[1]], [a[2], 1.1, -a[3]], 0.09, 0.22); break;
      case 'gaze': darts.push({ kind: 'gaze', x, d, t: 0, life: 0.42 }); fx.puff(x, 1, d, 3.2, c, 0.5, 0.8, 0.8); break;
      case 'swoop': flights.push({ x, d, t: 0, s: random() < 0.5 ? -1 : 1 }); B(x, 1.3, d, 6, COL.gold, 5, 0.1, 4); break;
      case 'rise': case 'soul': case 'bloom': { fx.puff(x, 1.2, d, 1.6, c, 0.6, 1.8, 1); B(x, 0.8, d, 9, c, 3, 0.07, 5); fx.floater('+1', e.k === 'bloom' ? x : g.x, 2.6, e.k === 'bloom' ? d : 0, hex(c), 1.2); if (e.k === 'soul') darts.push({ kind: 'soul', x, d, t: 0, life: 0.5 }); if (e.k === 'bloom') for (let i = 0; i < 3; i++) plant(x + (random() - 0.5) * 2.4, (random() - 0.5) * 2); break; }
      case 'aegis': B(x, 1.4, d + 0.6, 7, COL.gold, 4, 0.07, 5); sweep(x, 0, [1.4, 1, 0.35], { h: 1.3, v: 8, life: 0.45 }); break;
      case 'mark': B(x, 2.2, d, 7, c, 3, 0.07, 5); break;
      case 'geyser': { const m = spouts[gi++ % 3]; m.t = 0; m.x = x; m.d = d; B(x, 0.5, d, 20, COL.foam, 7, 0.13, 1.3); B(x, 0.5, d, 8, COL.bolt, 6, 0.08, 4); fx.puff(x, 1, d, 3, COL.foam, 0.8, 2.4, 0.9); break; }
      case 'bolt': fx.effect({ e: 'strike', x, d }); if (e.big) fx.boom(x, d, 3, 1.2); break;
      case 'slash': B(x, 1.3, d, 7, c, 6, 0.09, 6); { const a = random() * 3; fx.line([[x - cos(a), 1.3 - sin(a) * 0.8, -d + 0.5], [x, 1.4, -d + 0.7], [x + cos(a), 1.3 + sin(a) * 0.8, -d + 0.5]], 0.16, 0.07, c, 9); } break;
      case 'return': fx.floater('+' + e.n, x, 4, 1, hex(c), 2.5); B(x, 1, d, 26, c, 7, 0.1, 5); break;
      case 'stone': fx.puff(x, 0.8 * e.size, d, 1.5 * e.size ** 0.6, COL.stone, 0.5, 0.6, 1); break;
      case 'shatter': fx.shake(0.9); fx.flash(0.35); break;
      case 'dawn': fx.flash(1); fx.shake(0.6); fx.glare(g.x, 2, 12, 1, 0.8, 0.4); sweep(g.x, 0, [5, 3.4, 1.2], { h: 5, v: 46, life: 1 }); for (let i = 0; i < 22; i++) { const a = (i / 22 - 0.5) * PI * 1.1; fx.line([[g.x, 4.2, -0.5], [g.x + sin(a) * 22, 4.2 + random() * 7, -cos(a) * 30]], 0.5 + random() * 0.3, 0.12, COL.gold, 7); } B(g.x, 4, 0.5, 40, COL.gold, 11, 0.14, 6); break;
      case 'gust': fx.shake(0.55); S.gust = 0; for (let i = 0; i < 16; i++) { const a = (random() * 2 - 1) * 4.6, y = 0.5 + random() * 2.6, z = 2 - random() * 20; fx.line([[a, y, z], [a * 1.1 + 0.4, y + 0.3, z - 5], [a * 1.3, y, z - 10]], 0.3 + random() * 0.25, 0.05, COL.sky, 4); } break;
      case 'clang': B(x, 1.3, d - 0.4, 9, COL.gold, 6, 0.08, 6); break;
      case 'volley': for (let i = 0; i < 9; i++) darts.push({ kind: 'spear', x: (i - 4) * 1.05, d: 2 + random(), t: -random() * 0.12, life: 0.55 }); break;
      case 'gungnir': fx.flash(1); fx.shake(1); fx.boom(x, d, 1, 1.5); sweep(x, d, [0.5, 1.7, 2.8], { h: 2.2, v: 36, life: 1 }); sweep(x, d, [1.4, 2, 2.6], { h: 3.4, v: 16, life: 0.6 }); B(x, 0.4, d, 50, COL.stone, 12, 0.3); B(x, 0.6, d, 40, COL.bolt, 13, 0.13, 7); fx.glare(x, d, 13, 0.5, 0.8, 1); for (let i = 0; i < 6; i++) fx.puff(x + cos(i) * 2, 0.7, d + sin(i) * 2, 4, COL.stone, 1.1, 1.3, 0.9); break;
      case 'tally': fx.floater('+' + e.n.toLocaleString('en-US'), g.x * 0.5, 4.6, 9, hex(c), e.kills > 5 ? 3 : 2.2); break;
    }
  }
  const hex = c => '#' + c.getHexString();
  function zig(a, b, w, life) { const p = [a]; for (let i = 1; i < 6; i++) { const k = i / 6; p.push([mix(a[0], b[0], k) + (random() - 0.5) * 0.6, mix(a[1], b[1], k) + (random() - 0.5) * 0.6, mix(a[2], b[2], k) + (random() - 0.5) * 0.6]); } p.push(b); fx.line(p, life, w, COL.sky, 11); }
  // how a raider goes down when a hero did it. True when nothing else needs drawing
  function fell(e) {
    const B = fx.burst, s = e.size; if (!e.how || e.kind === 'boss') return false;
    if (e.how === 'stone') { B(e.x, 1 * s, e.d, 13, COL.stone, 6, 0.26 * s ** 0.5); fx.puff(e.x, 0.8, e.d, 1.9 * s ** 0.6, COL.stone, 0.6, 1, 1); return true; }
    if (e.how === 'fling') { fx.toss(e.x, e.d, s, 'red', { vx: (e.dir || 1) * (11 + random() * 6), vy: 7 + random() * 5, vd: 3 + random() * 5 }); return true; }
    if (e.how === 'water') { fx.toss(e.x, e.d, s, 'red', { vx: (e.dir || (random() - 0.5) * 2) * (4 + random() * 7), vy: 6 + random() * 5, vd: 7 + random() * 6 }); B(e.x, 1, e.d, 7, COL.foam, 6, 0.13, 1.2); return true; }
    if (e.how === 'fire' || e.how === 'sun') { B(e.x, 1 * s, e.d, 8, COL.flash, 5, 0.1, 6); fx.ash(e.x, 1.6 * s, e.d, 7, s); fx.puff(e.x, 1, e.d, 2 * s ** 0.6, COL.flash, 0.4, 2, 1.2); return true; }
    if (e.how === 'soul') { B(e.x, 1, e.d, 8, HUE.anubis, 5, 0.09, 6); fx.puff(e.x, 1.2, e.d, 1.6, HUE.anubis, 0.7, 2.6, 0.6); return false; }
    if (e.how === 'shock') B(e.x, 1, e.d, 8, COL.bolt, 6, 0.09, 7); return false;
  }

  /* ---------- flowers that spring up around Sky Woman ---------- */
  const petal = X.swarm(new T.SphereGeometry(1, 6, 4), new T.MeshBasicMaterial({ color: 0xffffff }), 420), stalk = X.swarm(new T.ConeGeometry(1, 1, 5), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 160), TINT = [new T.Color(1.3, 0.35, 0.6), new T.Color(1.4, 1.2, 0.35), new T.Color(0.6, 0.75, 1.6), new T.Color(1.3, 1.3, 1.3)], LEAF = new T.Color(0.12, 0.5, 0.12);
  function plant(x, d) { if (abs(x) > 4.9) return; if (petals.length > 75) petals.shift(); petals.push({ x, d, t: -random() * 0.2, s: 0.7 + random() * 0.6, c: TINT[floor(random() * 4)], a: random() * 6 }); } const floor = Math.floor;

  /* ---------- every frame ---------- */
  const mood = { r: 1, g: 1, b: 1, sun: 1, up: 0, back: 0 }, MOOD = { thor: [0.5, 0.58, 0.82, 0.3], anubis: [0.58, 0.86, 0.8, 0.45], medusa: [0.72, 1.02, 0.66, 0.7], raven: [0.3, 0.27, 0.42, 0.12], freya: [1.08, 0.98, 1.0, 1.15], sekhmet: [1.08, 0.84, 0.7, 0.8], gluskabe: [0.84, 0.97, 1.08, 0.9], athena: [1.08, 1.02, 0.84, 1.1], odin: [0.5, 0.6, 0.9, 0.3], skywoman: [0.92, 1.06, 0.92, 1], poseidon: [0.78, 0.96, 1.06, 0.75], ra: [1.16, 1, 0.74, 1.25] };
  let shown = '', drawT = 0;
  function hideAll() { for (const r of rigs.values()) r.root.visible = false; for (const r of riders) if (r) r.root.visible = false; for (const e of loose.values()) e.mesh.visible = false; for (const b of books.values()) b.begin(); if (shields) shields.visible = false; for (const m of [aura, sigil, dome, wave, sunBall, ...beams, ...cones]) m.visible = false; bi = 0; }
  function glowFor(id, lv) { look.uPow.value = 0.85 + lv * 0.06; const c = HUE[id]; look.uRim.value.set(0.07 + c.r * 0.12, 0.09 + c.g * 0.12, 0.14 + c.b * 0.14); }
  // the hero alone, for the home screen and the hero hall
  function stand(id, lv, o, t, dt) {
    hideAll(); drawT = t; const r = get(id); if (!r) return; if (shown !== id) { shown = id; r.cur = null; } glowFor(id, lv); look.uTrail.value = o.walk ? 0.5 : 0.1; const s = sizeOf(id), y = walk(r, id, t, dt, { act: 0, cast: o.cast || 0, still: !o.walk, proud: o.proud }); r.root.visible = true; r.root.scale.setScalar(s); r.root.position.set(o.x || 0, y * s * 0.6, o.z || 0); r.root.rotation.set(0, o.yaw || 0, 0); if (r.item) r.item.visible = true;
    look.uLock.value = o.lock ? 1 : 0; if (o.lock) { aura.visible = false; } else halo(id, lv, o.x || 0, o.z || 0, t, o.proud ? 1.9 : 1.5); mood.r = mood.g = mood.b = mood.sun = 1; mood.up = 0; after({ x: 0, rad: 1 }, dt, t, 0);
  }
  function halo(id, lv, x, z, t, size) {                                     // brighter and wider as the hero levels up
    const k = clamp((lv - 1) / 9, 0, 1); aura.visible = true; aura.position.set(x, 0.045, z); aura.scale.setScalar(size * (1 + 0.5 * k) * 2); const c = HUE[id]; aura.u.uC.value.set(c.r, c.g, c.b); aura.u.uA.value = (0.35 + 1.5 * k) * (1 + 0.15 * sin(t * 3)); aura.u.uK.value = styleOf(id);
    const n = lv < 3 ? 0 : Math.round(lv * 0.9); for (let i = 0; i < n; i++) { const a = t * (1.1 + (i % 3) * 0.25) + i * 2.4, q = size * (0.7 + 0.3 * sin(i * 3.1)), y = ((t * 0.7 + i * 0.37) % 1) * 3.6; fx.bolt(x + cos(a) * q, 0.2 + y, z + sin(a) * q, 0.035, c, 5 * (1 - y / 3.6)); }
  }
  function frame(g, dt, t) {
    hideAll(); look.uLock.value = 0; const c = g.champ; S.t += dt; const back = g.over ? 0 : g.moving ? 5 : 0; let M0 = null;
    if (c) {
      const id = c.id, r = get(id), sc = sizeOf(id), on = g.sig && S.id === id, sigT = S.t, won = g.over && g.over.won, u = (g.t - c.act) / 0.5, act = u < 1 ? (u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7) : 0, hold = { athena: 7.6, ra: 3, sekhmet: 2.7, skywoman: 2, poseidon: 2.4, thor: 2.4, gluskabe: 2.6 }[id] || 1.4, cast = on || sigT < S.dur ? clamp(min(sigT * 5, (hold - sigT) * 3), 0, 1) * (S.id === id ? 1 : 0) : 0, hue = HUE[id];
      if (r) {
        if (shown !== id) { shown = id; r.cur = null; } glowFor(id, c.lv); if (cast) look.uPow.value *= 1 + 0.8 * cast; look.uTrail.value = g.over ? 0.1 : 0.75; const y = walk(r, id, t, dt, { act: id === 'ra' ? (c.beam ? 1 : 0) : act, cast, won, lost: g.over && !won, still: !!g.over }); r.root.visible = true; r.root.scale.setScalar(sc * (1 + 0.12 * cast)); r.root.position.set(c.x, y * sc * 0.6, 0); r.root.rotation.set(0, -(g.vx || 0) * 0.03, -(g.vx || 0) * 0.014); r.root.updateMatrixWorld(true);
        fx.file(c.x, 0, 1.9, y, g.over ? 0 : sin(t * 7.5), 1, 0); halo(id, c.lv, c.x, 0, t, 1.25);
        const flying = g.flying.some(o => o.kind === 'hammer'), lent = id === 'odin' && on && sigT > 0.35; if (r.item) r.item.visible = !(id === 'thor' && flying) && !lent;
      }
      // build what the signature move needs while nothing is happening yet, one piece a frame
      if (!on && !g.over) { if (id === 'anubis') pack(); else if (id === 'athena') phalanx(); else if (id === 'gluskabe') { if (!eagle) eagle = get('eagle'); } else if (id === 'freya') { if (riders.length < 5) rider(riders.length); } else if (id === 'thor') weapon('thor', 0.25); else if (id === 'odin') weapon('odin', 1.55); }
      // thrown hammer, arrows
      for (const o of g.flying) if (o.kind === 'hammer') { const w = weapon('thor', 0.25), k = clamp(o.t / o.dur, 0, 1), x = mix(c.x + 0.9, o.f.x, k), d = mix(0.8, o.f.d, k), y = mix(2.3, 1.2, k) + sin(k * PI) * 0.7; if (w) { w.mesh.visible = true; w.mesh.scale.setScalar(2); w.mesh.position.set(x, y, -d); w.mesh.rotation.set(-t * 24, 0, 0.3); } fx.glow(x, y, -d, 0.75, COL.bolt, 0.9); if (random() < 0.8) fx.chip({ x, y, d, vx: (random() - 0.5) * 2, vd: -2, vy: random() * 2, s: 0.07, life: 0.35, col: COL.bolt, hot: 6 }); }
        else { fx.seg(o.x, 1.5, -o.d + 3.2, o.x, 1.4, -o.d, 0.075, COL.sky, 7); fx.seg(o.x, 1.4, -o.d + 0.7, o.x, 1.4, -o.d - 0.3, 0.17, COL.white, 9); fx.seg(o.x, 1.5, -o.d + 7, o.x, 1.5, -o.d + 3, 0.03, COL.sky, 3); }
      // the sun's own beam
      if (c.beam && r) { const top = [c.x, 2.28 * sc + 0.55, -0.1], b = c.beam; beam(top, [b.x, 0.9 * b.s, -b.d], 0.16 + 0.03 * sin(t * 30), [3.2, 1.7, 0.45], 1, 6); if (random() < 0.6) fx.burst(b.x, 0.9 * b.s, b.d, 1, COL.flash, 4, 0.08, 7); fx.glow(b.x, 0.9 * b.s, -b.d, 0.5, COL.flash, 2.2); fx.glare(b.x, b.d, 1.6, 1, 0.65, 0.25); }
      // Odin's ravens keep watch over the marked raiders
      if (id === 'odin') { const bk = birds(); c.marks.forEach((f, i) => { if (f.dead || f.d < 0) return; const h = 1.9 * f.size + 0.7, a = t * 2 + i; for (let k = 0; k < 3; k++) { const p = a + k * 2.094, q = a + (k + 1) * 2.094, R = 0.42 * f.size ** 0.5; fx.seg(f.x + cos(p) * R, h, -f.d + sin(p) * R, f.x + cos(q) * R, h, -f.d + sin(q) * R, 0.035, hue, 6); } if (bk) bk.add(floor(t * 11 + i * 2), f.x + cos(-a) * 0.8, h + 0.8, -f.d + sin(-a) * 0.8, 0.75, -1.35, a + PI, 0); }); }
      if (id === 'raven') { const bk = birds(); if (bk) for (let i = 0; i < 2; i++) { const a = t * 1.7 + i * PI; bk.add(floor(t * 10 + i * 3), c.x + cos(a) * 1.9, 3.7 + sin(t * 2 + i) * 0.3, sin(a) * 1.5 + 0.4, 0.8, -1.3, -a, 0); } }
      if (id === 'sekhmet' && c.rage > 0.05) { look.uPow.value *= 1 + c.rage * 0.7; if (random() < c.rage * 0.9) fx.chip({ x: c.x + (random() - 0.5) * 2.4, y: 0.2, d: (random() - 0.5) * 2.4, vx: 0, vd: 0, vy: 2 + random() * 3, s: 0.07, life: 0.7, col: COL.flash, hot: 6, g: -1 }); }
      // the signature move
      if (S.id === id && sigT < S.dur + 0.4) {
        const q = MOOD[id], fade = ease(sigT * 3) * ease((S.dur + 0.3 - sigT) * 2.2); M0 = [q, fade]; sigil.visible = sigT < 2.2; sigil.position.set(c.x, 0.05, 0); sigil.scale.setScalar(9 * ease(sigT * 4)); sigil.u.uC.value.set(hue.r, hue.g, hue.b); sigil.u.uA.value = 2 * clamp((2.2 - sigT) * 1.5, 0, 1); sigil.u.uK.value = styleOf(id); act2(id, g, c, r, sc, sigT, dt, t);
      }
    }
    after(g, dt, t, back);
    const k = 1 - Math.exp(-dt * 10), f = M0 ? M0[1] : 0, q = M0 ? M0[0] : [1, 1, 1, 1], dawn = S.id === 'raven' && S.t > 1 && S.t < 3.6 ? ease((3.6 - S.t) / 2) : 0; for (const [n, i] of [['r', 0], ['g', 1], ['b', 2], ['sun', 3]]) { const w = S.id === 'raven' && S.t > 1 ? 1 + dawn * [0.3, 0.2, 0, 0.8][i] : mix(1, q[i], f); mood[n] += (w - mood[n]) * (S.id === 'raven' && S.t > 1 && S.t < 1.1 ? 1 : k); }
    mood.up += ((M0 && (c.id === 'gluskabe' || c.id === 'poseidon' || c.id === 'freya') ? 1.1 * f : 0) - mood.up) * k;
  }
  function act2(id, g, c, r, sc, s, dt, t) {
    const x = c.x, hue = HUE[id];
    if (id === 'thor') { if (r && s < 2.4) { const top = [x + 0.7, 5.6, -0.2]; if (random() < 0.5) zig([x + (random() - 0.5) * 7, 15, -4 - random() * 5], top, 0.13, 0.12); fx.glow(top[0], top[1], top[2], 0.9, COL.bolt, 1.6 + random()); } }
    else if (id === 'anubis') { const b = pack(); if (b && g.pack) for (const w of g.pack) if (w.hits > 0) { const up = ease(s / 0.55); b.add(floor(t * 13 + w.ph), w.x, -2.4 * (1 - up), -w.d, 1.35, 0, 0, 0); fx.file(w.x, -w.d, 1.3, 0, 0.3, 1, 0); if (s < 0.6 && random() < 0.5) fx.burst(w.x, 0.2, w.d, 2, hue, 3, 0.08, 5); else if (random() < 0.12) fx.puff(w.x, 0.7, w.d - 0.5, 1.5, hue, 0.5, 0.8, 0.3); } }
    else if (id === 'medusa') { const R = (s - 0.35) * 42; if (s > 0.35 && R < 52) { cones[0].visible = true; cones[0].position.set(x, 3.3, -0.4); cones[0].scale.set(7, 5, min(46, R)); cones[0].rotation.set(-0.06, 0, 0); cones[0].u.uC.value.set(0.25, 1.1, 0.08); cones[0].u.uA.value = 1.1 * clamp((1.6 - s) * 3, 0, 1); cones[0].u.uK.value = 1.2; fx.glare(x, min(R, 24), 5, 0.4, 1, 0.2); } for (const sd of [-1, 1]) if (s < 1.6) fx.glow(x + sd * 0.09, 3.24, -0.35, 0.16, hue, 4); }
    else if (id === 'raven') { const k = s < 1 ? ease(s) : max(0, 1 - (s - 1) * 1.2); fx.glow(x, 4.4, -0.7, 0.35 + 0.9 * k, COL.gold, 2 + 4 * k); if (s < 1 && random() < 0.9) { const a = random() * 6.28, R = 3 + random() * 3; fx.line([[x + cos(a) * R, 4.4 + sin(a) * R, -0.7], [x, 4.4, -0.7]], 0.2, 0.05, COL.gold, 6); } }
    else if (id === 'freya' && g.riders) g.riders.forEach((l, i) => { const v = rider(i); if (!v || l.d < -9 || l.d > 60) return; v.root.visible = true; v.root.scale.setScalar(1.7); v.root.position.set(l.x, 0.9 + abs(i - 2) * 0.25 + sin(t * 5 + i) * 0.2, -l.d); v.root.rotation.set(-0.95, 0, sin(t * 3 + i) * 0.1); pose(v, Object.assign({}, REST, { RU: [0.35, 0.75, -0.6], RF: [0.05, 0.95, -0.3], RH: [0, 0, 0], LU: [-0.4, -0.6, 0.6], LF: [-0.3, -0.8, 0.4], legs: [-0.12, -0.3, -0.35, -0.5], head: [0.7, 0, 0], flap: 0.35 * sin(t * 11 + i), wings: 0.2 })); if (random() < 0.9) fx.chip({ x: l.x + (random() - 0.5) * 1.6, y: 1.3 + random(), d: l.d - 1, vx: (random() - 0.5), vd: -3, vy: random(), s: 0.07, life: 0.6, col: random() < 0.5 ? COL.gold : hue, hot: 5, g: 1 }); fx.file(l.x, -l.d, 1.5, 1, 0, 1, 0); });
    else if (id === 'sekhmet' && g.sig && s > 0.5 && s < 2.75) { const a = g.sig.aim || 0, k = clamp((s - 0.5) * 2.2, 0, 1), f = clamp((2.75 - s) * 4, 0, 1); for (const i of [0, 1]) { const m = cones[i]; m.visible = true; m.position.set(x, 3.1, -0.5); m.scale.set(6.2 - i * 2.4, 4.2 - i * 1.6, 35); m.rotation.set(-0.075, -a * 0.5, 0); m.u.uC.value.set(...(i ? [1.5, 0.42, 0.05] : [1.2, 0.17, 0.02])); m.u.uA.value = 1.15 * f; m.u.uK.value = k * 1.25; } for (let i = 0; i < 2; i++) { const d = random() * 26 * k, q = x + a * d * 0.55 + (random() - 0.5) * (1.6 + d * 0.2); fx.chip({ x: q, y: 0.5 + random() * 1.6, d, vx: 0, vd: 9, vy: 1 + random() * 3, s: 0.1 + random() * 0.1, life: 0.6, col: COL.flash, hot: 6, g: -2 }); if (random() < 0.3) fx.puff(q, 1, d, 2.6, COL.flash, 0.5, 2, 0.8); } fx.glare(x + a * 6, 9, 7, 1, 0.45, 0.12); fx.shake(0.22); }
    else if (id === 'gluskabe') { if (!eagle) eagle = get('eagle'); if (eagle) { const e = eagle, come = ease(s / 0.7), go = ease((s - 2.35) / 0.9), gt = (s - 0.35) * 2 * PI / 0.65; e.root.visible = true; e.root.scale.setScalar(4.7); const z = mix(17, -10, come) - go * 46, y = mix(13, 7.6, come) + go * 9 + 0.55 * sin(gt); e.root.position.set(x * 0.4, y, z); e.root.rotation.set(-1.0 - 0.35 * (1 - come) - go * 0.2, 0, 0); pose(e, Object.assign({}, REST, { RU: [1, -1, 0], flap: 0.45 * cos(gt), wings: 0.1 })); }
      S.gust = (S.gust === undefined ? 9 : S.gust) + dt; if (S.gust < 0.6) { const m = cones[2]; m.visible = true; m.position.set(x, 1.6, 2); m.scale.set(8, 3.4, 44); m.rotation.set(0, 0, 0); m.u.uC.value.set(0.8, 1.3, 1.5); m.u.uA.value = 1.1 * (1 - S.gust / 0.6); m.u.uK.value = S.gust * 4; } }
    else if (id === 'athena' && g.wall) { const m = phalanx(), w = g.wall, up = ease(w.t * 2.5) * ease((8 - w.t) * 3), push = w.t > 1 ? max(0, 1 - ((w.t - 1) % 1.1) / 0.3) * 0.8 : 0; if (m) { m.visible = true; const R = w.d + push; for (let i = 0; i < 11; i++) { const a = (i - 5) * 0.34, px = x + sin(a) * R, pz = -cos(a) * R, y = 1.35 * up - 2 * (1 - up); eu.set(-0.12, -a, 0, 'YXZ'); mm.compose(va.set(px, y, pz), q1.setFromEuler(eu), v0.setScalar(2.7)); m.setMatrixAt(i, mm); fx.seg(px + cos(a) * 0.55, y + 0.3, pz + sin(a) * 0.55, px + cos(a) * 0.55 + sin(a) * 2.2, y + 0.7, pz + sin(a) * 0.55 - cos(a) * 2.2, 0.05, COL.gold, 2.4); fx.glow(px, y, pz, 0.5, hue, 0.35 + push); } m.instanceMatrix.needsUpdate = true; } }
    else if (id === 'odin' && g.sig) { const w = weapon('odin', 1.55), q = g.sig, k = clamp((s - 0.42) / 0.53, 0, 1); if (w) { w.mesh.visible = s > 0.42; const fall = k * k; w.mesh.scale.set(12, 5.6, 12); w.mesh.position.set(q.x + (1 - fall) * 5, 1.2 + (1 - fall) * 34, -q.d - (1 - fall) * 9); w.mesh.rotation.set(PI + 0.16, 0, 0.12); if (k >= 1) q.d -= dt * 5; } if (k >= 1 && s < 1.9) { const z = (1.9 - s) / 0.95; fx.glow(q.x, 1, -q.d, 3 + (1 - z) * 7, COL.bolt, 2.4 * z * z); fx.glow(q.x, 1, -q.d, 1.6, COL.white, 4 * z ** 3); if (random() < 0.6) zig([q.x, 0.6, -q.d], [q.x + (random() - 0.5) * 9, 0.2, -q.d + (random() - 0.5) * 9], 0.07, 0.14); } if (k > 0 && k < 1) { const f = k * k; beam([q.x + (1 - f) * 5, 3 + (1 - f) * 34, -q.d - (1 - f) * 9], [q.x + 5.5, 42, -q.d - 10], 0.9, [0.5, 1.6, 2.6], 1, 9); } if (s < 0.95) { beam([q.x, 0, -q.d], [q.x, 30, -q.d], 0.5 + 1.4 * k, [0.35, 1.2, 2], 0.7 * ease(s * 4), 5); } }
    else if (id === 'skywoman') { const k = ease((s - 0.35) * 2.4) * ease((6.3 - s) * 2), R = g.rad + 2.6; dome.visible = k > 0; dome.position.set(x, -0.1, 0); dome.scale.set(R * (0.3 + 0.7 * k), 5.1 * k + 0.1, R * 1.08 * (0.3 + 0.7 * k)); dome.u.uC.value.set(0.22, 0.95, 0.36); dome.u.uA.value = 0.75 * k; if (s < 5.5 && random() < dt * 34) { const a = random() * 6.28, q = R * (0.4 + random() * 0.8); plant(x + cos(a) * q, sin(a) * q + 3); } }
    else if (id === 'poseidon' && g.tide) { const d = g.tide.d, k = ease(s * 1.6) * ease((52 - d) / 12); wave.visible = true; wave.position.set(0, -0.4, -d); wave.u.uK.value = 6.2 * k + 0.05; wave.u.uA.value = clamp(k * 1.4, 0, 1) * (d < 3 ? 0.62 : 0.95); for (let i = 0; i < 3; i++) { const q = (random() * 2 - 1) * 5; fx.burst(q, 0.6 + random() * 4.4, d + 0.6, 1, COL.foam, 4, 0.16, 1.2); } if (random() < 0.5) fx.puff((random() * 2 - 1) * 5, 1 + random() * 3, d + 0.8, 3.4, COL.foam, 0.8, 1, 0.9); fx.shake(0.3); }
    else if (id === 'ra' && g.noon) { const n = g.noon, k = ease(s / 0.85) * ease((3.3 - s) * 2), y = mix(26, 11.5, k); sunBall.visible = true; sunBall.position.set(x * 0.5, y, -19); sunBall.scale.setScalar(2.9 * k + 0.1); sunBall.rotation.y = t * 0.3; sunBall.u.uA.value = 1; fx.glow(x * 0.5, y, -19, 3.6 * k, COL.flash, 0.5); fx.glow(x * 0.5, y, -19, 5 * k, COL.flash, 0.22); if (n.on) { beam([x * 0.5, y, -19], [x * 0.4, 0, -n.d], 1.6, [3, 1.5, 0.35], 1, 7); beam([x * 0.5, y, -19], [x * 0.4, 0, -n.d], 3.6, [1.1, 0.42, 0.06], 0.7, 4); for (let i = 0; i < 3; i++) { const q = (random() * 2 - 1) * 4.6; fx.burst(q, 0.3, n.d, 2, COL.flash, 7, 0.13, 7); fx.chip({ x: q, y: 0.1, d: n.d - random() * 6, vx: 0, vd: 0, vy: 2 + random() * 3, s: 0.1, life: 0.9, col: COL.flash, hot: 5, g: -1 }); } fx.puff((random() * 2 - 1) * 4, 0.6, n.d, 3.4, COL.flash, 0.6, 1.6, 1); fx.glare(x * 0.4, n.d, 9, 1, 0.6, 0.2); fx.shake(0.35); } }
  }
  function after(g, dt, t, back) {                                           // things that outlive the event that made them
    for (const s of sweeps) { s.t += dt; s.visible = s.t < s.life; if (!s.visible) continue; s.d -= back * dt; const R = 0.5 + s.t * s.v; s.position.set(s.x, s.h / 2, -s.d); s.scale.set(R, s.h, R); s.u.uA.value = (1 - s.t / s.life) ** 1.3; }
    for (const m of spouts) { m.t += dt; m.visible = m.t < 0.9; if (!m.visible) continue; m.d -= back * dt; const k = m.t / 0.9, h = 6.5 * Math.sqrt(sin(min(1, k * 1.15) * PI * 0.85)) + 0.1; m.position.set(m.x, h / 2, -m.d); m.scale.set(1.2 + k * 0.7, h, 1.2 + k * 0.7); m.u.uA.value = (1 - k) ** 0.6; }
    for (let i = flights.length - 1; i >= 0; i--) { const o = flights[i]; o.t += dt; if (o.t > 1) { flights.splice(i, 1); continue; } const b = birds(); if (!b) continue; const k = o.t, x = k < 0.5 ? mix(g.x, o.x, k * 2) : o.x + o.s * (k - 0.5) * 9, y = k < 0.5 ? mix(4.2, 1.5, ease(k * 2)) : 1.5 + (k - 0.5) * 9, d = k < 0.5 ? mix(0.5, o.d, k * 2) : o.d + (k - 0.5) * 7; b.add(floor(t * 14), x, y, -d, 1.15, -1.35 - (k < 0.5 ? 0.25 : -0.5), k < 0.5 ? -Math.atan2(o.x - g.x, max(1, o.d)) : -o.s * 0.9, 0); }
    for (let i = darts.length - 1; i >= 0; i--) { const o = darts[i]; o.t += dt; if (o.t > o.life) { darts.splice(i, 1); continue; } if (o.t < 0) continue; const k = o.t / o.life;
      if (o.kind === 'gaze') { o.d -= back * dt; beam([g.x, 3.2, -0.4], [o.x, 0.9, -o.d], 0.12, [0.5, 2.2, 0.2], (1 - k) * 1.3, 8); cones[1].visible = true; cones[1].position.set(g.x, 3.2, -0.4); const l = hypot(o.x - g.x, o.d); cones[1].scale.set(2.3, 2, l); cones[1].rotation.set(-Math.atan2(2.3, l), -Math.atan2(o.x - g.x, o.d), 0, 'YXZ'); cones[1].u.uC.value.set(0.25, 1.1, 0.1); cones[1].u.uA.value = 1 - k; cones[1].u.uK.value = 1.25; }
      else if (o.kind === 'soul') { const q = ease(k), x = mix(o.x, g.x, q), d = mix(o.d, 0, q), y = 1.2 + sin(q * PI) * 2; fx.glow(x, y, -d, 0.45, HUE.anubis, 2.4); fx.chip({ x, y, d, vx: 0, vd: 0, vy: 0.5, s: 0.09, life: 0.4, col: HUE.anubis, hot: 5, g: 0 }); }
      else { const d = o.d + k * 34; fx.seg(o.x, 1.7 + sin(k * PI) * 1.2, -d + 2.4, o.x, 1.7 + sin(k * PI) * 1.2, -d, 0.07, COL.gold, 6); } }
    petal.begin(); stalk.begin(); for (let i = petals.length - 1; i >= 0; i--) { const o = petals[i]; o.t += dt; o.d -= back * dt; if (o.d < -9) { petals.splice(i, 1); continue; } const k = ease(o.t * 3) * o.s; if (k <= 0) continue; stalk.add(o.x, 0.17 * k, -o.d, 0.05 * k, 0.36 * k, 0.05 * k, 0, 0, 0, LEAF); for (let j = 0; j < 5; j++) { const a = o.a + j * 1.257; petal.add(o.x + cos(a) * 0.11 * k, 0.4 * k, -o.d + sin(a) * 0.11 * k, 0.085 * k, 0.03 * k, 0.085 * k, 0, 0, 0, o.c, 0.9); } petal.add(o.x, 0.43 * k, -o.d, 0.05 * k, 0.05 * k, 0.05 * k, 0, 0, 0, COL.gold, 1.5); } petal.end(); stalk.end();
  }
  function clear() { hideAll(); flights.length = darts.length = petals.length = 0; S.t = 99; S.gust = 9; for (const s of sweeps) { s.t = 9; s.visible = false; } for (const s of spouts) { s.t = 9; s.visible = false; } for (const q of [petal, stalk]) { q.begin(); q.end(); } mood.r = mood.g = mood.b = mood.sun = 1; mood.up = 0; }
  // one tiny triangle of every kind of mesh above, so no shader has to compile in the middle of a fight
  { const g = new T.BufferGeometry(), F = (n, k, v) => g.setAttribute(n, new T.BufferAttribute(new Float32Array(9 * k).fill(v), k)); F('position', 3, 0); F('normal', 3, 0.5); F('color', 3, 1); F('aMat', 2, 0.5); F('aSway', 1, 0); F('skinIndex', 4, 0); F('skinWeight', 4, 0.25);
    const keep = m => { m.visible = false; m.castShadow = true; scene.add(m); return m; }, b = new T.Bone(), s = keep(new T.SkinnedMesh(g, mat)); s.add(b); s.bind(new T.Skeleton([b])); keep(new T.Mesh(g, mat)); keep(new T.InstancedMesh(g, mat, 1)); keep(new T.InstancedMesh(g, ghost, 1)); }
  const topOf = id => sizeOf(id) * (2.06 + (LOOK[id].hover || 0) * 0.6);
  return { topOf, load, want, get, pose, run, blend, REST, rigs, look, mat, frame, stand, effect, fell, clear, mood, S, LOOK, HUE };
};
