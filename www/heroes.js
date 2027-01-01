/* The twelve heroes: who they are, when they join, what levelling costs, and the rules of every
   power and signature move. No drawing here. Runs in the page, in the play-testing worker and in Node.
   (The caged medic, sniper and guardian in sim.js are rescued helpers, not these.)
   g is a Sim.Game; g.champ is the hero marching with the squad. L grows with the hero's level. */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, pc = v => Math.round(v * 100) + '%', hyp = Math.hypot;
  const MAX = 10, EVERY = 10, HALF = 4.5;
  const gain = lv => 1 + 0.12 * (lv - 1);

  /* ---------- who they are. text() is the power at a level, in the words the player reads ---------- */
  const LIST = [
    { id: 'thor', name: 'Thor', from: 'Norse', title: 'God of thunder', hue: '#4fc4ff', power: 'Mjolnir', text: l => `Throws his hammer. Lightning jumps to ${2 + Math.floor(l / 3)} more raiders.`, sig: 'Thunderstorm', big: 'The sky turns black and a bolt strikes every raider ahead.' },
    { id: 'anubis', name: 'Anubis', from: 'Egyptian', title: 'Guardian of the dead', hue: '#35f0c8', power: 'Weigher of souls', text: l => `Every ${need(l)} defeats, a fallen trooper comes back.`, sig: 'Army of the dead', big: 'Jackal warriors rise and charge up the bridge. Your fallen return with them.' },
    { id: 'medusa', name: 'Medusa', from: 'Greek', title: 'The Gorgon', hue: '#8cff4a', power: 'Petrify', text: l => `Her gaze turns a group of raiders to stone for ${(2.6 + l * 0.14).toFixed(1)} seconds.`, sig: 'Gorgon’s glare', big: 'Everyone ahead turns to stone, then shatters.' },
    { id: 'raven', name: 'Raven', from: 'Tlingit and Haida', title: 'Bringer of daylight', hue: '#ffc23c', power: 'Trickster', text: l => `Ravens swoop on raiders and steal coins. Stronger by ${pc(gain(l) - 1)}.`, sig: 'Box of daylight', big: 'Raven opens the box. Raiders are blinded and pay three times the coins.' },
    { id: 'freya', name: 'Freya', from: 'Norse', title: 'Queen of the Valkyries', hue: '#ff8ac4', power: 'Chosen of the slain', text: l => `Each fallen trooper has a ${pc(0.2 + 0.025 * l)} chance to rise again.`, sig: 'Ride of the Valkyries', big: 'Five Valkyries sweep the bridge and bring back half of your fallen.' },
    { id: 'sekhmet', name: 'Sekhmet', from: 'Egyptian', title: 'Lioness of war', hue: '#ff6a2a', power: 'Bloodrage', text: l => `Defeats build rage, up to ${pc(0.3 + 0.03 * l)} faster fire.`, sig: 'Breath of the desert', big: 'Sweeps the bridge with fire, then your squad fights in full rage.' },
    { id: 'gluskabe', name: 'Gluskabe', from: 'Penobscot', title: 'The great transformer', hue: '#9af4ff', power: 'Giant’s bow', text: l => `A giant arrow goes through a whole lane of raiders. Stronger by ${pc(gain(l) - 1)}.`, sig: 'Wind Eagle', big: 'The great eagle beats its wings and blows raiders off the bridge.' },
    { id: 'athena', name: 'Athena', from: 'Greek', title: 'Goddess of strategy', hue: '#ffe08a', power: 'Aegis', text: l => `Adds a shield every 3 seconds, up to ${4 + l}.`, sig: 'Golden phalanx', big: 'A wall of golden shields. Nothing can hurt your squad for 8 seconds.' },
    { id: 'odin', name: 'Odin', from: 'Norse', title: 'The Allfather', hue: '#6ad8ff', power: 'Huginn and Muninn', text: l => `His ravens mark the toughest raiders. Marked raiders take ${pc(0.8 * gain(l))} more damage.`, sig: 'Gungnir', big: 'His spear falls from the sky. The hardest single hit in the game.' },
    { id: 'skywoman', name: 'Sky Woman', from: 'Haudenosaunee', title: 'She who fell from the sky', hue: '#8ff0a0', power: 'New growth', text: l => `A new trooper joins every ${(5 / gain(l)).toFixed(1)} seconds.`, sig: 'Great Turtle', big: 'The turtle’s shell covers your squad, and the squad grows.' },
    { id: 'poseidon', name: 'Poseidon', from: 'Greek', title: 'God of the sea', hue: '#38e8ff', power: 'Geyser', text: l => `The sea bursts up under raiders and throws them back. Stronger by ${pc(gain(l) - 1)}.`, sig: 'Tidal wave', big: 'A giant wave sweeps the whole bridge clean.' },
    { id: 'ra', name: 'Ra', from: 'Egyptian', title: 'The sun itself', hue: '#ffb020', power: 'Sunbeam', text: l => `A beam of sunlight never stops burning. Stronger by ${pc(gain(l) - 1)}.`, sig: 'High noon', big: 'The sun comes down and burns a path up the bridge.' }
  ];
  const need = l => Math.max(5, Math.round(12 / gain(l)));
  LIST.forEach((h, i) => { h.i = i; h.at = i * EVERY + 1; h.start = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5][i]; });
  const byId = id => LIST.find(h => h.id === id) || LIST[0];
  const count = level => clamp(1 + Math.floor((level - 1) / EVERY), 1, LIST.length);     // how many have joined by this level
  const price = lv => Math.round(400 * Math.pow(1.5, lv - 1) / 10) * 10;
  const levelOf = (lv, id) => clamp(Math.max((lv && lv[id]) || 1, byId(id).start), 1, MAX);

  /* ---------- shared pieces ---------- */
  const say = (g, k, o) => g.emit('god', Object.assign({ k, id: g.champ.id }, o));
  const ahead = (g, far = 36, from = 0.5) => g.foes.filter(f => !f.dead && f.d > from && f.d < far && (f.kind !== 'boss' || f.on));
  const nearest = (g, far, from) => { let b = null, bc = 1e9; for (const f of ahead(g, far, from)) { const c = f.d + Math.abs(f.x - g.x) * 0.6; if (c < bc) { bc = c; b = f; } } return b; };
  function crowd(g, r, far, from) { const A = ahead(g, far, from); let b = null, bn = -1; for (const f of A) { let n = 0; for (const q of A) if (hyp(q.x - f.x, q.d - f.d) < r) n++; n -= f.d * 0.04; if (n > bn) { bn = n; b = f; } } return b; }
  function hurt(g, f, dmg, how, dir) {
    if (f.dead) return; f.hit = g.t; f.hp -= dmg * (f.stone > g.t ? 1.6 : 1) * (f.mark || 1); if (f.hp > 0.001) return;
    f.how = how; f.dir = dir; const s = g.sig; if (s && s.big) g.reaping = s; g.killFoe(f, true); g.reaping = null;
  }
  function daze(g, f, s) { if (f.kind !== 'boss' || f.dead) return; f.stun = Math.max(f.stun || 0, s); f.swing = 0; f.cool = Math.max(f.cool || 0, 0.4); g.zones.length = 0; }
  function back(g, n) { n = Math.min(n, g.fallen); if (n > 0) { g.fallen -= n; g.addMen(n); } return n; }
  const boss = g => g.boss && g.boss.on && !g.boss.dead ? g.boss : null;
  // things in flight: a hammer that seeks its target, an arrow that goes through a lane
  function fly(g, dt) {
    for (let i = g.flying.length - 1; i >= 0; i--) {
      const o = g.flying[i]; o.t += dt;
      if (o.kind === 'hammer') {
        if (o.t < o.dur) continue; g.flying.splice(i, 1); const f = o.f; if (f.dead) continue;
        const arcs = []; let from = f, left = o.jumps; const hitList = [f]; const A = ahead(g, 40);
        while (left-- > 0) { let b = null, bd = 4.2; for (const q of A) if (!q.dead && !hitList.includes(q)) { const d = hyp(q.x - from.x, q.d - from.d); if (d < bd) { bd = d; b = q; } } if (!b) break; arcs.push([from.x, from.d, b.x, b.d]); hitList.push(b); from = b; }
        say(g, 'shock', { x: f.x, d: f.d, arcs }); hitList.forEach((q, n) => hurt(g, q, n ? o.dmg * 0.45 : o.dmg, 'shock'));
      } else {                                                               // arrow
        const d0 = o.d; o.d += 44 * dt; for (const f of ahead(g, 60)) if (!o.done[f.id] && f.d > d0 - 0.5 && f.d < o.d + 0.5 && Math.abs(f.x - o.x) < 0.75 + f.size * 0.3) { o.done[f.id] = 1; hurt(g, f, o.dmg, 'pierce'); }
        if (o.d > 42) g.flying.splice(i, 1);
      }
    }
  }

  /* ---------- powers: what each hero keeps doing by themselves ---------- */
  const POWER = {
    thor(g, c, dt) { if ((c.cd -= dt) > 0) return; const f = nearest(g, 27, 2); if (!f) { c.cd = 0.15; return; } c.cd = 2.6; c.act = g.t; g.flying.push({ kind: 'hammer', f, t: 0, dur: 0.16 + f.d / 46, dmg: g.dps * 0.62 * c.L, jumps: 2 + Math.floor(c.lv / 3), x0: c.x, d0: c.d }); say(g, 'throw', { x: f.x, d: f.d }); },
    anubis() {},
    medusa(g, c, dt) { if ((c.cd -= dt) > 0) return; const f = crowd(g, 2.2, 24, 3); if (!f || f.kind === 'boss' && ahead(g, 24, 3).length < 2) { c.cd = 0.2; return; } c.cd = 3.2; c.act = g.t; const hold = 2.6 + c.lv * 0.14; for (const q of ahead(g, 30)) if (q.kind !== 'boss' && hyp(q.x - f.x, q.d - f.d) < 2.2) q.stone = g.t + hold; say(g, 'gaze', { x: f.x, d: f.d }); },
    raven(g, c, dt) { if ((c.cd -= dt) > 0) return; const f = nearest(g, 24, 3); if (!f) { c.cd = 0.2; return; } c.cd = 2.6; c.act = g.t; say(g, 'swoop', { x: f.x, d: f.d }); hurt(g, f, g.dps * 0.5 * c.L, 'pierce'); g.bank((g.bonus ? 25 * g.mult : g.purse * 0.0035) * c.L, f.x, f.d, 2.4); for (const q of ahead(g, 30)) if (q !== f && hyp(q.x - f.x, q.d - f.d) < 1.5) hurt(g, q, g.dps * 0.25 * c.L, 'pierce'); },
    freya(g, c, dt) { for (let i = c.rise.length - 1; i >= 0; i--) if ((c.rise[i].t -= dt) <= 0) { const q = c.rise.splice(i, 1)[0]; if (back(g, 1)) { c.act = g.t; say(g, 'rise', { x: q.x, d: q.d }); } } },
    sekhmet(g, c, dt) { c.rage = Math.max(0, c.rage - dt * 0.045); if (c.full > g.t) c.rage = 1; g.fury = c.rage * (0.3 + 0.03 * c.lv); },
    gluskabe(g, c, dt) { if ((c.cd -= dt) > 0) return; const f = crowd(g, 1.3, 32, 3); if (!f) { c.cd = 0.15; return; } c.cd = 2.6; c.act = g.t; g.flying.push({ kind: 'arrow', x: f.x, d: 0.8, t: 0, dmg: g.dps * 0.29 * c.L, done: {} }); say(g, 'arrow', { x: f.x, d: f.d }); },
    athena(g, c, dt) { if (g.bonus || (c.cd -= dt) > 0) return; c.cd = 3; if (g.armor < 4 + c.lv + g.kit.armor * 2) { g.armor++; c.act = g.t; say(g, 'aegis', { x: g.x, d: 0 }); } },
    odin(g, c) { const A = ahead(g, 32).sort((a, b) => b.hp - a.hp); c.marks = c.marks.filter(f => !f.dead && f.d > 0.3); for (const f of A) { if (c.marks.length >= 3) break; if (!f.mark) { f.mark = 1 + (f.kind === 'boss' ? 0.35 : 0.8) * c.L; c.marks.push(f); c.act = g.t; say(g, 'mark', { x: f.x, d: f.d }); } } },
    skywoman(g, c, dt) { if (g.bonus || (c.cd -= dt) > 0) return; c.cd = 5 / c.L; const n = g.men.length; g.addMen(1); if (g.men.length > n) { c.act = g.t; say(g, 'bloom', { x: g.x, d: 0 }); } },
    poseidon(g, c, dt) { if ((c.cd -= dt) > 0) return; const f = crowd(g, 1.7, 25, 3); if (!f) { c.cd = 0.15; return; } c.cd = 2.7; c.act = g.t; say(g, 'geyser', { x: f.x, d: f.d }); for (const q of ahead(g, 30)) if (hyp(q.x - f.x, q.d - f.d) < 1.8) { hurt(g, q, g.dps * 0.36 * c.L, 'water'); if (!q.dead && q.kind !== 'boss') q.d += 2.2; } },
    ra(g, c, dt) { const f = c.at && !c.at.dead && c.at.d > 1 && c.at.d < 30 ? c.at : nearest(g, 28, 1.5); c.at = f; c.beam = f ? { x: f.x, d: f.d, s: f.size } : null; if (!f) return; c.act = g.t; hurt(g, f, g.dps * 0.2 * c.L * dt, 'sun'); for (const q of ahead(g, 30)) if (q !== f && hyp(q.x - f.x, q.d - f.d) < 1.1) hurt(g, q, g.dps * 0.08 * c.L * dt, 'sun'); }
  };

  /* ---------- signature moves, once a level. s.t is the time since the move began ---------- */
  const all = (g, far, f, from = -3) => { for (const q of g.foes.slice()) if (!q.dead && q.d > from && q.d < far && (q.kind !== 'boss' || q.on)) f(q); };
  // a line that runs up the bridge and touches everyone once
  const front = (g, s, upto, f) => all(g, upto, q => { if (!s.done[q.id]) { s.done[q.id] = 1; f(q); } });
  const big = (g, s, q, k, b, how, dir) => hurt(g, q, g.dps0 * g.champ.L * (q.kind === 'boss' ? b : k), how, dir);
  const SIG = {
    thor: { dur: 2.6, go(g, s) { while (s.n < 26 && s.t > 0.45 + s.n * 0.075) { s.n++; const A = ahead(g, 42, -2).filter(f => !s.done[f.id] || f.kind === 'boss'), b = boss(g); let f = s.n % 3 === 0 && b ? b : A.filter(q => q.kind !== 'boss').sort((a, c) => a.d - c.d)[0] || b; if (f) { s.done[f.id] = 1; say(g, 'bolt', { x: f.x, d: f.d, big: f.kind === 'boss' }); big(g, s, f, 1.3, 0.35, 'shock'); for (const q of ahead(g, 44, -2)) if (q !== f && q.kind !== 'boss' && hyp(q.x - f.x, q.d - f.d) < 1.3) { s.done[q.id] = 1; big(g, s, q, 1.3, 0, 'shock'); } } else say(g, 'bolt', { x: (g.r() * 2 - 1) * 4, d: 6 + g.r() * 26 }); } } },
    anubis: {
      dur: 4.2, start(g, s) { const n = 14 + g.champ.lv; s.pack = Array.from({ length: n }, (_, i) => ({ x: clamp(g.x + (i % 7 - 3) * 1.2, -4.1, 4.1), d: -1.5 - Math.floor(i / 7) * 1.3, v: 10.5 + g.r() * 2.5, hits: 3, ph: g.r() * 6 })); g.pack = s.pack; },
      go(g, s, dt) {
        if (!s.n && s.t > 0.5) { s.n = 1; const k = back(g, 5 + g.champ.lv * 2); if (k) say(g, 'return', { n: k, x: g.x, d: 0 }); }
        for (const w of s.pack) { if (!w.hits || s.t < 0.55) continue; w.d += w.v * dt; let b = null, bd = 9; for (const f of ahead(g, 46, -3)) { const d = Math.abs(f.d - w.d); if (d < bd && f.d > w.d - 0.6 && !f.taken) { bd = d; b = f; } } if (b) { w.x += clamp(b.x - w.x, -7 * dt, 7 * dt); if (Math.abs(b.d - w.d) < 0.7 + b.size * 0.15 && Math.abs(b.x - w.x) < 0.6 + b.size * 0.3) { w.hits--; say(g, 'slash', { x: b.x, d: b.d }); big(g, s, b, 1.2, 0.2, 'soul'); if (b.kind === 'boss') w.hits = 0; } } if (w.d > 44) w.hits = 0; }
      }, end(g) { g.pack = null; }
    },
    medusa: {
      dur: 4.6, start(g, s) { g.lobs.length = 0; }, go(g, s) {
        if (s.t < 0.35) return; front(g, s, (s.t - 0.35) * 42, q => { if (q.kind === 'boss') { daze(g, q, 3.6); big(g, s, q, 0, 1.2, 'stone'); } else q.stone = g.t + 6; say(g, 'stone', { x: q.x, d: q.d, size: q.size }); });
        if (!s.n && s.t > 3.6) { s.n = 1; say(g, 'shatter', {}); all(g, 50, q => { if (q.stone > g.t || q.kind === 'boss') big(g, s, q, 1.5, 1.6, 'stone'); }); }
      }
    },
    raven: {
      dur: 3.2, start(g) { g.lobs.length = 0; }, go(g, s) { if (s.n || s.t < 1) return; s.n = 1; g.rich = g.t + 10; say(g, 'dawn', {}); all(g, 48, q => { q.blind = g.t + 6.5; if (q.kind === 'boss') daze(g, q, 3); big(g, s, q, 0.9, 2.2, 'sun'); }); }
    },
    freya: {
      dur: 2.9, start(g, s) { s.lanes = [-3.6, -1.8, 0, 1.8, 3.6].map((x, i) => ({ x, off: [0.28, 0.12, 0, 0.12, 0.28][i], d: -9 })); g.riders = s.lanes; },
      go(g, s) { for (const l of s.lanes) { const t = s.t - 0.35 - l.off; if (t < 0) continue; l.d = -9 + t * 26; for (const f of ahead(g, 50, -4)) { const k = f.id + '_' + (f.kind === 'boss' ? l.x : 0); if (!s.done[k] && f.d < l.d + 0.5 && Math.abs(f.x - l.x) < 1 + f.size * 0.3) { s.done[k] = 1; say(g, 'slash', { x: f.x, d: f.d }); big(g, s, f, 1.3, 0.75, 'sun'); } } } if (!s.n && s.t > 1) { s.n = 1; const k = back(g, Math.max(4, Math.ceil(g.fallen / 2))); if (k) say(g, 'return', { n: k, x: g.x, d: 0 }); } }, end(g) { g.riders = null; }
    },
    sekhmet: {
      dur: 2.9, go(g, s, dt) {
        if (s.t < 0.5) return; if (!s.n) { s.n = 1; g.champ.full = g.t + 11; } const u = clamp((s.t - 0.5) / 2.1, 0, 1); s.aim = Math.sin(u * Math.PI * 2 + 0.4) * 0.3; if (u >= 1) { if (s.n < 2) { s.n = 2; all(g, 34, q => { if (q.kind !== 'boss') big(g, s, q, 0.9, 0, 'fire'); }); } return; }
        const reach = Math.min(34, (s.t - 0.5) * 70); all(g, reach, q => { if (Math.abs(q.x - g.x - s.aim * q.d * 0.55) < 1.3 + q.d * 0.1) big(g, s, q, dt * 4.5, dt * 2.1, 'fire'); }, 0);
      }
    },
    gluskabe: { dur: 3, start(g) { g.lobs.length = 0; }, go(g, s) { while (s.n < 3 && s.t > 0.6 + s.n * 0.65) { const k = s.n++; say(g, 'gust', { n: k }); g.lobs.length = 0; all(g, 46, q => { if (q.kind === 'boss') { daze(g, q, 2.4); big(g, s, q, 0, 1.05, 'fling'); } else { const dir = q.x + (k - 1) * 0.8 < 0 ? -1 : 1; big(g, s, q, 0.55, 0, 'fling', dir); if (!q.dead) { q.d += 7; q.x = clamp(q.x + dir * 1.5, -4.2, 4.2); } } }); } } },
    athena: {
      dur: 8, start(g, s) { g.safe = Math.max(g.safe, g.t + 8); g.lobs.length = 0; g.wall = { d: 0, t: 0 }; }, go(g, s, dt) {
        const w = g.wall, r = g.rad; w.t = s.t; w.d = r + 1.5 + Math.min(1, s.t) * 0.6; all(g, w.d + 0.9, q => { if (q.kind === 'boss') return; if (!s.done[q.id] || g.t > s.done[q.id]) { s.done[q.id] = g.t + 0.5; say(g, 'clang', { x: q.x, d: q.d }); big(g, s, q, 0.8, 0, 'shock'); if (!q.dead) q.d += 4; } }, -1);
        while (s.n < 6 && s.t > 1 + s.n * 1.1) { s.n++; const b = boss(g); say(g, 'volley', { boss: !!b }); all(g, 30, q => big(g, s, q, 0.3, 0.55, 'pierce')); }
      }, end(g) { g.wall = null; }
    },
    odin: {
      dur: 2.8, start(g, s) { const f = boss(g) || crowd(g, 4, 30, 4); s.x = f ? clamp(f.x, -3, 3) : 0; s.d = f ? f.d : 16; s.f = f; say(g, 'call', { x: s.x, d: s.d }); },
      go(g, s) { if (s.f && !s.f.dead && s.t < 0.9) { s.x = clamp(s.f.x, -3.4, 3.4); s.d = s.f.d; } if (s.t < 0.95) return; if (!s.n) { s.n = 1; say(g, 'gungnir', { x: s.x, d: s.d }); const b = boss(g); if (b) { daze(g, b, 3.2); big(g, s, b, 0, 4.6, 'sun'); } } front(g, s, 60, q => { if (q.kind !== 'boss' && hyp(q.x - s.x, q.d - s.d) < (s.t - 0.95) * 34) big(g, s, q, 1.5, 0, 'shock'); else s.done[q.id] = 0; }); }
    },
    skywoman: {
      dur: 6.5, start(g, s) { g.safe = Math.max(g.safe, g.t + 6.5); g.lobs.length = 0; }, go(g, s, dt) {
        if (!s.n && s.t > 0.7) { s.n = 1; const n = g.men.length; g.addMen(6 + Math.ceil(n * 0.3)); say(g, 'return', { n: g.men.length - n, x: g.x, d: 0 }); }
        if (s.t > 0.5) { const b = boss(g); if (b) big(g, s, b, 0, dt * 0.3, 'sun'); all(g, g.rad + 2.6, q => { if (q.kind !== 'boss') { if (!(s.done[q.id] > g.t)) { s.done[q.id] = g.t + 0.6; say(g, 'clang', { x: q.x, d: q.d }); big(g, s, q, 0.7, 0, 'bloom'); } if (!q.dead) q.d += 5; } }, -1); }
      }
    },
    poseidon: { dur: 3.9, start(g, s) { g.tide = { d: -12 }; g.lobs.length = 0; }, go(g, s, dt) { const w = g.tide; w.d = -12 + Math.max(0, s.t - 0.5) * 17; g.lobs.length = 0; front(g, s, w.d, q => { if (q.kind === 'boss') daze(g, q, 2.8); big(g, s, q, 1.5, 3.1, 'water', q.x < 0 ? -1 : 1); }); all(g, w.d, q => { if (q.kind !== 'boss') q.d = Math.max(q.d, w.d); }, -2); }, end(g) { g.tide = null; } },
    ra: { dur: 3.4, start(g, s) { g.noon = { d: 2 }; }, go(g, s, dt) { const w = g.noon, u = clamp((s.t - 0.9) / 1.8, 0, 1); w.on = s.t > 0.9 && u < 1; w.d = 2 + u * 40; if (!w.on) return; front(g, s, w.d + 1, q => { if (q.kind !== 'boss') big(g, s, q, 1.7, 0, 'sun'); }); const b = boss(g); if (b && w.d > b.d - 3) { big(g, s, b, 0, dt * 4.3, 'sun'); if (!s.n) { s.n = 1; daze(g, b, 2); } } }, end(g) { g.noon = null; } }
  };

  /* ---------- called by the game ---------- */
  function join(g, pick) { const h = byId(pick.id), lv = clamp(pick.lv || 1, 1, MAX); g.champ = { id: h.id, lv, L: gain(lv), x: 0, d: 0, cd: 1.6, act: -9, ready: true, marks: [], rise: [], rage: 0, full: -1, kills: 0, cast: -99 }; }
  function step(g, dt) {
    const c = g.champ; c.x = g.x; if (g.flying.length) fly(g, dt); if (g.over) return;
    if (g.sig) { const s = g.sig, S = SIG[c.id]; s.t += dt; S.go(g, s, dt); if (s.t >= S.dur) { if (S.end) S.end(g); if (s.got) say(g, 'tally', { n: s.sum, kills: s.got }); g.sig = null; } }
    if (!g.sig || c.id === 'sekhmet' || c.id === 'freya' || c.id === 'odin') POWER[c.id](g, c, dt); else { c.beam = null; c.cd = Math.max(c.cd, 0.3); }
  }
  function cast(g) {
    const c = g.champ; if (!c || !c.ready || g.over || g.sig) return false; c.ready = false; c.cast = g.t;
    g.dps0 = g.dps; g.sig = { t: 0, n: 0, done: {}, big: true, sum: 0, got: 0, x: g.x }; const S = SIG[c.id]; g.emit('cast', { id: c.id, x: g.x, dur: S.dur }); if (S.start) S.start(g, g.sig);
    if (g.bonus) { g.pull = g.t + 6; for (const k of g.crates.slice()) if (!k.dead && k.d < 40) g.openCrate(k); }        // in a gold rush it also rakes in the gold
    return true;
  }
  function kill(g, f) {
    const c = g.champ; if (c.id === 'sekhmet') c.rage = Math.min(1, c.rage + 0.09);
    else if (c.id === 'anubis' && g.fallen > 0 && !g.bonus && ++c.kills >= need(c.lv)) { c.kills = 0; if (back(g, 1)) { c.act = g.t; say(g, 'soul', { x: f.x, d: f.d }); } }
  }
  function fall(g, m, why) { const c = g.champ; if (c.id === 'freya' && why !== 'gate' && g.r() < 0.2 + 0.025 * c.lv) c.rise.push({ t: 0.9, x: m.x, d: m.d }); }

  const api = { LIST, MAX, EVERY, gain, byId, count, price, levelOf, need, join, step, cast, kill, fall, hurt, SIG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Heroes = api;
})(this);
