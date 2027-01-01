/* The renderer. Reads a Sim.Game each frame and draws it. The road and sea use the ray tracer in
   shaders.js; characters use three.js physical materials with a sky-lit environment and sun shadows. */
(function () {
  'use strict';
  const T = THREE, G = GLSL, MD = Models, C = MD.C, canvas = document.getElementById('view');
  const gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.autoClear = false; gl.info.autoReset = true;
  const hdr = !!(gl.extensions.get('EXT_color_buffer_float') || gl.extensions.get('EXT_color_buffer_half_float'));
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, 0.5, 260);
  const SUN = new T.Vector3(10, 11, 4.2).normalize();
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

  /* ---------- quality: 0 is everything on; the game steps down by itself if frames run slow ---------- */
  const TIERS = [
    { name: 'Ultra', dpr: 2, msaa: 4, steps: 7, parts: 5, mirror: 1, lamp: 1, bloom: 1, shadow: 1536 },
    { name: 'High', dpr: 1.5, msaa: 4, steps: 6, parts: 4, mirror: 1, lamp: 0, bloom: 1, shadow: 1024 },
    { name: 'Medium', dpr: 1.25, msaa: 2, steps: 5, parts: 4, mirror: 0, lamp: 0, bloom: 1, shadow: 1024 },
    { name: 'Fast', dpr: 0.9, msaa: 0, steps: 4, parts: 2, mirror: 0, lamp: 0, bloom: 0, shadow: 0 }
  ];
  let tier = 0, auto = true, slow = 0, seen = 0, warm = 0;

  /* ---------- textures: photo-scanned surfaces (Poly Haven, CC0) ---------- */
  const loader = new T.TextureLoader(), pending = [];
  function photo(url, color, fill) {
    const t = new T.Texture(); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
    const c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d'); x.fillStyle = fill; x.fillRect(0, 0, 2, 2); t.image = c; t.needsUpdate = true;
    pending.push(new Promise(done => loader.load(url, q => { t.dispose(); t.image = q.image; t.needsUpdate = true; done(); }, undefined, done))); return t;
  }
  const tx = { road: photo('tex-road.jpg', 1, '#6d6e72'), roadN: photo('tex-road-n.jpg', 0, 'rgb(128,128,196)'), steel: photo('tex-steel.jpg', 1, '#a5a5a5'), steelN: photo('tex-steel-n.jpg', 0, 'rgb(128,128,150)'), wood: photo('tex-wood.jpg', 1, '#a27a52'), woodN: photo('tex-wood-n.jpg', 0, 'rgb(128,128,168)'), stone: photo('tex-stone.jpg', 1, '#969692'), stoneN: photo('tex-stone-n.jpg', 0, 'rgb(128,128,138)'), sea: photo('tex-sea.jpg', 0, 'rgb(128,128,128)') };

  /* ---------- uniforms shared by every custom shader ---------- */
  const grid = new Float32Array(G.GX * G.SLOTS * G.GZ * 2 * 4), gridTex = new T.DataTexture(grid, G.GX * G.SLOTS, G.GZ * 2, T.RGBAFormat, T.FloatType);
  gridTex.minFilter = gridTex.magFilter = T.NearestFilter; gridTex.generateMipmaps = false; gridTex.needsUpdate = true;
  const v4 = n => Array.from({ length: n }, () => new T.Vector4()), U = {
    uSun: { value: SUN }, uSunCol: { value: new T.Vector3(3.3, 2.95, 2.4) }, uZen: { value: new T.Vector3(0.1, 0.3, 0.78) }, uHor: { value: new T.Vector3(0.62, 0.82, 1.02) }, uSeaCol: { value: new T.Vector3(0.02, 0.34, 0.42) },
    uScroll: { value: 0 }, uTime: { value: 0 }, uGrid: { value: gridTex }, uBossA: { value: v4(G.BOSS) }, uBossB: { value: v4(G.BOSS) }, uBossN: { value: 0 }, uBossCol: { value: new T.Vector3(0.5, 0.05, 0.05) },
    uGate: { value: v4(G.GATES) }, uGateCol: { value: v4(G.GATES) }, uGateN: { value: 0 }, uLamp: { value: new T.Vector4() }, uLampCol: { value: new T.Vector3(1, 0.6, 0.25) }, uMuzzle: { value: new T.Vector4() }, uWet: { value: 1 },
    uTex: { value: tx.road }, uNrm: { value: tx.roadN }, uWave: { value: tx.sea }, uDisk: { value: 26 }, uDetail: { value: tx.stoneN },
    uFog: { value: 0.0098 }, uFogC: { value: new T.Color() }, uPlace: { value: 0 }, uAmb: { value: 1 }, uNight: { value: 0 }, uHex: { value: new T.Vector4() }, uHole: { value: v4(4) }, uHoleN: { value: 0 }
  };
  const shader = (vs, fs, o) => new T.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: fs, uniforms: U }, o));

  /* ---------- three.js materials, extended: bridge shadows by ray, per-vertex surfaces, crowd shading ---------- */
  const patched = [];
  function real(opt, x = {}) {
    const m = new T.MeshStandardMaterial(Object.assign({ envMapIntensity: 0.62 }, opt));
    m.onBeforeCompile = s => {
      for (const k of ['uSun', 'uScroll', 'uDetail', 'uFog', 'uFogC', 'uPlace', 'uTime']) s.uniforms[k] = U[k]; Object.assign(s.uniforms, x.uniforms || {});
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vBB,vOb;${x.verts ? 'attribute vec2 aMat; varying vec2 vMat;' : ''}${x.vHead || ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${x.vBody || ''}\nvOb=position;${x.verts ? 'vMat=aMat;' : ''}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${x.vNormal || ''}`)
        .replace('#include <project_vertex>', `${x.proj || '#include <project_vertex>'}\nvec4 bbw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nbbw=instanceMatrix*bbw;\n#endif\nvBB=(modelMatrix*bbw).xyz;`);
      const lights = T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=bbVis;');
      let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBB,vOb; uniform vec3 uSun,uFogC; uniform float uScroll,uFog,uPlace,uTime; uniform sampler2D uDetail;${x.verts ? 'varying vec2 vMat;' : ''}\n${G.BRIDGE}`)
        .replace('#include <lights_fragment_begin>', `float bbVis=bridgeVis(vBB,uSun);\n${lights}`);
      if (x.verts) f = f.replace('#include <roughnessmap_fragment>', 'vec3 dt=texture2D(uDetail,vOb.xy*1.7+vOb.z).rgb; float roughnessFactor=clamp(vMat.x+(dt.b-.54)*.55,.08,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.y;');
      if (x.pack) f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(texture2D(normalMap,vNormalMapUv).b*roughness,.08,1.);').replace('#include <normal_fragment_maps>', 'vec3 mapN; mapN.xy=texture2D(normalMap,vNormalMapUv).xy*2.-1.; mapN.z=sqrt(max(.05,1.-dot(mapN.xy,mapN.xy))); mapN.xy*=normalScale; normal=normalize(tbn*mapN);');
      if (x.crowd) f = f.replace('#include <aomap_fragment>', 'float cao=mix(.38,1.,smoothstep(.0,1.35,vBB.y)); reflectedLight.indirectDiffuse*=cao; reflectedLight.indirectSpecular*=cao;');
      f = f.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n{ float fd=length(vViewPosition); gl_FragColor.rgb=mix(gl_FragColor.rgb,uFogC,clamp(1.-exp(-pow(fd*uFog,2.2)),0.,1.)); }');
      if (x.frag) f = x.frag(f); s.fragmentShader = f; if (x.vert) s.vertexShader = x.vert(s.vertexShader);
    };
    m.customProgramCacheKey = () => JSON.stringify([!!x.verts, !!x.pack, !!x.crowd, x.key || '']); patched.push(m); return m;
  }
  const skin = o => real(Object.assign({ vertexColors: true }, o), { verts: 1, crowd: 1 });

  /* ---------- lights ---------- */
  const sun = new T.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.2;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 17, bottom: -21, near: 1, far: 70 }); sun.position.copy(SUN).multiplyScalar(34).add(new T.Vector3(0, 0, -10)); sun.target.position.set(0, 0, -10); scene.add(sun, sun.target);
  const lamp = new T.PointLight(0xffa040, 0, 16, 1.6); lamp.position.y = 2; scene.add(lamp);
  const muzzle = new T.PointLight(0xffc26a, 0, 7, 1.8); scene.add(muzzle);

  /* ---------- sky, sea, road ---------- */
  const dome = new T.Mesh(new T.SphereGeometry(210, 40, 28), shader('varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', G.SKY_F, { side: T.BackSide, depthWrite: false })); dome.frustumCulled = false; dome.renderOrder = -5; scene.add(dome);
  const roadMat = shader(G.ROAD_V, G.ROAD_F, { defines: { STEPS: 7, PARTS: 5, REFLECT: 1, LAMP: 1 } });
  const LEN = 230, road = new T.Mesh(new T.PlaneGeometry(10.6, LEN), roadMat); road.rotation.x = -Math.PI / 2; road.position.z = -LEN / 2 + 22; scene.add(road);
  const sea = new T.Mesh(new T.PlaneGeometry(560, 420), shader(G.ROAD_V, G.SEA_F)); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -7, -170); scene.add(sea);
  function uvBox(w, h, d, s) { const g = new T.BoxGeometry(w, h, d), P = g.attributes.position, N = g.attributes.normal, uv = g.attributes.uv; for (let i = 0; i < P.count; i++) { const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)); uv.setXY(i, (ax > 0.5 ? P.getZ(i) : P.getX(i)) / s, (ay > 0.5 ? P.getZ(i) : P.getY(i)) / s); } return g; }
  const stoneMat = real({ map: tx.stone, normalMap: tx.stoneN, normalScale: new T.Vector2(1.4, 1.4), roughness: 1.35, color: 0xb9b6ae }, { pack: 1, key: 'kerb', frag: f => f.replace('#include <map_fragment>', '#include <map_fragment>\nfloat kz=fract((vBB.z-uScroll)/5.); float paint=step(.5,kz)*step(.55,vBB.y)*smoothstep(.2,.5,texture2D(uDetail,vMapUv*.7).b); vec3 pc=uPlace<.5?vec3(.02,.2,.62):uPlace<1.5?vec3(.55,.05,.06):uPlace<2.5?vec3(.75,.2,.01):vec3(.3,.05,.45); diffuseColor.rgb=mix(diffuseColor.rgb,pc,paint*.9); if(uPlace>.5&&uPlace<1.5) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.91,.97),step(.55,vBB.y)*smoothstep(.3,.55,texture2D(uDetail,vMapUv*.23).b)); diffuseColor.rgb*=1.-.6*smoothstep(.47,.5,abs(fract((vBB.z-uScroll)/2.5)-.5));') });
  const kerbs = [-1, 1].map(s => { const k = new T.Mesh(uvBox(0.75, 0.6, LEN, 3), stoneMat); k.position.set(s * 5.62, 0.28, road.position.z); k.receiveShadow = true; scene.add(k); return k; });
  const steelMat = real({ map: tx.steel, normalMap: tx.steelN, normalScale: new T.Vector2(1.6, 1.6), color: 0xe04f26, roughness: 0.78, metalness: 0.12 }, { pack: 1, key: 'steel' });
  for (const s of [-1, 1]) { const m = new T.Mesh(uvBox(0.35, 2.7, LEN, 4), steelMat); m.position.set(s * 6.1, -1.35, road.position.z); scene.add(m); }
  function flow(mesh) { return mesh; }

  const M = new T.Matrix4(), L = new T.Matrix4(), R = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), Z = new T.Vector3(), K = new T.Color(), ONE = new T.Vector3(1, 1, 1);
  const SPAN = 56, spans = [];
  const wireMat = real({ color: 0xcfc6b8, roughness: 0.5, metalness: 0.4 }, { key: 'wire' });
  { const wire = wireMat, H = new T.CylinderGeometry(0.035, 0.035, 1, 6);
    const legG = uvBox(0.95, 27, 1.3, 4), beamG = uvBox(13.4, 1, 1, 4), braceG = uvBox(0.4, 1, 0.4, 3), plinth = uvBox(2.2, 3.4, 2.8, 4);
    for (let i = 0; i < 4; i++) {
      const g = new T.Group(), hang = new T.InstancedMesh(H, wire, 26); let n = 0; hang.frustumCulled = false;
      for (const s of [-1, 1]) {
        const leg = new T.Mesh(legG, steelMat); leg.position.set(s * 6.7, 4.5, 0); g.add(leg); const pl = new T.Mesh(plinth, stoneMat); pl.position.set(s * 7, -6, 0); g.add(pl);
        for (const y of [0.4, 6, 11.4]) { const b = new T.Mesh(uvBox(1.12, 0.3, 1.5, 3), steelMat); b.position.set(s * 6.7, y, 0); g.add(b); }
        const pts = []; for (let q = 0; q <= 28; q++) { const u = q / 28; pts.push(new T.Vector3(s * 6.7, 2.4 + 14.6 * (2 * u - 1) ** 2, -u * SPAN)); }
        const cb = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 56, 0.17, 10); const uv = cb.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * 18, uv.getY(q)); g.add(new T.Mesh(cb, steelMat));
        for (let q = 1; q < 14; q++) { const u = q / 14, y = 2.4 + 14.6 * (2 * u - 1) ** 2; hang.setMatrixAt(n++, M.compose(P.set(s * 6.7, y / 2, -u * SPAN), Q.identity(), Z.set(1, y, 1))); }
      }
      g.add(hang);
      for (const y of [12.5, 17]) { const b = new T.Mesh(beamG, steelMat); b.position.y = y; g.add(b); }
      for (const s of [-1, 1]) { const b = new T.Mesh(braceG, steelMat); b.scale.y = 13.2; b.position.set(0, 14.75, 0); b.rotation.z = s * 1.24; g.add(b); }
      spans.push(g); scene.add(g);
    } }
  const railMat = real({ vertexColors: true }, { verts: 1, key: 'rail' }), rails = new T.InstancedMesh(MD.rail, railMat, 110); rails.frustumCulled = false; scene.add(rails);
  for (let i = 0; i < 110; i++) rails.setMatrixAt(i, M.makeTranslation(i % 2 ? 5.62 : -5.62, 0, 14 - (i >> 1) * 2));

  /* ---------- environment light, baked from the same sky ---------- */
  const pm = new T.PMREMGenerator(gl), envScene = new T.Scene(), envDome = new T.Mesh(dome.geometry, dome.material); envScene.add(envDome); let envRT = null;
  function bakeSky() { U.uDisk.value = 0; const old = envRT; envRT = pm.fromScene(envScene, 0, 1, 400); scene.environment = envRT.texture; if (old) old.dispose(); U.uDisk.value = 26; }
  /* ---------- places and weather ---------- */
  const PLACE = [
    { sun: [4.3, 3.75, 2.85], zen: [0.09, 0.27, 0.72], hor: [0.5, 0.74, 1.0], sea: [0.02, 0.34, 0.42], steel: 0xe04f26, wire: 0xcfc6b8, fall: 0 },
    { sun: [3.9, 3.7, 3.4], zen: [0.12, 0.33, 0.74], hor: [0.74, 0.86, 1.0], sea: [0.6, 0.75, 0.86], steel: 0x2b6f86, wire: 0xdfe8ee, fall: 2 },
    { sun: [4.2, 1.95, 0.95], zen: [0.09, 0.045, 0.06], hor: [0.62, 0.17, 0.06], sea: [0.3, 0.05, 0.02], steel: 0x3a3537, wire: 0x55484a, fall: 3, amb: 1.7 },
    { sun: [0.75, 0.85, 1.5], zen: [0.012, 0.018, 0.07], hor: [0.2, 0.075, 0.32], sea: [0.02, 0.02, 0.05], steel: 0x37437a, wire: 0x7f8cc8, fall: 0, amb: 2.3, night: 1 }
  ];
  let sceneKey = '', fallMode = 0, windy = false, baseSun = 1, ambBase = 1, envK = 1; const sunBase = new T.Vector3(), zenBase = new T.Vector3(), horBase = new T.Vector3();
  function setScene(o) {
    const key = [o.place | 0, o.twist || '', !!o.gold].join(); if (key === sceneKey) return; sceneKey = key;
    const p = PLACE[o.place | 0], q = { sun: p.sun.slice(), zen: p.zen.slice(), hor: p.hor.slice(), amb: p.amb || 1, night: p.night || 0, fog: 0.0076, fall: p.fall };
    if (o.gold && !p.night) { q.sun = [4.6, 2.3, 0.95]; q.zen = [0.2, 0.2, 0.46]; q.hor = [1.15, 0.6, 0.3]; }
    if (o.twist === 'storm') { q.sun = [0.8, 0.95, 1.4]; q.zen = [0.018, 0.026, 0.055]; q.hor = o.place === 2 ? [0.16, 0.06, 0.05] : [0.085, 0.115, 0.18]; q.amb = 2.6; q.night = 0; q.fog = 0.0105; q.fall = 1; }
    if (o.twist === 'fog') { const h = q.hor, m = (h[0] + h[1] + h[2]) / 3; q.hor = h.map(v => (v * 0.45 + m * 0.55) * 0.85); q.zen = q.hor.map((v, i) => v * 0.8 + q.zen[i] * 0.2); q.sun = q.sun.map(v => v * 0.42); q.fog = 0.036; q.amb *= 1.35; }
    if (o.twist === 'wind') q.fall = p.fall === 2 ? 5 : 4;
    windy = o.twist === 'wind'; fallMode = q.fall;
    U.uSunCol.value.set(...q.sun); sunBase.set(...q.sun); U.uZen.value.set(...q.zen); U.uHor.value.set(...q.hor); zenBase.set(...q.zen); horBase.set(...q.hor); ambBase = q.amb; envK = 1; U.uSeaCol.value.set(...p.sea); U.uFog.value = q.fog; U.uFogC.value.setRGB(...q.hor); U.uPlace.value = o.place | 0; U.uAmb.value = q.amb; U.uNight.value = q.night; U.uWet.value = o.place === 2 ? 0 : 1;
    if (o.gold && !(o.place | 0)) U.uSeaCol.value.set(0.12, 0.2, 0.26);
    steelMat.color.setHex(p.steel); wireMat.color.setHex(p.wire); for (const m of patched) m.envMapIntensity = 0.62 * q.amb;
    const s = U.uSunCol.value, mx = Math.max(s.x, s.y, s.z); sun.color.setRGB(s.x / mx, s.y / mx, s.z / mx); baseSun = sun.intensity = mx * Math.PI * 0.56 * (q.night || o.twist === 'storm' ? 1.5 : 1);
    scenery.forEach((g, i) => { g.visible = i === (o.place | 0) - 1; }); tubes.visible = (o.place | 0) === 3; fall.visible = fallMode > 0; fall.material.uniforms.uMode.value = fallMode; bakeSky();
  }
  /* mountains, lava spires and a night city, all repeating every 168 metres */
  const REP = 168, scenery = [], rs = Sim.rng(31); {
    const grow = (geos, mat, n, put) => { const g = new T.Group(); g.visible = false; for (const geo of geos) { const m = new T.InstancedMesh(geo, mat, n * 2); m.frustumCulled = false; for (let i = 0; i < n; i++) { const [x, z, sx, sy, sz, ry] = put(i); for (let k = 0; k < 2; k++) m.setMatrixAt(i * 2 + k, M.compose(P.set(x, -7.2, z - k * REP), Q.setFromAxisAngle(Z.set(0, 1, 0), ry), new T.Vector3(sx, sy, sz))); } g.add(m); } scene.add(g); scenery.push(g); };
    const rock = real({ vertexColors: true, flatShading: false }, { verts: 1, key: 'rock' }), side = i => i % 2 ? 1 : -1;
    grow([MD.peak(1, 0x46505c, 0xeef4fb, 0.42), MD.peak(4, 0x515a66, 0xf4f8fd, 0.5)], rock, 9, i => { const w = 20 + rs() * 26, far = i > 5; return [side(i) * (far ? 95 + rs() * 50 : 34 + w * 0.6 + rs() * 24), 20 - rs() * REP, w, far ? 55 + rs() * 35 : 16 + rs() * 26, w * (0.8 + rs() * 0.5), rs() * 6]; });
    grow([MD.peak(2, 0x241c1c, 0x3a2c2a, 0.8), MD.peak(7, 0x1c1718, 0x4a2a20, 0.9)], rock, 11, i => { const w = 4 + rs() * 11; return [side(i) * (17 + w + rs() * 46), 20 - rs() * REP, w, 12 + rs() * 34, w, rs() * 6]; });
    const tower = real({ color: 0x0d101c, roughness: 0.35, metalness: 0.3 }, { key: 'city', frag: f => f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float z=mod(vBB.z-uScroll,168.), u=abs(vOb.x)>.499?z:vBB.x; vec2 c=vec2(u/1.15,vBB.y/1.5), i=floor(c), q=fract(c); float h=fract(sin(dot(i,vec2(12.99,78.23)))*43758.5), w=step(.22,q.x)*step(q.x,.8)*step(.25,q.y)*step(q.y,.78)*step(.56,h)*step(abs(vOb.y-.5),.485);
        vec3 col=h>.9?vec3(.3,1.5,2.2):h>.83?vec3(2.2,.25,1.5):vec3(1.9,1.25,.6); totalEmissiveRadiance+=col*w*(.35+.65*fract(h*17.)); totalEmissiveRadiance+=(fract(h*0.+floor(vBB.x/19.)*.37)>.5?vec3(.1,1.4,2.2):vec3(2.2,.15,1.4))*step(.985,vOb.y)*1.2; }`) });
    const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0); grow([bg], tower, 30, i => { const far = i > 17; return [side(i) * (far ? 52 + rs() * 60 : 15 + rs() * 24), 24 - (i * 0.618 % 1) * REP, 7 + rs() * 8, (far ? 34 : 12) + rs() * (far ? 46 : 30), 7 + rs() * 9, 0]; });
  }
  const tubes = new T.Group(); for (const s of [-1, 1]) { const m = new T.Mesh(new T.BoxGeometry(0.07, 0.07, LEN), new T.MeshBasicMaterial({ color: new T.Color(...(s < 0 ? [0.2, 2.6, 4] : [4, 0.3, 2.6])) })); m.position.set(s * 5.22, 0.5, road.position.z); tubes.add(m); } tubes.visible = false; scene.add(tubes);
  /* rain, snow, embers and wind streaks: one cloud of points that wraps round the camera */
  const fall = (() => { const n = 900, a = new Float32Array(n * 3), r = Sim.rng(5); for (let i = 0; i < n * 3; i++) a[i] = r(); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
    const m = new T.ShaderMaterial({ uniforms: { uTime: U.uTime, uScroll: U.uScroll, uMode: { value: 0 }, uGust: { value: 0 }, uPx: { value: 1 } }, transparent: true, depthWrite: false,
      vertexShader: 'uniform float uTime,uScroll,uMode,uGust,uPx; varying float vA,vS; void main(){ vec3 b=vec3(26.,17.,44.),v=uMode<1.5?vec3(.6,-24.,0.):uMode<2.5?vec3(.7,-2.1,0.):uMode<3.5?vec3(.5,1.7,0.):uMode<4.5?vec3(0.,-.6,0.):vec3(0.,-3.,0.); vec3 p=position*b+v*uTime*(.75+.5*position.x); p.x+=uGust+(uMode>1.5&&uMode<3.5?sin(uTime*1.3+position.z*40.)*.7:0.); p.z+=uScroll*.96; p=mod(p,b); p+=vec3(cameraPosition.x-13.,-.5,cameraPosition.z-42.); vec4 mv=viewMatrix*vec4(p,1.); float d=-mv.z; vS=position.y; vA=smoothstep(1.5,5.,d)*smoothstep(44.,30.,d); gl_Position=projectionMatrix*mv; gl_PointSize=uPx*(uMode<1.5?340.:uMode<2.5?95.:uMode<3.5?70.:uMode<4.5?420.:110.)*(.6+.8*position.y)/d; }',
      fragmentShader: 'uniform float uMode; varying float vA,vS; void main(){ vec2 p=gl_PointCoord-.5; float a; vec3 c; if(uMode<1.5){ a=smoothstep(.022,.0,abs(p.x+p.y*.03))*smoothstep(.5,.2,abs(p.y))*.42; c=vec3(.75,.88,1.1); } else if(uMode<2.5||uMode>4.5){ a=smoothstep(.5,.12,length(p))*.9; c=vec3(1.15); } else if(uMode<3.5){ a=smoothstep(.5,.0,length(p)); c=vec3(5.,1.3,.2)*(.5+vS); } else { a=smoothstep(.014,.0,abs(p.y+p.x*p.x*.12))*smoothstep(.5,.1,abs(p.x))*.4; c=vec3(1.1); } gl_FragColor=vec4(c,a*vA); if(gl_FragColor.a<.01) discard; }' });
    const q = new T.Points(g, m); q.frustumCulled = false; q.renderOrder = 6; q.visible = false; scene.add(q); return q; })();
  function mood(gold) { setScene({ place: 0, gold }); }

  /* ---------- characters ---------- */
  function troupe(model, n0, mat, shadow = true) {
    const mk = (g, n) => { const i = new T.InstancedMesh(g, mat, n); i.frustumCulled = false; i.castShadow = shadow; i.receiveShadow = true; i.count = 0; i.instanceMatrix.setUsage(T.DynamicDrawUsage); i.setColorAt(0, C(0xffffff)); i.instanceColor.setUsage(T.DynamicDrawUsage); scene.add(i); return i; };
    const body = mk(model.body, n0), leg = mk(model.leg, n0 * 2), arm = mk(model.arm, n0 * 2); let n = 0;
    return {
      begin() { n = 0; },
      add(u) {                                        // x y z s yaw lean roll step stride arms pump spread glow
        if (n >= n0) return;
        E.set(u.lean || 0, u.yaw || 0, u.roll || 0, 'YXZ'); Q.setFromEuler(E); R.compose(P.set(u.x, u.y || 0, u.z), Q, Z.setScalar(u.s || 1));
        const st = u.stride || 0, bob = Math.abs(Math.sin(u.step || 0)) * 0.05 * st; K.setScalar(u.go === undefined ? 1 + (u.glow || 0) * 5 : u.go);
        E.set(0, Math.sin(u.step || 0) * 0.09 * st, 0); Q.setFromEuler(E); L.compose(P.set(0, bob, 0), Q, ONE); M.multiplyMatrices(R, L); body.setMatrixAt(n, M); body.setColorAt(n, K);
        for (let k = 0; k < 2; k++) {
          const sd = k ? 1 : -1, sw = Math.sin(u.step || 0) * sd * st;
          E.set(sw * 0.8, 0, 0); Q.setFromEuler(E); L.compose(P.set(0.13 * sd, 0.66 + bob, 0), Q, ONE); M.multiplyMatrices(R, L); leg.setMatrixAt(n * 2 + k, M); leg.setColorAt(n * 2 + k, K);
          E.set((u.arms || 0) - sw * (u.pump || 0), 0, sd * (u.spread || 0)); Q.setFromEuler(E); L.compose(P.set((u.wide || 0.29) * sd, 1.14 + bob, 0), Q, Z.set(sd, 1, 1)); M.multiplyMatrices(R, L); arm.setMatrixAt(n * 2 + k, M); arm.setColorAt(n * 2 + k, K);
        } n++;
      },
      end() { body.count = n; leg.count = arm.count = n * 2; for (const i of [body, leg, arm]) { i.visible = n > 0; if (n) { i.instanceMatrix.needsUpdate = true; i.instanceColor.needsUpdate = true; } } }
    };
  }
  const skinMat = skin({ side: T.DoubleSide, shadowSide: T.FrontSide }), stoneSkin = c => skin({ vertexColors: false, color: c, side: T.DoubleSide, shadowSide: T.FrontSide });
  const goldSkin = real({ color: 0xffa51a, side: T.DoubleSide, shadowSide: T.FrontSide }, { crowd: 1, key: 'gold', frag: f => f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=.24;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=.45;') });
  const blues = troupe(MD.trooper, 96, skinMat), reds = troupe(MD.raider, 130, skinMat), crabs = troupe(MD.crab, 30, skinMat), chiefs = troupe(MD.chief, 1, skinMat);
  const pale = troupe(MD.raider, 120, stoneSkin(0xb9b0a2), false), paleC = troupe(MD.crab, 30, stoneSkin(0xb9b0a2), false), paleB = troupe(MD.trooper, 30, stoneSkin(0xa9bccb), false), golds = troupe(MD.raider, 40, goldSkin);
  const heroes = { medic: troupe(MD.heroes.medic, 2, skinMat), sniper: troupe(MD.heroes.sniper, 2, skinMat), guardian: troupe(MD.heroes.guardian, 2, skinMat) };
  /* Victims of the Blast. Each instance carries how far gone it is in its colour slot.
     Flesh sags, runs and drips away; the bones under it glow, blacken and crumble to ash. */
  const DOOM = `varying float vGo; float dh(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float dn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
  const doomed = (key, move, look) => real({ vertexColors: true, side: T.DoubleSide, shadowSide: T.FrontSide }, { verts: 1, crowd: 1, key, vHead: 'uniform float uTime;' + DOOM,
    proj: `vec4 wq=instanceMatrix*vec4(transformed,1.); vec3 ctr=instanceMatrix[3].xyz; float big=length(instanceMatrix[1].xyz); { ${move} } vec4 mvPosition=viewMatrix*wq; gl_Position=projectionMatrix*mvPosition;`,
    vert: v => v.replace('#include <color_vertex>', 'vColor=color; vGo=instanceColor.x;'),
    frag: f => f.replace('#include <common>', '#include <common>\n' + DOOM).replace('#include <map_fragment>', look) });
  const meltMat = doomed('melt',
    'float go=vGo=instanceColor.x; float lag=dn(wq.xyz*vec3(5.,1.2,5.)); float k=smoothstep(0.,1.,clamp(go*1.7-lag*.62,0.,1.)); float h=wq.y; wq.y=mix(h,h*.1+.03*big,k)-.16*big*k*lag; wq.y=max(wq.y,.03); vec2 o=wq.xz-ctr.xz; wq.xz+=o*k*(.55+.5*lag)*(1.-.4*clamp(h/(1.6*big),0.,1.)); wq.x+=sin(h*9.+uTime*7.)*.035*go*(1.-k);',
    'float dq=dn(vOb*vec3(9.,4.5,9.)); float hole=smoothstep(.12,.95,vGo)*1.12; if(dq<hole-.12) discard; float wetk=smoothstep(0.,.35,vGo); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.13,.1)*(.5+dq),wetk*.7); vec3 doomGlow=vec3(.15,2.6,.5)*(1.-smoothstep(.0,.16,dq-hole+.12))*wetk*1.5+vec3(.05,.42,.1)*wetk;');
  const ashMat = doomed('ash',
    'float go=vGo=instanceColor.x; float c1=clamp((go-.45)/.55,0.,1.); float lag=dn(wq.xyz*4.); float k=clamp(c1*1.8-lag*.8,0.,1.); wq.xyz+=vec3(.9*k*k,.5*k*k-.35*c1*c1*wq.y*(1.-k),.35*k*k)*big*(.5+lag);',
    'float dq=dn(vOb*11.); float ch=smoothstep(.12,.5,vGo); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.028,.026,.03)*(.6+dq),ch); float gone=clamp((vGo-.45)/.55,0.,1.)*1.15; if(dq<gone-.08) discard; vec3 doomGlow=mix(vec3(.1,1.1,.25)*(1.-ch),vec3(1.1,.25,2.2)*(1.-smoothstep(0.,.13,dq-gone+.08))*step(.02,gone),step(.3,vGo));');
  for (const m of [meltMat, ashMat]) { const was = m.onBeforeCompile; m.onBeforeCompile = s => { was(s); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=doomGlow;'); }; }
  const melting = troupe(MD.raider, 70, meltMat), meltCrabs = troupe(MD.crab, 20, meltMat), bones = troupe(MD.skeleton, 70, ashMat);
  const troupes = [melting, meltCrabs, bones, ...Object.values(heroes), blues, reds, crabs, chiefs, pale, paleC, paleB, golds];

  function swarm(geo, mat, n0, shadow, tint) {
    const m = new T.InstancedMesh(geo, mat, n0); m.frustumCulled = false; m.count = 0; m.castShadow = !!shadow; m.receiveShadow = !!shadow; m.setColorAt(0, C(0xffffff)); scene.add(m); let n = 0;
    return { mesh: m, begin() { n = 0; }, add(x, y, z, sx, sy, sz, rx, ry, rz, col, k) { if (n >= n0) return; E.set(rx || 0, ry || 0, rz || 0); Q.setFromEuler(E); M.compose(P.set(x, y, z), Q, Z.set(sx, sy, sz)); m.setMatrixAt(n, M); K.copy(col || COL.white); if (k) K.multiplyScalar(k); m.setColorAt(n, K); n++; }, end() { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } };
  }
  const COL = { bolt: C(0x3fd2ff), flash: C(0xff9a2a), spark: C(0xffc04a), red: C(0xe01d14), blue: C(0x2a9cff), gold: C(0xffb21c), wood: C(0x8a5426), white: C(0xffffff), stone: C(0x9a9a96), purple: C(0x9a2a72), iron: C(0x14161c), ash: C(0x2b292c), fel: C(0x3dff6e), hex: C(0xa23dff), green: C(0x3fe07a), sky: C(0x9fd0ff), foam: C(0xd8f6ff) };
  const vmat = skin({}), glowMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const coins = swarm(MD.coin, vmat, 160, true), bolts = swarm(MD.ball(1, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff }), 800), glows = swarm(MD.ball(1, 14, 10), glowMat, 140);
  const bits = swarm(new T.DodecahedronGeometry(0.6), real({ roughness: 0.9 }, { key: 'bits' }), 460), plates = swarm(MD.plate, vmat, 24, true), kegs = swarm(MD.keg, vmat, 14, true), spears = swarm(MD.spear, vmat, 40, true);
  // soft round light that always faces the camera
  const halos = swarm(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ vertexShader: 'varying vec2 vU; varying vec3 vC; void main(){ vU=uv*2.-1.; vC=vec3(1.);\n#ifdef USE_INSTANCING_COLOR\nvC=instanceColor;\n#endif\nvec4 mv=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.); mv.xy+=position.xy*2.*length(instanceMatrix[0].xyz); mv.z+=.4; gl_Position=projectionMatrix*mv; }', fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ float r=length(vU); if(r>1.) discard; float k=1.-r; gl_FragColor=vec4(vC*(k*k*.55+pow(k,7.)*2.2),1.); }', transparent: true, depthWrite: false, blending: T.AdditiveBlending }), 90); halos.mesh.renderOrder = 6;
  const swarms = [halos, coins, bolts, glows, bits, plates, kegs, spears];
  // soft round smoke and spark sprites
  const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(255,255,255,.85)'); q.addColorStop(0.5, 'rgba(255,255,255,.35)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const puffs = Array.from({ length: 36 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false })); s.visible = false; s.t = 9; scene.add(s); return s; }); let pi = 0;
  function puff(x, y, d, size, col, life = 0.6, up = 1.4, k = 1) { const s = puffs[pi++ % puffs.length]; s.position.set(x, y, -d); s.size = size; s.t = 0; s.life = life; s.up = up; s.material.color.copy(col).multiplyScalar(k); s.visible = true; }

  /* ---------- marked ground, blast ring ---------- */
  const MARK_F = 'varying vec2 vU; uniform vec3 uC; uniform float uK,uT,uR; void main(){ vec2 p=vU*2.-1.; float a; if(uR>.5){ float r=length(p); if(r>1.) discard; a=.22+.5*step(r,uK)+smoothstep(.86,.97,r)*.9; } else { float e=max(abs(p.x),0.); float st=step(.5,fract((p.x*uR*0.+vU.y*9.+vU.x*1.6)-uT*1.4)); a=.2+.16*st+.42*step(1.-vU.y,uK)+smoothstep(.93,.99,e)*.9; } gl_FragColor=vec4(uC*(.7+.3*sin(uT*20.)),a*.62); }';
  const marks = Array.from({ length: 14 }, () => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: MARK_F, uniforms: { uC: { value: new T.Vector3(2.3, 0.1, 0.05) }, uK: { value: 0 }, uT: U.uTime, uR: { value: 0 } }, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.04; m.visible = false; m.renderOrder = 1; scene.add(m); return m; });
  const ring = new T.Mesh(new T.CylinderGeometry(1, 1.04, 1, 56, 1, true), new T.ShaderMaterial({ vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; uniform float uA; void main(){ gl_FragColor=vec4(vec3(.5,2.6,4.)*uA,pow(1.-vU.y,1.6)*uA); }', uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending })); ring.visible = false; scene.add(ring);

  // the Blast itself: two layers of the wall, and the circle that calls it
  const HEXLIFE = 1.35, hexes = [0, 1].map(i => { const m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 72, 1, true, Math.PI / 2, Math.PI), new T.ShaderMaterial({ vertexShader: G.HEX_V, fragmentShader: G.HEX_F, uniforms: Object.assign({}, U, { uR: { value: 1 }, uA: { value: 0 }, uSeed: { value: i } }), transparent: true, depthWrite: false, side: T.DoubleSide })); m.visible = false; m.frustumCulled = false; m.renderOrder = 4 + i; scene.add(m); return m; });
  const rune = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ vertexShader: G.HEX_V, fragmentShader: G.RUNE_F, uniforms: Object.assign({}, U, { uA: { value: 0 }, uK: { value: 0 } }), transparent: true, depthWrite: false })); rune.rotation.x = -Math.PI / 2; rune.position.y = 0.05; rune.visible = false; rune.renderOrder = 1; scene.add(rune);

  /* ---------- text ---------- */
  const FONT = "'Lilita One','Arial Rounded MT Bold',sans-serif";
  function word(c, w, h, text, size, fill, edge) { c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.font = `${size}px ${FONT}`; const k = Math.min(1, (w - 30) / c.measureText(text).width); if (k < 1) c.font = `${size * k}px ${FONT}`; c.lineWidth = size * 0.24; c.strokeStyle = edge; c.strokeText(text, w / 2, h / 2 + 3); c.fillStyle = fill; c.fillText(text, w / 2, h / 2 + 3); }
  const canvasTex = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return [cv.getContext('2d'), t]; };
  function sign(w, h, pw, ph) {
    const [ctx, t] = canvasTex(w, h), m = new T.Mesh(new T.PlaneGeometry(pw, ph), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); m.material.color.setScalar(1.7); m.renderOrder = 3; let last = '';
    m.say = (text, size, fill, edge) => { const k = text + fill; if (k === last) return; last = k; word(ctx, w, h, text, size, fill, edge); t.needsUpdate = true; }; m.free = () => { t.dispose(); m.geometry.dispose(); m.material.dispose(); }; return m;
  }
  const floatTex = {}, floats = Array.from({ length: 26 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false })); s.material.color.setScalar(2); s.visible = false; s.renderOrder = 9; s.t = 9; scene.add(s); return s; }); let fi = 0;
  function floater(text, x, y, d, fill, size = 1) {
    const k = text + fill; if (!floatTex[k]) { if (Object.keys(floatTex).length > 150) for (const q in floatTex) { floatTex[q].dispose(); delete floatTex[q]; } const [c, t] = canvasTex(256, 96); word(c, 256, 96, text, 66, fill, '#10203a'); floatTex[k] = t; }
    const s = floats[fi++ % floats.length]; s.material.map = floatTex[k]; s.material.needsUpdate = true; s.position.set(x, y, -d); s.size = size; s.t = 0; s.visible = true;
  }

  /* ---------- props that come and go ---------- */
  const HERO = { medic: 'Medic', sniper: 'Sniper', guardian: 'Guardian' };
  const props = new Map(), barrelMat = real({ map: tx.wood, normalMap: tx.woodN, normalScale: new T.Vector2(1.5, 1.5), roughness: 1.05, color: 0xffd2a0 }, { pack: 1, key: 'wood' });
  const hoopMat = real({ color: 0x737b86, roughness: 0.36, metalness: 1 }, { key: 'hoop' }), gateMetal = { blue: real({ color: 0x1f86e0, roughness: 0.22, metalness: 0.5 }, { key: 'gm' }), red: real({ color: 0xc01020, roughness: 0.25, metalness: 0.4 }, { key: 'gm' }), gold: real({ color: 0xffa81e, roughness: 0.24, metalness: 0.4 }, { key: 'gm' }) };
  const staves = (() => { const g = MD.lathe([[0, -0.56], [0.42, -0.56], [0.5, -0.3], [0.535, 0], [0.5, 0.3], [0.42, 0.56], [0.38, 0.56], [0.38, 0.5], [0, 0.5]], 22), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getY(i) * 0.7, uv.getX(i) * 2.0); return g; })();
  const hoops = MD.merge([[0.3, 0.508], [-0.3, 0.508], [0.5, 0.445], [-0.5, 0.445]].map(([y, r]) => MD.part(MD.tube(r + 0.012, r + 0.012, 0.075, 22), 0xffffff, MD.STEEL, 0, y)));
  const postG = MD.tube(0.1, 0.12, 2.15, 14), knobG = MD.ball(0.17, 16, 12), baseG = MD.tube(0.2, 0.25, 0.16, 16);
  function build(o) {
    const g = new T.Group(); g.o = o;
    if (o.t === 'gate') {
      const w = o.x1 - o.x0 - 0.12; g.position.x = (o.x0 + o.x1) / 2;
      g.glass = new T.ShaderMaterial({ vertexShader: G.GLASS_V, fragmentShader: G.GLASS_F, uniforms: Object.assign({}, U, { uCol: { value: new T.Vector3() }, uHit: { value: 0 }, uOpen: { value: 1 }, uWide: { value: w } }), transparent: true, depthWrite: false, side: T.DoubleSide });
      g.panel = new T.Mesh(new T.PlaneGeometry(w, 1.8), g.glass); g.panel.position.y = 1.03; g.panel.renderOrder = 2; g.metal = [];
      for (const s of [-1, 1]) for (const [q, y] of [[postG, 1.07], [knobG, 2.22], [baseG, 0.08]]) { const m = new T.Mesh(q, gateMetal.red); m.position.set(s * w / 2, y, 0); m.castShadow = q !== baseG; g.add(m); g.metal.push(m); }
      for (const y of [1.95, 0.12]) { const m = new T.Mesh(MD.box(w, 0.1, 0.1), gateMetal.red); m.position.y = y; g.add(m); g.metal.push(m); }
      g.sign = sign(384, 192, 3.6, 1.8); g.sign.position.set(0, 1.08, 0.14); g.add(g.panel, g.sign);
    } else if (o.t === 'crate') {
      g.position.x = o.x; g.flash = [];
      if (o.reward === 'hero') { const m = new T.Mesh(MD.cage, vmat); m.castShadow = m.receiveShadow = true; g.add(m); g.sign = sign(320, 160, 2, 1); g.sign.position.set(0, 0.62, 1.12); const s = sign(384, 144, 3, 1.13); s.position.set(0, 3.35, 0); s.say(HERO[o.cage], 74, '#9dffb8', '#10203a'); g.add(s); }
      else if (o.reward === 'gold') { const m = new T.Mesh(MD.chest, vmat); m.castShadow = m.receiveShadow = true; g.add(m); g.sign = sign(320, 160, 2.2, 1.1); g.sign.position.set(0, 2.35, 0.3); }
      else {
        for (const [x, y, r] of [[-0.56, 0.57, 0], [0.56, 0.57, 1], [0, 1.7, 2]]) { const b = new T.Mesh(staves, barrelMat), h = new T.Mesh(hoops, hoopMat); b.castShadow = b.receiveShadow = true; b.position.set(x, y, 0); h.position.copy(b.position); b.rotation.y = h.rotation.y = r * 2; g.add(b, h); }
        g.sign = sign(320, 160, 2.4, 1.2); g.sign.position.set(0, 1.05, 0.8);
        if (o.reward !== 'coins') { const s = sign(384, 144, 3, 1.13); s.position.set(0, 2.95, 0); s.say(o.reward === 'men' ? '+' + o.amt + ' squad' : 'Rapid fire', 70, o.reward === 'men' ? '#7fe3ff' : '#ffe04a', '#10203a'); g.add(s); }
      }
      g.add(g.sign);
    } else if (o.t === 'finish') {
      for (const s of [-1, 1]) { const p = new T.Mesh(MD.tube(0.16, 0.2, 5.4, 16), gateMetal.gold); p.position.set(s * 4.9, 2.7, 0); p.castShadow = true; g.add(p); const b = new T.Mesh(MD.ball(0.3, 18, 12), gateMetal.gold); b.position.set(s * 4.9, 5.5, 0); g.add(b); }
      const [c, t] = canvasTex(1024, 160); for (let i = 0; i < 32; i++) for (let j = 0; j < 5; j++) { c.fillStyle = (i + j) % 2 ? '#f4f4f0' : '#15161a'; c.fillRect(i * 32, j * 32, 32, 32); } c.fillStyle = '#0d5fc0'; c.fillRect(300, 0, 424, 160); c.font = `104px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText('FINISH', 512, 88);
      const ban = new T.Mesh(new T.PlaneGeometry(9.7, 1.5), real({ map: t, roughness: 0.8, side: T.DoubleSide }, { key: 'ban' })); ban.position.y = 4.7; ban.castShadow = true; g.add(ban); g.own = [ban.geometry, ban.material, t];
      const strip = new T.Mesh(new T.PlaneGeometry(9.8, 1.4), new T.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.75, depthWrite: false })); strip.rotation.x = -Math.PI / 2; strip.position.y = 0.03; g.add(strip); g.own.push(strip.geometry, strip.material);
    } else { g.position.x = o.x; const m = new T.Mesh(MD.mine, vmat); m.castShadow = true; m.position.y = 0.78; g.add(m); g.ball = m; }
    scene.add(g); props.set(o.id, g); return g;
  }
  function drop(id) { const g = props.get(id); if (!g) return; scene.remove(g); g.traverse(m => { if (m.free) m.free(); }); if (g.panel) { g.panel.geometry.dispose(); g.glass.dispose(); } if (g.own) for (const q of g.own) q.dispose(); props.delete(id); }
  function clear() { for (const id of [...props.keys()]) drop(id); dolls.length = chips.length = booms.length = lines.length = doom.length = piles.length = 0; ringT = hexT = 9; lampT = 9; HV.clear(); for (const f of [...floats, ...puffs]) { f.visible = false; f.t = 9; } }

  /* ---------- the big bosses ---------- */
  const wagon = new T.Group(), wheels = []; { const h = new T.Mesh(MD.wagonHull, vmat); h.castShadow = h.receiveShadow = true; wagon.add(h); wagon.tur = new T.Mesh(MD.turret, vmat); wagon.tur.position.y = 2.7; wagon.tur.castShadow = true; wagon.add(wagon.tur); for (const x of [-2.45, 2.45]) for (const z of [-1.15, 1.15]) { const w = new T.Mesh(MD.wagonWheel, vmat); w.position.set(x, 1.05, z); w.castShadow = true; wagon.add(w); wheels.push(w); } wagon.visible = false; scene.add(wagon); }
  const krak = new T.Group(), flesh = skin({}), arms = []; { krak.head = new T.Mesh(MD.krakenHead, flesh); krak.head.castShadow = krak.head.receiveShadow = true; krak.add(krak.head);
    for (let i = 0; i < 6; i++) {
      const pts = [0, 1, 2, 3].map(() => new T.Vector3()), m = new T.Mesh(MD.arm, real({ vertexColors: true }, { verts: 1, key: 'arm', uniforms: { uP: { value: pts }, uFat: { value: 1 } },
        vHead: 'uniform vec3 uP[4]; uniform float uFat; vec3 bz(float t){ float s=1.-t; return s*s*s*uP[0]+3.*s*s*t*uP[1]+3.*s*t*t*uP[2]+t*t*t*uP[3]; } vec3 bt(float t){ float s=1.-t; return normalize(3.*s*s*(uP[1]-uP[0])+6.*s*t*(uP[2]-uP[1])+3.*t*t*(uP[3]-uP[2])+vec3(1e-4)); } mat3 fr(float t){ vec3 a=bt(t),n=normalize(cross(a,vec3(1.,.02,.05))); return mat3(cross(n,a),a,n); }',
        vNormal: 'objectNormal=fr(clamp(position.y,0.,1.))*vec3(objectNormal.x,objectNormal.y,-objectNormal.z);', vBody: '{ float t=clamp(position.y,0.,1.); float w=mix(.78,.1,pow(t,.85))*uFat; transformed=bz(t)+fr(t)*vec3(position.x*w,0.,-position.z*w); }' }));
      m.frustumCulled = false; m.receiveShadow = true; m.pts = pts; krak.add(m); arms.push(m);
    } krak.visible = false; scene.add(krak); }
  let bossN = 0; const bossCap = (ax, ay, az, bx, by, bz, r) => { if (bossN >= G.BOSS) return; U.uBossA.value[bossN].set(ax, ay, az, r); U.uBossB.value[bossN].set(bx, by, bz, 0); bossN++; };
  function bossDraw(f, g, dt) {
    const t = g.t, sw = f.swing || 0, st = f.struck === undefined ? 9 : t - f.struck, h = hit(f, t), stun = f.stun > 0, wob = stun ? Math.sin(t * 16) * 0.05 : 0, zs = g.zones; let x = f.x, z = -f.d;
    if (f.type === 'chief' || !f.type) {
      const s = f.size * 0.8, up = Math.min(1, sw * 1.8), slam = st < 0.45 ? 1 - st / 0.45 : 0, lean = -0.08 - slam * 0.5 + up * 0.14 + (stun ? 0.12 : 0), call = f.move === 'call' && f.cool > 0.8;
      if (slam) z += slam * 3; const a = stun ? 0.25 : slam ? 0.6 + 0.3 * slam : call ? 2.9 : 0.75 + up * 2.2;
      chiefs.add({ x, z, s, yaw: Math.PI + wob * 2, lean, roll: wob, step: t * 4.2, stride: stun || slam ? 0 : 0.7, arms: a, pump: sw ? 0 : 0.35, spread: call ? 0.7 : 0.2, wide: 0.42, glow: h * 0.12 });
      const c = Math.cos(a), q = Math.sin(a); bossCap(x, 0.75 * s, z, x, 1.2 * s, z, 0.36 * s); bossCap(x, 1.45 * s, z, x, 1.6 * s, z, 0.3 * s); for (const e of [-1, 1]) { bossCap(x + e * 0.13 * s, 0.1 * s, z, x + e * 0.13 * s, 0.6 * s, z, 0.14 * s); const ax = x + e * 0.45 * s, ay = 1.14 * s, ey = ay - c * 0.47 * s, ez = z + q * 0.47 * s; bossCap(ax, ay, z, ax, ey, ez, 0.12 * s); bossCap(ax, ey, ez, ax, ey + q * 0.95 * s, ez + c * 0.95 * s, 0.11 * s); }
      U.uBossCol.value.set(0.42, 0.04, 0.05);
    } else if (f.type === 'wagon') {
      const lunge = f.move === 'ram' && st < 1 ? Math.sin(Math.min(1, st / 1) * Math.PI) : 0, back = f.move === 'ram' && sw ? sw : 0; if (f.move === 'ram' && (sw || st < 1)) wagon.px = (wagon.px === undefined ? x : wagon.px) + (f.aim - (wagon.px || 0)) * Math.min(1, dt * 7); else wagon.px = (wagon.px === undefined ? x : wagon.px) + (x - (wagon.px || 0)) * Math.min(1, dt * 3);
      x = wagon.px; z += lunge * 14.5 - back * 1.6; wagon.visible = true; wagon.position.set(x, Math.abs(Math.sin(t * 9)) * 0.05, z); wagon.rotation.set(-lunge * 0.05 + back * 0.05, 0, wob); wagon.scale.setScalar(1.12);
      for (const w of wheels) w.rotation.x -= dt * (stun ? 0 : -3 + lunge * 14); const aim = f.move === 'shells' && sw ? Math.sin(t * 9) * 0.5 * (1 - sw) : 0; wagon.tur.rotation.y += (aim + (g.x - x) * 0.03 - wagon.tur.rotation.y) * Math.min(1, dt * 8); wagon.tur.position.z = st < 0.3 && f.move === 'shells' ? -0.5 * (1 - st / 0.3) : 0;
      vmatGlow(wagon, h); bossCap(x - 1.7, 1.9, z, x + 1.7, 1.9, z, 1.05); bossCap(x - 1.6, 1.8, z - 1, x + 1.6, 1.8, z - 1, 1); bossCap(x, 3.2, z, x, 3.4, z, 1.25); bossCap(x, 3.8, z + 0.9, x, 4.7, z + 2.7, 0.42); for (const e of [-1, 1]) for (const k of [-1.3, 1.3]) bossCap(x + e * 2.55, 1.1, z + k, x + e * 3, 1.1, z + k, 1.0); U.uBossCol.value.set(0.3, 0.17, 0.1);
    } else {
      const rise = f.on ? 1 : Math.max(0, 1 - (f.d - 19) / 25); krak.visible = true; krak.position.set(0, 0, 0); const hy = -7 * (1 - rise) - (stun ? 0.9 : 0) + Math.sin(t * 1.6) * 0.22; krak.head.position.set(x * 0.6, hy, z - 1); krak.head.rotation.set(0.1 + (stun ? 0.25 : 0) + Math.sin(t * 1.3) * 0.04, Math.sin(t * 0.9) * 0.1, wob * 1.5); krak.head.scale.setScalar(1.3); vmatGlow(krak, h);
      bossCap(x * 0.6, hy + 0.4, z - 1, x * 0.6, hy + 4.2, z - 2, 2.2); let used = 0;
      const live = zs.length ? zs : st < 0.5 ? f.zs || [] : []; if (zs.length) f.zs = zs.slice(); const want = [];
      for (const q of live) { const lo = Math.max(q.x0, -4.6), hi = Math.min(q.x1, 4.6), n = hi - lo > 2.6 ? 2 : 1; for (let i = 0; i < n; i++) want.push(lo + (hi - lo) * (i + 0.5) / n); }
      const slam = zs.length ? 0 : st < 0.5 ? 1 : 0, wind = Math.min(1, sw * 1.6);
      arms.forEach((m, i) => {
        const s = i % 2 ? 1 : -1, row = i >> 1, tx0 = want.length ? want[used] : undefined, p = m.pts, to = [[s * (6.8 + row * 0.3), -5, z + 2 + row * 3.4]], sway = Math.sin(t * 1.4 + i * 1.7);
        if (tx0 !== undefined) { used++; const y = slam ? 0.65 : 5.5 + wind * 3; to.push([s * 6.9, slam ? 4 : 8, z + 2], [tx0, slam ? 2.6 : y + 2, z + (slam ? 6 : 4)], [tx0, slam ? 0.45 : y, slam ? 3 : z + 9 + wind * 2]); }
        else to.push([s * (7.6 + sway * 0.4), 4, z + 2 + row * 3.4], [s * (8.4 + sway), 7.4 + sway, z + 4 + row * 3.6], [s * (6.4 + sway * 1.4), 8.4 + Math.sin(t * 2 + i) * 1.3 - row, z + 6 + row * 3.8]);
        const k = Math.min(1, dt * (slam ? 26 : 6)); to.forEach((q, j) => { if (!m.set) p[j].set(...q); else p[j].lerp(P.set(q[0], q[1] - 9 * (1 - rise), q[2]), k); }); m.set = true;
        const B = (u, a) => { const v = 1 - u; return v * v * v * p[0][a] + 3 * v * v * u * p[1][a] + 3 * v * u * u * p[2][a] + u * u * u * p[3][a]; }; for (let j = 1; j < 4; j++) { const a = j / 4, b = (j + 1) / 4; bossCap(B(a, 'x'), B(a, 'y'), B(a, 'z'), B(b, 'x'), B(b, 'y'), B(b, 'z'), 0.62 - j * 0.14); }
      });
      U.uBossCol.value.set(0.36, 0.06, 0.22);
    }
    U.uBossN.value = bossN;
  }
  function vmatGlow(g, h) { flesh.emissive.setRGB(h * 0.12, h * 0.08, h * 0.1); }

  /* ---------- effects ---------- */
  const doom = [], piles = []; let hexT = 9, hexX = 0;
  const dolls = [], chips = [], booms = []; let blockT = -1, shake = 0, ringT = 9, ringX = 0, lampT = 9, lampP = 1, lampX = 0, lampD = 0, flashAt = 0;
  function toss(x, d, size, kind, hard) { if (dolls.length > 50) dolls.shift(); dolls.push({ x, d, y: 0.2, s: size, kind, vx: (Math.random() - 0.5) * 5, vy: 5 + Math.random() * 3, vd: hard ? 4 + Math.random() * 6 : -3, r: 0, w: 5 + Math.random() * 7, yaw: Math.random() * 6, t: 0 }); }
  // ash drifts up and away instead of falling
  function ash(x, y, d, n, size) { for (let i = 0; i < n; i++) { if (chips.length > 330) chips.shift(); const ember = Math.random() < 0.22; chips.push({ x: x + (Math.random() - 0.5) * 0.6 * size, y: y * Math.random() + 0.15, d: d + (Math.random() - 0.5) * 0.5 * size, vx: 0.8 + Math.random() * 1.9, vd: -0.4 - Math.random(), vy: 0.7 + Math.random() * 1.9, s: (ember ? 0.05 : 0.1) * (0.5 + Math.random()) * Math.sqrt(size), t: 0, life: 0.8 + Math.random() * 1.1, col: ember ? (Math.random() < 0.5 ? COL.hex : COL.fel) : COL.ash, hot: ember ? 5 : 0, r: Math.random() * 6, g: -0.5 }); } }
  function burst(x, y, d, n, col, sp = 5, sz = 0.16, hot = 0) { for (let i = 0; i < n; i++) { if (chips.length > 260) chips.shift(); const a = Math.random() * 6.28, q = Math.random() * sp; chips.push({ x, y, d, vx: Math.cos(a) * q, vd: Math.sin(a) * q, vy: 2 + Math.random() * sp, s: sz * (0.5 + Math.random()), t: 0, life: 0.35 + Math.random() * 0.5, col, hot, r: Math.random() * 6 }); } }
  const glare = (x, d, p, r, gg, b) => { lampT = 0; lampP = p; lampX = x; lampD = d; U.uLampCol.value.set(r, gg, b); lamp.color.setRGB(r, gg, b); };
  function effect(e) {
    switch (e.e) {
      case 'cast': case 'god': HV.effect(e, cur); break;
      case 'hit': if (e.type === 4) { if (Math.random() < 0.35) burst(e.x, 1.05, e.d, 1, COL.bolt, 2, 0.07, 5); } else burst(e.x, 1.05, e.d - 0.2, 2, COL.spark, 3.4, 0.07, 6); break;
      case 'foeDown': if (e.how && HV.fell(e)) break; if (e.hex && e.kind !== 'boss') { if (doom.length > 68) doom.shift(); doom.push({ x: e.x, d: e.d, s: e.size, crab: e.kind === 'crab', ph: e.ph || 0, t: -Math.random() * 0.07, yaw: Math.PI + (Math.random() - 0.5) * 0.4, a: Math.random() }); burst(e.x, 1, e.d, 4, COL.fel, 4, 0.08, 5); break; } toss(e.x, e.d, e.kind === 'boss' ? 0.01 : e.size, e.kind === 'crab' ? 'crab' : 'red', true); burst(e.x, 1, e.d, e.kind === 'boss' ? 60 : e.kind === 'gold' ? 9 : 5, e.kind === 'gold' ? COL.gold : COL.red, e.kind === 'boss' ? 11 : 5, e.kind === 'boss' ? 0.4 : 0.16); puff(e.x, 0.8, e.d, 1.1 * e.size ** 0.7, COL.stone, 0.45, 1.2, 1.2); if (e.kind === 'boss') { shake = 1; if (e.hex) for (let i = 0; i < 6; i++) { ash(e.x + (Math.random() - 0.5) * 4, 5, e.d - 1, 14, 3.2); puff(e.x + (Math.random() - 0.5) * 5, 1 + Math.random() * 4, e.d - 1, 4, i % 2 ? COL.fel : COL.ash, 1.8, 2.2, 0.7); } glare(e.x, e.d - 2, 9, 1, 0.6, 0.25); for (let i = 0; i < 9; i++) { booms.push({ x: e.x + (Math.random() - 0.5) * 5, d: e.d + (Math.random() - 0.5) * 4, y: 1 + Math.random() * 4, t: -i * 0.09, k: 1.4 }); puff(e.x + (Math.random() - 0.5) * 6, 1 + Math.random() * 4, e.d, 5, COL.stone, 1.6, 2, 0.8); } } break;
      case 'manDown': toss(e.x, e.d, 1, 'blue', false); burst(e.x, 1, e.d, 4, COL.blue); shake = Math.max(shake, 0.14); break;
      case 'reaped': floater('+' + e.n, e.x * 0.5, 4.6, 9, '#8dffa9', e.kills > 5 ? 3 : 2.2); break;
      case 'pay': if (!e.hex) floater('+' + e.n, e.x, e.y + 0.5, e.d, e.n >= 50 ? '#ffe04a' : '#ffffff', e.n >= 50 ? 1.35 : 0.95); break;
      case 'coin': burst(e.x, 1, e.d, 3, COL.gold, 3, 0.08, 3); break;
      case 'open': burst(e.x, 1.1, e.d, 26, COL.bolt, 7, 0.12, 4); glare(e.x, e.d - 1, 2.4, 0.3, 0.8, 1); break;
      case 'gate': floater(e.mul ? 'x' + e.mul : (e.v > 0 ? '+' : '') + e.v, e.x, 3, 1, e.gold ? '#ffe04a' : e.v > 0 ? '#7fe3ff' : '#ff6a5e', 2.2); burst(e.x, 1.2, 0, 24, e.gold ? COL.gold : e.v > 0 ? COL.bolt : COL.red, 7, 0.14, 3); glare(e.x, 0, 2.2, ...(e.v > 0 ? [0.3, 0.8, 1] : [1, 0.2, 0.1])); break;
      case 'crate': burst(e.x, 1, e.d, 28, e.reward === 'gold' ? COL.gold : COL.wood, 7, 0.3); puff(e.x, 1, e.d, 2.6, COL.stone, 0.7); shake = Math.max(shake, 0.16); break;
      case 'note': floater(e.text, e.x, 3.2, Math.min(e.d, 14), '#ffe04a', 2); break;
      case 'smash': shake = 0.75; for (const z of e.zones || []) { if (z.r) { booms.push({ x: z.x, d: z.d, y: 0.7, t: 0, k: 0.9 }); burst(z.x, 0.3, z.d, 14, COL.stone, 7, 0.26); puff(z.x, 0.6, z.d, 2.6, COL.stone, 0.8); glare(z.x, z.d, 4, 1, 0.55, 0.2); } else { const a = Math.max(z.x0, -4.8), b = Math.min(z.x1, 4.8); for (let i = 0; i < 6; i++) { const x = a + (b - a) * Math.random(), d = i * 2 - 3; burst(x, 0.2, d, 5, COL.stone, 6, 0.24); puff(x, 0.4, d, 2.2, COL.stone, 0.75); } } } break;
      case 'boom': shake = Math.max(shake, 0.4); burst(e.x, 0.9, e.d, 26, COL.flash, 10, 0.13, 7); burst(e.x, 0.9, e.d, 12, COL.wood, 6, 0.24); booms.push({ x: e.x, d: e.d, y: 0.9, t: 0, k: 1 }); puff(e.x, 1.2, e.d, 3.4, COL.stone, 1, 1.8, 0.45); glare(e.x, e.d, 6, 1, 0.55, 0.2); break;
      case 'thud': burst(e.x, 0.2, e.d, 6, COL.stone, 4, 0.14); puff(e.x, 0.3, e.d, 1.2, COL.stone, 0.45); break;
      case 'blast': shake = 0.7; hexT = 0; hexX = e.x; glare(e.x, 3, 7, 0.25, 1, 0.4); for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28; chips.push({ x: e.x + Math.cos(a) * 3.4, y: 0.1, d: Math.sin(a) * 3.4, vx: -Math.cos(a) * 1.5, vd: -Math.sin(a) * 1.5, vy: 3 + Math.random() * 4, s: 0.09, t: 0, life: 0.7 + Math.random() * 0.5, col: i % 2 ? COL.fel : COL.hex, hot: 6, r: i, g: -2 }); } break;
      case 'scorch': burst(e.x, 1.1 * e.size * (e.boss ? 0.5 : 1), e.d - 0.4, e.boss ? 40 : 8, COL.fel, e.boss ? 10 : 5, e.boss ? 0.2 : 0.09, 5); if (e.boss) { shake = 0.8; glare(e.x, e.d - 3, 8, 0.3, 1, 0.45); puff(e.x, 3, e.d - 1, 6, COL.fel, 0.8, 1.5, 0.35); } break;
      case 'phase': shake = 0.8; burst(e.x, 3, e.d, 50, COL.gold, 10, 0.3, 1.5); glare(e.x, e.d - 3, 6, 1, 0.8, 0.4); floater('Stunned!', e.x, 6.4, e.d - 2, '#ffe04a', 2.4); break;
      case 'bossIn': shake = 0.9; for (let i = -2; i < 3; i++) puff(i * 2, 0.6, e.d - 2, 3.4, COL.stone, 1); break;
      case 'strike': { flash = 1; shake = Math.max(shake, 0.4); const p = [[e.x + 1.5, 17, -e.d - 3]]; for (let i = 1; i < 9; i++) p.push([e.x + (i < 8 ? (Math.random() - 0.5) * 1.7 : 0) + (1.5 * (8 - i)) / 8, 17 - i * 2.1, -e.d - 3 * (8 - i) / 8 + (i < 8 ? (Math.random() - 0.5) : 0)]); lines.push({ p, t: 0, life: 0.3, w: 0.24, col: COL.sky, k: 14 }); burst(e.x, 0.3, e.d, 18, COL.bolt, 8, 0.1, 7); glare(e.x, e.d, 6, 0.5, 0.75, 1); break; }
      case 'zap': lines.push({ p: [[e.x, 1.1, -e.d], [(e.x + e.x2) / 2, 1.5, -(e.d + e.d2) / 2], [e.x2, 1.1, -e.d2]], t: 0, life: 0.14, w: 0.05, col: COL.flash, k: 7 }); break;
      case 'snipe': lines.push({ p: [[e.x, 1.4, -e.d - 1.6], [e.x2, 1.2 * e.s, -e.d2]], t: 0, life: 0.2, w: 0.06, col: COL.gold, k: 9 }); burst(e.x2, 1.2 * e.s, e.d2, 6, COL.spark, 5, 0.1, 5); break;
      case 'heal': puff(e.x, 1.4, e.d, 1.3, COL.green, 0.5, 1.5, 1.3); floater('+1', e.x, 2.4, e.d, '#9dffb8', 1.1); break;
      case 'ward': puff(e.x, 1.2, e.d, 1.4, COL.bolt, 0.5, 1); break;
      case 'rescue': burst(e.x, 1.2, e.d, 34, COL.stone, 8, 0.2); burst(e.x, 1.2, e.d, 20, COL.green, 7, 0.1, 4); glare(e.x, e.d, 3, 0.4, 1, 0.6); floater(HERO[e.kind] + ' joined!', 0, 4, Math.min(e.d, 12), '#9dffb8', 2.4); break;
      case 'second': shake = 0.6; ringT = 0; ringX = e.x; glare(e.x, 1, 8, 1, 0.85, 0.4); burst(e.x, 1, 0, 40, COL.gold, 9, 0.14, 4); floater('Second chance!', 0, 4, 4, '#ffe04a', 2.6); break;
      case 'close': floater('Close call! +15', e.x, 3.4, 2, '#7fe3ff', 2); break;
      case 'fell': burst(e.x, 0.1, e.d, 6, COL.stone, 3, 0.2); break;
      case 'supply': burst(0, 4, e.d, 14, COL.bolt, 6, 0.12, 3); break;
      case 'block': if (demo - blockT > 0.35) { blockT = demo; floater('Blocked', e.x, 2.4, e.d, '#7fe3ff', 1); } burst(e.x, 1.2, e.d, 6, COL.bolt, 4, 0.1, 4); break;
      case 'bump': shake = 0.45; booms.push({ x: e.x, d: e.d, y: 0.7, t: 0, k: 0.8 }); burst(e.x, 0.8, e.d, 18, COL.red, 7); if (e.cost) floater('-' + e.cost, e.x, 2.4, e.d + 1, '#ff6a5e', 1.5); break;
    }
  }

  // everything the heroes need from this file
  const HV = HeroView({ T, scene, real, U, COL, calm, swarm, fx: {
    burst, puff, ash, glare, floater, file, seg, effect: e => effect(e), chip: o => { if (chips.length > 330) chips.shift(); chips.push(Object.assign({ t: 0, r: Math.random() * 6 }, o)); }, shake: k => { shake = Math.max(shake, k); }, flash: k => { flash = Math.max(flash, k); },
    line: (p, life, w, col, k) => { if (lines.length < 90) lines.push({ p, t: 0, life, w, col, k }); }, boom: (x, d, y, k) => { booms.push({ x, d, y, t: 0, k }); }, toss: (x, d, s, kind, v) => { toss(x, d, s, kind, true); Object.assign(dolls[dolls.length - 1], v); },
    glow: (x, y, z, r, col, k) => halos.add(x, y, z, r * 2.2, r * 2.2, r * 2.2, 0, 0, 0, col, k), bolt: (x, y, z, r, col, k) => bolts.add(x, y, z, r, r, r, 0, 0, 0, col, k)
  } });

  /* ---------- filing characters into the ray tracer's grid ---------- */
  const used = new Uint8Array(G.GX * G.GZ);
  function file(x, z, s, y, swing, fwd, kind) {
    if (z > 9.5 || z < -G.Z0 + 0.5) return; const r = 0.58 * s * (kind === 5 ? 2 : kind === 6 ? 2 : 1), hx = G.GX / 2;
    for (let cx = Math.max(0, Math.floor(x + hx - r)); cx <= Math.min(G.GX - 1, Math.floor(x + hx + r)); cx++) for (let cz = Math.max(0, Math.floor(z + G.Z0 - r)); cz <= Math.min(G.GZ - 1, Math.floor(z + G.Z0 + r)); cz++) {
      const c = cz * G.GX + cx, n = used[c]; if (n >= G.SLOTS) continue; used[c]++; let o = (cz * 2 * G.GX * G.SLOTS + cx * G.SLOTS + n) * 4; grid[o] = x; grid[o + 1] = z; grid[o + 2] = s; grid[o + 3] = y; o += G.GX * G.SLOTS * 4; grid[o] = swing; grid[o + 1] = fwd; grid[o + 2] = kind; }
  }

  /* ---------- frame ---------- */
  let cur = null, star = null, tilt = 0, camX = 0, demo = 0, mz = 0, gust = 0, flash = 0; const lines = [];
  function seg(x1, y1, z1, x2, y2, z2, w, col, k) { const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1, l = Math.hypot(dx, dy, dz) || 0.01; E.order = 'YXZ'; bolts.add((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, w, w, l * 0.52, -Math.asin(dy / l), Math.atan2(dx, dz), 0, col, k); } const hit = (o, t) => Math.max(0, 1 - (t - o.hit) / 0.1);
  function draw(g, dt, mode) {
    cur = g;     const t = g ? g.t : demo; demo += dt; const scroll = g ? g.p : mode === 'hall' ? 8 : demo * 2.2; U.uScroll.value = scroll; U.uTime.value = demo; for (const q of scenery) if (q.visible) q.position.z = scroll % REP; gust += ((g ? g.gust || 0 : 0) * 5) * dt; fall.material.uniforms.uGust.value = gust; fall.material.uniforms.uPx.value = gl.getPixelRatio();
    flash = Math.max(0, flash - dt * 4.5); const fl = 1 + 9 * flash * flash; U.uSunCol.value.copy(sunBase).multiplyScalar(fl); sun.intensity = baseSun * fl;
    { const m = HV.mood, a = (m.r + m.g + m.b) / 3; U.uSunCol.value.x *= m.sun * m.r / a; U.uSunCol.value.y *= m.sun * m.g / a; U.uSunCol.value.z *= m.sun * m.b / a; sun.intensity *= m.sun; U.uZen.value.copy(zenBase).multiply(P.set(m.r, m.g, m.b)); U.uHor.value.copy(horBase).multiply(P); U.uFogC.value.setRGB(U.uHor.value.x, U.uHor.value.y, U.uHor.value.z); U.uAmb.value = ambBase * (0.35 + 0.65 * a); if (Math.abs(a - envK) > 0.004) { envK = a; for (const q of patched) q.envMapIntensity = 0.62 * ambBase * (0.4 + 0.6 * a); } }
    spans.forEach((s, i) => { s.position.z = 30 - i * SPAN + (scroll % SPAN); }); rails.position.z = scroll % 2;
    for (const q of troupes) q.begin(); for (const q of swarms) q.begin(); grid.fill(0); used.fill(0); bossN = 0; let gates = 0, mark = 0, fire = 0; wagon.visible = krak.visible = false;
    const strip = (x0, x1, k) => { const m = marks[mark++]; if (!m) return; m.visible = true; m.material.uniforms.uC.value.set(2.3, 0.1, 0.05); x0 = Math.max(x0, -5.1); x1 = Math.min(x1, 5.1); m.scale.set(x1 - x0, 21, 1); m.position.set((x0 + x1) / 2, 0.04, -4.5); m.material.uniforms.uK.value = k; m.material.uniforms.uR.value = 0; };
    const disc = (x, d, r, k, bolt) => { const m = marks[mark++]; if (!m) return; m.visible = true; m.material.uniforms.uC.value.set(...(bolt ? [0.7, 1.5, 3.2] : [2.3, 0.1, 0.05])); m.scale.set(r * 2, r * 2, 1); m.position.set(x, 0.05, -d); m.material.uniforms.uK.value = k; m.material.uniforms.uR.value = 1; };

    if (g) {
      const walk = g.over ? 0 : 1, won = g.over && g.over.won;
      for (const m of g.men) {
        const f = Math.max(0, 1 - (t - (m.fired === undefined ? -9 : m.fired)) / 0.09), grow = Math.min(1, (t - m.born) / 0.22 + 0.25), y = won ? Math.abs(Math.sin(demo * 8 + m.id)) * 0.4 : 0, step = t * 10 + m.id * 0.9;
        blues.add({ x: m.x, y, z: -m.d + f * 0.07, s: grow, yaw: -(g.vx || 0) * 0.025, roll: -(g.vx || 0) * 0.012, step, stride: walk, arms: won ? 2.7 : 1.4, spread: won ? 0.3 : -0.42 }); file(m.x, -m.d, grow, y, walk ? Math.sin(step) : 0, 1, 0);
        if (f > 0.3) { glows.add(m.x + 0.05, 1.08, -m.d - 1.2, 0.2 * f, 0.2 * f, 0.34 * f, 0, 0, 0, COL.flash, 3.2 * f); fire = Math.max(fire, f); }
      }
      for (const f of g.foes) {
        if (f.kind === 'boss') { if (!f.dead) bossDraw(f, g, dt); continue; }
        const held = f.stone > t, gold = f.kind === 'gold', cr = f.kind === 'crab', set = held ? cr ? paleC : pale : gold ? golds : cr ? crabs : reds, run = f.awake ? 1 : 0; let step = t * (f.kind === 'runner' ? 14 : cr ? 16 : 9) + f.ph; if (held) step = f.froze = f.froze === undefined ? step : f.froze; else f.froze = undefined; const thr = f.kind === 'thrower', th = thr && f.threw !== undefined ? Math.max(0, 1 - (t - f.threw) / 0.35) : 0;
        set.add({ x: f.x, z: -f.d, s: f.size, yaw: gold ? 0 : Math.PI, lean: f.kind === 'runner' ? -0.3 : cr ? 0 : -0.1, step, stride: run, arms: f.kind === 'bomber' ? 2.75 : cr ? 1.7 : thr ? (th ? 1.1 : 2.5) : f.awake ? 1.15 : 0.3, pump: thr ? 0.1 : 0.7, spread: cr ? 0.5 : 0.18, wide: cr ? 0.42 : 0, glow: hit(f, t) });
        file(f.x, -f.d, f.size, 0, run * Math.sin(step), gold ? 1 : -1, gold ? 2 : cr ? 4 : 1);
        if (thr && !th) spears.add(f.x - 0.3, 1.95, -f.d + 0.1, 1, 1, 1, 0.25, 0, 0);
        if (f.kind === 'guard' && f.hp > f.max * 0.4) plates.add(f.x, 0.88, -f.d + 0.66, 1.02, 1.02, 1.02, -0.08, 0, 0, COL.white, 1 + hit(f, t) * 3);
        if (f.blind > t && f.d < 40) for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.1 + f.ph; bolts.add(f.x + Math.cos(a) * 0.4, 1.95 * f.size, -f.d + Math.sin(a) * 0.4, 0.06, 0.06, 0.06, 0, 0, 0, COL.gold, 6); }
        if (f.kind === 'bomber') { const w = 1 + Math.max(0, Math.sin(t * 14 + f.ph)) * 1.4; kegs.add(f.x, 2.0 + Math.abs(Math.sin(step)) * 0.06, -f.d, 1.15, 1.15, 1.15, 0, 0, Math.PI / 2, COL.white, w); }
      }
      for (const b of g.shots) { bolts.add(b.x, 1.05, -b.d, 0.045, 0.045, 0.5, 0, 0, 0, COL.bolt, 7); }
      for (const c of g.coins) if (c.d < 70) { const y = 0.95 + Math.sin(t * 4 + c.s) * 0.1; coins.add(c.x, y, -c.d, 1, 1, 1, 0, t * 3.5 + c.s * 0.4, 0); if (c.d < 40) file(c.x, -c.d, 0.6, y - 0.35, 0, 1, 7); }
      for (const l of g.lobs) if (l.bolt) disc(l.x, l.d, l.r, l.t / l.dur, true); else { const k = l.t / l.dur, x = l.fx + (l.x - l.fx) * k, d = l.fd + (l.d - l.fd) * k, y = 1.9 * (1 - k) + Math.sin(k * Math.PI) * 3.6 + 0.1; disc(l.x, l.d, l.r, k); spears.add(x, y, -d, 1.1, 1.1, 1.1, -0.95 + k * 1.9, Math.atan2(l.x - l.fx, l.fd - l.d) * 1, 0); }
      const live = new Set(), fall = o => o.drop === undefined ? 0 : Math.max(0, 1 - (t - o.drop) / 0.45) ** 2 * 14;
      for (const o of g.gates) {
        live.add(o.id); const v = props.get(o.id) || build(o), h = hit(o, t); v.position.set((o.x0 + o.x1) / 2, fall(o), -o.d); v.visible = !o.taken;
        const good = o.v > 0, c = o.gold ? [1.1, 0.55, 0.04] : o.mul ? [0.42, 0.12, 1.15] : good ? [0.03, 0.5, 1.15] : [0.95, 0.03, 0.05], u = v.glass.uniforms; u.uCol.value.set(...c); u.uHit.value = h; u.uOpen.value = good ? 1 : 0;
        const mt = o.gold || o.mul ? gateMetal.gold : good ? gateMetal.blue : gateMetal.red; if (v.mt !== mt) { v.mt = mt; for (const m of v.metal) m.material = mt; }
        v.sign.say(o.mul ? 'x' + o.mul : (good ? '+' : '') + o.v, 138, '#ffffff', o.mul ? '#3c1296' : o.gold ? '#a85f00' : good ? '#0a5fb0' : '#8d0614'); v.sign.scale.setScalar(1 + (good ? 0.05 : 0.14) * h);
        if (gates < G.GATES && !o.taken && o.d > -6 && o.d < 40) { U.uGate.value[gates].set(o.x0 + 0.06, o.x1 - 0.06, -o.d, 0); U.uGateCol.value[gates++].set(...(o.gold ? [1, 0.6, 0.12] : o.mul ? [0.55, 0.25, 1] : good ? [0.18, 0.62, 1] : [1, 0.12, 0.1]), 1); }
      }
      for (const o of g.crates) { live.add(o.id); const v = props.get(o.id) || build(o), h = hit(o, t); v.position.set(o.x, fall(o), -o.d); v.scale.setScalar(1 + h * 0.05); v.sign.say(o.reward === 'gold' ? '+' + o.amt : String(Math.ceil(o.hp)), 118, '#ffffff', o.reward === 'gold' ? '#a85f00' : '#3a1c08'); if (o.cage) heroes[o.cage].add({ x: o.x, z: -o.d, y: Math.abs(Math.sin(t * 5)) * 0.12, s: 1.05, yaw: Math.PI, arms: 2.6 + Math.sin(t * 9) * 0.3, spread: 0.35 }); file(o.x, -o.d, 1, v.position.y, 0, 1, o.reward === 'gold' ? 6 : 5); }
      for (const o of g.spikes) { live.add(o.id); const v = props.get(o.id) || build(o); v.position.z = -o.d; v.visible = !o.used; v.ball.rotation.y = t * 2; if (!o.used) file(o.x, -o.d, 1.5, 0, 0, 1, 7); }
      let hn = 0; for (const h of g.holes) if (hn < 4 && h.d < 100) U.uHole.value[hn++].set(h.x0, h.x1, -(h.d + h.len), -h.d); U.uHoleN.value = hn;
      if (g.hero) {
        const h = g.hero, act = h.act === undefined ? 0 : Math.max(0, 1 - (t - h.act) / 0.35), won = g.over && g.over.won, step = t * 10;
        heroes[h.kind].add({ x: h.x, y: won ? Math.abs(Math.sin(demo * 8)) * 0.5 : 0, z: -h.d + act * 0.12, s: 1.22, step, stride: g.over ? 0 : 1, arms: won ? 2.7 : h.kind === 'medic' ? 0.5 + act * 2.2 : 1.4, spread: h.kind === 'medic' ? 0.1 : -0.42, pump: h.kind === 'medic' ? 0.8 : 0 }); file(h.x, -h.d, 1.22, 0, Math.sin(step), 1, 0);
      }
      HV.frame(g, dt, demo);
      if (g.finishLine) { const o = g.finishLine; live.add(o.id); const v = props.get(o.id) || build(o); v.position.z = -o.d; }
      for (const id of [...props.keys()]) if (!live.has(id)) drop(id);
      if (!g.over) for (const z of g.zones) z.r ? disc(z.x, z.d, z.r, z.t / z.dur) : strip(z.x0, z.x1, z.t / z.dur);
      if (g.boss && g.boss.type === 'wagon' && g.boss.move === 'shells') for (const z of g.zones) { const k = z.t / z.dur; if (k > 0.35) { const q = (k - 0.35) / 0.65; bolts.add(z.x, 14 * (1 - q) + 0.4, -z.d - 3 * (1 - q), 0.42, 0.42, 0.42, 0, 0, 0, COL.iron, 1); glows.add(z.x, 14 * (1 - q) + 1.1, -z.d - 3.4 * (1 - q), 0.3, 0.7, 0.3, 0, 0, 0, COL.flash, 1.6); } }
      mz += (fire - mz) * Math.min(1, dt * 30);
    } else {
      U.uHoleN.value = 0; mz = 0; if (star) { if (mode === 'hall') HV.stand(star.id, star.lv, { yaw: star.yaw, cast: star.cast, lock: star.lock, proud: 1 }, demo, dt); else HV.stand(star.id, star.lv, { walk: 1, z: -5.4 }, demo, dt); }
      if (mode !== 'hall') for (let i = 0; i < 14; i++) { const a = i * 2.39996, q = star ? 0.62 * Math.sqrt(i + 5) : 0.62 * Math.sqrt(i), x = Math.cos(a) * q, z = -Math.sin(a) * q - 5.4, step = demo * 9 + i; blues.add({ x, z, step, stride: 1, arms: 1.4, spread: -0.42 }); file(x, z, 1, 0, Math.sin(step), 1, 0); }
      if (mode !== 'hall') for (let i = 0; i < 26; i++) { const x = (i % 7 - 3) * 1.15 + Math.sin(i * 7) * 0.3, z = -17 - Math.floor(i / 7) * 1.7 - Math.sin(i * 5) * 0.4, s = i === 24 ? 2.1 : 1, step = demo * 8 + i * 2; reds.add({ x, z, yaw: Math.PI, step, stride: 1, arms: 1.1, pump: 0.7, spread: 0.18, lean: -0.1, s }); file(x, z, s, 0, Math.sin(step), -1, 1); }
    }
    U.uGateN.value = gates; U.uBossN.value = bossN; for (let i = mark; i < marks.length; i++) marks[i].visible = false; gridTex.needsUpdate = true;

    const back = g && !g.over ? Sim.SPEED : 0;
    for (let i = dolls.length - 1; i >= 0; i--) {
      const o = dolls[i]; o.t += dt; o.vy -= 17 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.d += (o.vd - back) * dt; o.r += o.w * dt; if (o.y < 0 && o.vy < 0) { o.y = 0; o.vy *= -0.3; o.vx *= 0.5; o.vd *= 0.5; o.w *= 0.4; }
      const s = o.s * Math.min(1, (0.95 - o.t) / 0.25); if (s <= 0) { dolls.splice(i, 1); continue; } (o.kind === 'blue' ? paleB : o.kind === 'crab' ? crabs : pale).add({ x: o.x, y: o.y + 0.5 * o.s, z: -o.d, s, yaw: o.yaw, lean: o.r, arms: 2.2, spread: 0.9, step: 1, stride: 1 }); file(o.x, -o.d, s, o.y, 0.8, 1, 3);
    }
    for (let i = chips.length - 1; i >= 0; i--) { const o = chips[i]; o.t += dt; if (o.t > o.life) { chips.splice(i, 1); continue; } o.vy -= (o.g === undefined ? 14 : o.g) * dt; o.x += o.vx * dt; o.y = Math.max(0.05, o.y + o.vy * dt); o.d += (o.vd - back) * dt; const s = o.s * (1 - o.t / o.life); (o.hot ? bolts : bits).add(o.x, o.y, -o.d, s, s, s, o.r + o.t * 9, o.r, 0, o.col, o.hot || 1); }
    for (const f of floats) if (f.visible) { f.t += dt; f.position.y += dt * 1.7; f.position.z += back * dt; const k = f.t / 0.8; if (k >= 1) { f.visible = false; continue; } const p = f.size * (k < 0.15 ? 0.5 + k * 4 : 1.1) * 1.25 * (1 + Math.max(0, -f.position.z) * 0.035); f.scale.set(p * 1.33, p * 0.5, 1); f.material.opacity = k > 0.6 ? (1 - k) / 0.4 : 1; }
    for (const f of puffs) if (f.visible) { f.t += dt; const k = f.t / f.life; if (k >= 1) { f.visible = false; continue; } f.position.y += dt * f.up; f.position.z += back * dt; f.scale.setScalar(f.size * (0.45 + 0.9 * Math.sqrt(k))); f.material.opacity = 0.62 * (1 - k); }
    for (let i = booms.length - 1; i >= 0; i--) { const o = booms[i]; o.t += dt; if (o.t < 0) continue; if (o.t > 0.34) { booms.splice(i, 1); continue; } o.d -= back * dt; const k = o.t / 0.34, s = o.k * (0.5 + 2.1 * Math.sqrt(k)); glows.add(o.x, o.y, -o.d, s, s * 0.85, s, 0, 0, 0, COL.flash, 5 * (1 - k) ** 2); glows.add(o.x, o.y, -o.d, s * 0.55, s * 0.5, s * 0.55, 0, 0, 0, COL.white, 7 * (1 - k) ** 3); }
    for (let i = lines.length - 1; i >= 0; i--) { const o = lines[i]; o.t += dt; if (o.t > o.life) { lines.splice(i, 1); continue; } const k = 1 - o.t / o.life; for (let j = 1; j < o.p.length; j++) { const a = o.p[j - 1], b = o.p[j]; seg(a[0], a[1], a[2], b[0], b[1], b[2], o.w * k, o.col, o.k * k); } }
    for (let i = doom.length - 1; i >= 0; i--) {
      const o = doom[i], was = o.t; o.t += dt; o.d -= back * dt; if (o.t > 1.7 || o.d < -9) { doom.splice(i, 1); continue; }
      const q = Math.max(0, o.t), go = Math.min(1, q / 0.85), dry = Math.min(1, Math.max(0, (q - 0.5) / 1.15)), shiver = Math.sin(q * 60 + o.ph) * 0.05 * (1 - go), pose = { x: o.x + shiver, z: -o.d, s: o.s, yaw: o.yaw, lean: 0.14 * Math.min(1, q * 4), step: o.ph, stride: 0.55, arms: 0.9 + 1.7 * Math.min(1, q * 5), spread: 0.35 + o.a * 0.4 };
      if (go < 1) (o.crab ? meltCrabs : melting).add(Object.assign({ go }, pose)); if (!o.crab && q > 0.05 && dry < 1) bones.add(Object.assign({}, pose, { go: dry, x: o.x }));
      if (dry < 0.8) file(o.x, -o.d, o.s * (o.crab ? 1 - go * 0.8 : 1), 0, 0.4, -1, 3);
      if (was < 1.12 && o.t >= 1.12) { ash(o.x, 1.5 * o.s, o.d, 9, o.s); piles.push({ x: o.x, d: o.d, s: o.s, t: 0, r: o.a * 6 }); if (piles.length > 60) piles.shift(); } else if (was < 0.25 && o.t >= 0.25) ash(o.x, 1.6 * o.s, o.d, 2, o.s);
    }
    for (let i = piles.length - 1; i >= 0; i--) { const o = piles[i]; o.t += dt; o.d -= back * dt; if (o.t > 4 || o.d < -9) { piles.splice(i, 1); continue; } const k = Math.min(1, o.t * 3) * Math.min(1, (4 - o.t)); bits.add(o.x, 0.03, -o.d, 0.62 * o.s * k, 0.14 * o.s * k, 0.5 * o.s * k, 0, o.r, 0, COL.ash); }
    hexT += dt; { const on = hexT < HEXLIFE, R = 1 + hexT * 25, fade = on ? Math.min(1, hexT * 9) * Math.min(1, (HEXLIFE - hexT) / 0.4) : 0;
      hexes.forEach((m, i) => { m.visible = on && (!i || tier < 2); if (!m.visible) return; const r = Math.max(0.6, R - i * 1.5), hgt = (5.2 - i * 1.2) * Math.min(1, 0.25 + hexT * 2.4); m.scale.set(r, hgt, r); m.position.set(hexX, hgt / 2 - 0.05, 0.6); m.material.uniforms.uR.value = r; m.material.uniforms.uA.value = fade * (i ? 0.7 : 1); });
      rune.visible = hexT < 1.1; if (rune.visible) { const g0 = g ? g.x : hexX; rune.scale.setScalar(9.5); rune.position.set(g0, 0.05, 0); rune.material.uniforms.uK.value = Math.min(1, hexT * 5); rune.material.uniforms.uA.value = Math.min(1, (1.1 - hexT) / 0.5); }
      const burn = hexT < 2.4 ? Math.min(1, hexT * 8) * Math.min(1, (2.4 - hexT) / 1.1) : 0; U.uHex.value.set(hexX, Math.min(34, R), burn, 0); const dim = hexT < 1.7 ? Math.min(1, hexT * 7) * Math.min(1, (1.7 - hexT) / 0.7) : 0; final.uniforms.uTint.value.set(1.02 - 0.42 * dim, 1 - 0.2 * dim, 0.985 - 0.3 * dim);
      if (on && hexT > 0.05) { lampT = 0; lampP = 5.5 * fade; lampX = hexX; lampD = Math.min(R, 22); U.uLampCol.value.set(0.25, 1, 0.4); lamp.color.setRGB(0.25, 1, 0.4); } }
    ringT += dt; ring.visible = ringT < 0.6; if (ring.visible) { const q = 1 + ringT * 42; ring.scale.set(q, 2.2, q); ring.position.set(ringX, 1.1, 0); ring.material.uniforms.uA.value = 1 - ringT / 0.6; }
    lampT += dt; lampD -= back * dt; const lp = lampT < 0.5 ? lampP * (1 - lampT / 0.5) ** 2 : 0; U.uLamp.value.set(lampX, 1.7, -lampD, lp); lamp.position.set(lampX, 1.9, -lampD); lamp.intensity = lp * 14; if (mode === 'hall') { lamp.position.set(2.6, 4.6, 5); lamp.color.setRGB(1, 0.94, 0.86); lamp.intensity = U.uNight.value ? 95 : 30; }
    if (g) { let front = 0; for (const m of g.men) front = Math.max(front, m.d); U.uMuzzle.value.set(g.x, 1.4 + Math.sqrt(g.men.length) * 0.34, -front - 1.4, mz * Math.min(0.75, 0.12 + g.men.length * 0.02)); muzzle.position.set(g.x, 1.6, -front - 1.2); muzzle.intensity = mz * 5; } else { U.uMuzzle.value.w = 0; muzzle.intensity = 0; }
    for (const q of troupes) q.end(); for (const q of swarms) q.end();

    camX += ((g ? g.x * 0.62 : Math.sin(demo * 0.3) * 0.6) - camX) * Math.min(1, dt * 6); shake = Math.max(0, shake - dt * 1.6); const j = calm ? 0 : shake * shake * 1.1, wide = cam.aspect > 0.8;
    tilt += (HV.mood.up - tilt) * Math.min(1, dt * 3);
    if (mode === 'hall') { cam.position.set(0, 3, wide ? 8.8 : 7.9); cam.lookAt(0, 0.92, 0); } else if (mode === 'home') { cam.position.set(camX, 6.0, 9.4); cam.lookAt(camX * 0.6, wide ? 1.5 : 2.3, -9); } else { const boss = g && g.boss && g.boss.on && !g.over; lift += ((boss ? 1 : 0) - lift) * Math.min(1, dt * 1.5); cam.position.set(camX + (Math.random() - 0.5) * j, 10.4 - lift * 1.2 - tilt * 1.1 + (Math.random() - 0.5) * j, 9.6 + lift * 0.9 + tilt * 1.4); cam.lookAt(camX * 0.86, lift * 1.7 + tilt * 1.3, -8.2 - lift * 1.2); }
    dome.position.copy(cam.position); render(); tune(dt);
  }
  let lift = 0;

  /* ---------- high dynamic range picture, glow, film curve ---------- */
  const post = new T.Scene(), quad = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), null), pcam = new T.Camera(); quad.frustumCulled = false; post.add(quad);
  const pass = (f, u) => new T.ShaderMaterial({ vertexShader: G.QUAD_V, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false }), px = () => ({ value: new T.Vector2() });
  const bright = pass(G.BRIGHT_F, { tA: { value: null }, uPx: px() }), blur = pass(G.BLUR_F, { tA: { value: null }, uPx: px() }), final = pass(G.FINAL_F, { tA: { value: null }, tB: { value: null }, tC: { value: null }, uBloom: { value: 1 }, uExp: { value: 0.8 }, uTint: { value: new T.Vector3(1.02, 1, 0.985) } });
  let main = null, half = [];
  const rt = (w, h, s, d) => new T.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type: hdr ? T.HalfFloatType : T.UnsignedByteType, samples: s, depthBuffer: d, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false });
  function blit(m, to) { quad.material = m; gl.setRenderTarget(to); gl.render(post, pcam); }
  function render() {
    const Q0 = TIERS[tier]; gl.setRenderTarget(main); gl.clear(); gl.render(scene, cam);
    if (Q0.bloom && hdr) {
      bright.uniforms.tA.value = main.texture; bright.uniforms.uPx.value.set(1 / main.width, 1 / main.height); blit(bright, half[0]);
      const go = (a, b, k) => { blur.uniforms.tA.value = a.texture; blur.uniforms.uPx.value.set(k / a.width, 0); blit(blur, b); blur.uniforms.tA.value = b.texture; blur.uniforms.uPx.value.set(0, k / b.height); };
      go(half[0], half[1], 1); blit(blur, half[0]); go(half[0], half[2], 1); blit(blur, half[3]); go(half[3], half[2], 1.6); blit(blur, half[3]);
      final.uniforms.tB.value = half[0].texture; final.uniforms.tC.value = half[3].texture; final.uniforms.uBloom.value = 1;
    } else final.uniforms.uBloom.value = 0;
    final.uniforms.tA.value = main.texture; blit(final, null);
  }

  /* ---------- size and automatic quality ---------- */
  function resize() {
    const Q0 = TIERS[tier], w = innerWidth, h = innerHeight, d = Math.min(window.devicePixelRatio || 1, Q0.dpr); gl.setPixelRatio(d); gl.setSize(w, h, false); const W = Math.floor(w * d), H = Math.floor(h * d);
    if (main) for (const r of [main, ...half]) r.dispose(); main = rt(W, H, Q0.msaa, true); half = [rt(W / 4, H / 4, 0, false), rt(W / 4, H / 4, 0, false), rt(W / 8, H / 8, 0, false), rt(W / 8, H / 8, 0, false)];
    cam.aspect = w / h; cam.fov = cam.aspect < 0.8 ? 64 : 50; cam.updateProjectionMatrix();
  }
  function setTier(n) {
    tier = n; const q = TIERS[n], d = { STEPS: q.steps, PARTS: q.parts }; if (q.mirror) d.REFLECT = 1; if (q.lamp) d.LAMP = 1; roadMat.defines = d; roadMat.needsUpdate = true;
    sun.castShadow = q.shadow > 0; if (q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } resize(); seen = slow = 0; warm = 1.5;
  }
  function tune(dt) {
    if (!auto || dt <= 0 || hexT < HEXLIFE) return; if (warm > 0) { warm -= dt; return; } seen += dt; if (dt > 1 / 46) slow += dt;
    if (seen > 1.8) { if (slow / seen > 0.4 && tier < 3) { setTier(tier + 1); if (window.View.onTier) window.View.onTier(tier); } else seen = slow = 0; }
  }
  addEventListener('resize', resize); setTier(0); warm = 3; mood(false);
  // Build one of every prop up front and keep it, so no shader has to compile in the middle of a fight.
  [{ t: 'gate', x0: 0, x1: 4 }, { t: 'crate', x: 0, reward: 'gun' }, { t: 'crate', x: 0, reward: 'gold', amt: 1 }, { t: 'crate', x: 0, reward: 'hero', cage: 'medic' }, { t: 'finish' }, { t: 'spike', x: 0 }].forEach((o, i) => { const g = build(Object.assign({ id: 'keep' + i }, o)); props.delete('keep' + i); if (g.sign) g.sign.say('0', 90, '#fff', '#000'); g.visible = false; });
  gl.setRenderTarget(main); gl.compile(scene, cam); gl.setRenderTarget(null);
  Promise.all(pending).then(() => { warm = Math.max(warm, 1); });
  const V = new T.Vector3(); function project(x, y, d) { V.set(x, y, -d).project(cam); return [(V.x + 1) / 2 * innerWidth, (1 - V.y) / 2 * innerHeight]; }
  window.View = { HV, set star(v) { star = v; if (v) HV.want(v.id); }, get star() { return star; }, again: render, scene, cam, sun, lamp, setScene, draw, effect, mood, clear, project, gl, ready: Promise.all(pending), TIERS, get tier() { return tier; }, setQuality(q, from) { if (q === 'auto') { auto = true; setTier(from || 0); } else { auto = false; setTier(q); } } };
})();
