// Renders each hero's portrait (www/gods/<id>.jpg) from the 3D model, in the game's own renderer.
//   node tools/portraits.js [thor anubis ...]        needs Playwright and a Chrome it can drive
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const www = path.join(__dirname, '../www'), Heroes = require('../www/heroes.js'), ids = process.argv.slice(2).length ? process.argv.slice(2) : Heroes.LIST.map(h => h.id), SIZE = 320;
// how close, how far to the side, and how much higher than the head joint to aim
const FRAME = { def: [2.45, 0.42, 0.06], odin: [2.75, 0.4, 0.1], anubis: [2.75, 0.45, 0.16], ra: [3, 0.45, 0.2], sekhmet: [2.85, 0.38, 0.14], medusa: [2.75, 0.35, 0.12], athena: [2.8, 0.5, 0.15], raven: [2.6, 0.4, 0.05], poseidon: [2.75, 0.4, 0.12], gluskabe: [2.6, 0.4, 0.1] };
const srv = http.createServer((q, r) => { const f = path.join(www, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(b || ''); }); }).listen(0);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 2 });
  p.on('pageerror', e => console.log(e.message)); await p.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await p.goto('http://localhost:' + srv.address().port + '/'); await p.evaluate(async () => { await View.ready; View.setQuality(0); });
  for (const id of ids) {
    const url = await p.evaluate(async ({ id, f, hue, SIZE }) => {
      const HV = View.HV, T = THREE, s = View.scene, can = document.getElementById('view'); await HV.load(id); View.star = { id, lv: 6, yaw: Math.PI - f[1] }; const R = View.gl.render; View.gl.render = () => {}; for (let i = 0; i < 40; i++) View.draw(null, 0.05, 'hall'); View.gl.render = R; const r = HV.rigs.get(id), on = []; s.traverse(o => { if (o.visible && (o.isMesh || o.isPoints || o.isSprite) && !r.meshes.includes(o)) { on.push(o); o.visible = false; } });
      const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), g = x.createRadialGradient(128, 104, 10, 128, 128, 180); g.addColorStop(0, hue); g.addColorStop(0.55, '#1b3a66'); g.addColorStop(1, '#0a1730'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; s.background = t;
      const h = r.b.head.getWorldPosition(new T.Vector3()), cam = View.cam; cam.fov = 32; cam.aspect = 1; cam.updateProjectionMatrix(); cam.position.set(h.x + 0.1, h.y + 0.25 + f[2], h.z + f[0]); cam.lookAt(h.x, h.y + f[2], h.z); cam.updateMatrixWorld(); const sun = View.sun.position.clone(); View.sun.position.set(5, 9, 12); View.sun.intensity *= 1.15; View.again(); const out = document.createElement('canvas'); out.width = out.height = SIZE; out.getContext('2d').drawImage(can, 0, 0, SIZE, SIZE); View.sun.position.copy(sun); s.background = null; for (const o of on) o.visible = true; return out.toDataURL('image/jpeg', 0.84);
    }, { id, f: FRAME[id] || FRAME.def, hue: Heroes.byId(id).hue, SIZE });
    const buf = Buffer.from(url.split(',')[1], 'base64'); fs.writeFileSync(path.join(www, 'gods', id + '.jpg'), buf); console.log(id, (buf.length / 1024).toFixed(0) + ' KB');
  }
  await b.close(); srv.close();
})().catch(e => { console.log(e.message); process.exit(1); });
