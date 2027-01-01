/* node tools/sculpt/build.js [name ...]  sculpts heroes into www/gods/. Needs: npm i meshoptimizer */
'use strict';
const fs = require('fs'), path = require('path'), { bake, J } = require('./body.js'), out = path.join(__dirname, '../../www/gods');
const all = fs.readdirSync(__dirname).filter(f => !/^(lib|body|build)\.js$/.test(f) && f.endsWith('.js')).map(f => f.slice(0, -3)), want = process.argv.slice(2);
(async () => { fs.mkdirSync(out, { recursive: true }); for (const n of want.length ? want : all) { const t = Date.now(), { buf, log } = await bake(require('./' + n + '.js')(), J); fs.writeFileSync(path.join(out, n + '.bin'), buf); console.log(n, (buf.length / 1024 | 0) + ' KB', Date.now() - t + ' ms', log); } })();
