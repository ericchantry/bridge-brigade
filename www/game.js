/* Flow, controls, sound and saving. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), KEY = 'bridge-brigade-1', D = Director, H = Heroes;
  const fresh = () => ({ level: 1, bonus: false, round: 1, heat: D.HEAT_START, beaten: 0, tries: 0, coins: 0, best: 0, sound: true, music: true, gfx: 'auto', auto: 0, perks: {}, picks: null, daily: null, kit: {}, hero: 'thor', hlv: {}, met: 0, seen: {}, at: 0 });
  let save = fresh(), db = null, me = null;
  try { save = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}

  // Perks came later than bosses: anyone who had already beaten one gets those picks now.
  const settle = () => { if (save.picks === null || save.picks === undefined) save.picks = Math.floor((save.level - 1) / Sim.CYCLE); if (!save.perks) save.perks = {}; if (!save.hlv) save.hlv = {}; if (H.byId(save.hero).id !== save.hero || H.byId(save.hero).at > save.level) save.hero = 'thor'; };
  settle();

  /* ---------- saving: this phone at once, and the player's own cloud slot when signed in ---------- */
  let queued = false;
  function keep() {
    save.at = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {}
    if (db && !queued) { queued = true; setTimeout(() => { queued = false; db.doc('data/users/' + me + '/save').set(JSON.parse(JSON.stringify(save))).catch(() => {}); }, 400); }
  }
  const stage = s => s.level * 2 + (s.bonus ? -1 : 0);                      // a due bonus comes just before the next level
  (async () => {
    try {
      if (!window.claude || !claude.use) return;
      const [d, u] = await Promise.all([claude.use('db'), claude.use('user')]); if (!d || !u) return;
      me = await u.id(); if (!me) return;
      const snap = await d.doc('data/users/' + me + '/save').get();
      if (snap.exists) {
        const c = Object.assign(fresh(), snap.data()), same = stage(c) === stage(save), ahead = stage(c) > stage(save) || (same && (c.at || 0) > (save.at || 0)) || (same && !c.at && !save.at && c.coins > save.coins);
        const best = Math.max(c.best, save.best);
        if (ahead && !game) { save = Object.assign(c, { sound: save.sound, music: save.music }); settle(); prep(); }
        save.best = best;
      }
      db = d; if (!$('shop').hidden) shop(); else if (!$('home').hidden) home(); else if (!$('hall').hidden) hallDraw(); if (!snap.exists || (save.at || 0) > (snap.data().at || 0)) keep();
    } catch (e) {}
  })();

  /* ---------- the next level is drafted and play-tested in the background ---------- */
  let ready = null, work = null, timer = 0, job = 0, helper = null, dailyReady = null;
  try {
    helper = new Worker('worker.js');
    helper.onmessage = e => { if (e.data.id === job) ready = e.data.best; else if (e.data.id === 'daily' && e.data.done) { dailyReady = e.data.best; dailyLabel(); } };
    helper.onerror = () => { helper = null; if (!game && !ready) prep(); if (!$('daily').hidden && !dailyReady) $('today').onclick(); };
  } catch (e) { helper = null; }
  function prep() {
    clearTimeout(timer); ready = work = null; job++; if (save.bonus) return;
    if (helper) { helper.postMessage({ id: job, level: save.level, heat: save.heat, tries: save.tries }); return; }
    work = D.draft(save.level, save.heat, save.tries);
    const tick = () => { if (!work) return; const n = work.next(); if (n.done) work = null; else { ready = n.value; timer = setTimeout(tick, 40); } };
    timer = setTimeout(tick, 350);
  }
  function takeSpec() {
    clearTimeout(timer);
    if (save.bonus) return Sim.makeBonus(save.round);
    if (!ready) for (const b of D.draft(save.level, save.heat, save.tries)) if (b) { ready = b; break; }
    work = null; return ready.spec;
  }

  /* ---------- sound ---------- */
  let ac = null, out = null, lastShot = 0, lastPop = 0;
  function wake() { if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; } try { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = 0.5; out.connect(ac.destination); Music.attach(ac, ac.destination); } catch (e) { ac = null; } }
  function tone(f0, f1, len, vol, type = 'square', at = 0) {
    if (!ac || !save.sound) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
  }
  let noise = null;
  function hiss(len, vol, f0, f1, at = 0) {                                  // filtered noise: sizzling and rushing air
    if (!ac || !save.sound) return; if (!noise) { noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const a = noise.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
    const t = ac.currentTime + at, s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; q.type = 'bandpass'; q.Q.value = 1.1; q.frequency.setValueAtTime(f0, t); q.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0.0008, t); g.gain.exponentialRampToValueAtTime(vol, t + len * 0.18); g.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(q).connect(g).connect(out); s.start(t); s.stop(t + len + 0.02);
  }
  const tune = (notes, gap, vol = 0.16) => notes.forEach((n, i) => tone(n, n, 0.2, vol, 'triangle', i * gap));
  function hear(e) {
    const now = performance.now();
    if (e.e === 'foeDown') { if (e.hex && e.kind !== 'boss') { if (now - lastPop > 70) { lastPop = now; hiss(0.7, 0.1, 5200, 700, 0.12); tone(150 + Math.random() * 60, 45, 0.4, 0.07, 'sawtooth'); } } else if (e.kind === 'boss') { tone(200, 40, 0.7, 0.4, 'sawtooth'); } else if (now - lastPop > 45) { lastPop = now; tone(330 + Math.random() * 120, 90, 0.1, 0.13); } }
    else if (e.e === 'manDown') tone(260, 80, 0.16, 0.14, 'sawtooth');
    else if (e.e === 'coin') tone(1150 + Math.min(20, game.streak % 15) * 35, 1500, 0.08, 0.09, 'triangle');
    else if (e.e === 'gate') e.v > 0 ? tune(e.mul ? [520, 660, 880, 1320] : [520, 660, 880], 0.06) : tune([300, 220, 150], 0.07);
    else if (e.e === 'crate') { tone(160, 50, 0.25, 0.3, 'sawtooth'); if (e.reward) tune([660, 990], 0.08); }
    else if (e.e === 'smash' || e.e === 'bump') tone(110, 35, 0.3, 0.4, 'sawtooth');
    else if (e.e === 'boom') { tone(150, 30, 0.45, 0.45, 'sawtooth'); buzz(30); }
    else if (e.e === 'blast') {                                             // a growl from below, a wrong chord above, then the hiss
      tone(62, 24, 1.7, 0.55, 'sawtooth'); tone(65.5, 26, 1.7, 0.45, 'sawtooth'); tone(48, 190, 0.5, 0.3, 'square');
      [207, 220, 293, 311, 440].forEach((f, i) => { tone(f, f * 0.94, 1.5, 0.05, 'sine', 0.05 + i * 0.03); tone(f * 1.012, f * 0.9, 1.5, 0.04, 'triangle', 0.08 + i * 0.03); }); hiss(1.5, 0.22, 900, 4200, 0.08); buzz([30, 30, 60, 30, 120]);
    }
    else if (e.e === 'charged') tune([660, 880, 1100], 0.07, 0.12);
    else if (e.e === 'block') tone(1400, 900, 0.07, 0.1, 'triangle');
    else if (e.e === 'warn') { tone(480, 480, 0.12, 0.16); tone(480, 480, 0.12, 0.16, 'square', 0.18); }
    else if (e.e === 'open') tune([500, 750, 1000], 0.05, 0.13);
    else if (e.e === 'throw') tone(700, 1100, 0.12, 0.05, 'triangle');
    else if (e.e === 'thud') tone(180, 70, 0.1, 0.14, 'triangle');
    else if (e.e === 'supply') tune([440, 550], 0.07, 0.12);
    else if (e.e === 'cast') { hiss(0.5, 0.25, 300, 3200); CRY[e.id](); buzz([40, 30, 80]); }
    else if (e.e === 'god') { if (DEED[e.k]) DEED[e.k](); }
    else if (e.e === 'strike') { tone(2200, 90, 0.35, 0.35, 'sawtooth'); tone(70, 30, 0.9, 0.4, 'sawtooth', 0.05); buzz(40); }
    else if (e.e === 'snipe') tone(1500, 120, 0.16, 0.2, 'sawtooth');
    else if (e.e === 'heal' || e.e === 'ward') tone(880, 1200, 0.1, 0.07, 'triangle');
    else if (e.e === 'rescue') tune([523, 659, 784, 1047], 0.08);
    else if (e.e === 'second') { tune([392, 523, 784], 0.1, 0.22); buzz([60, 40, 60]); }
    else if (e.e === 'close') { tune([1200, 1600], 0.05, 0.12); buzz(18); }
    else if (e.e === 'phase') { tone(320, 70, 0.6, 0.35, 'sawtooth'); buzz([30, 40, 80]); }
    else if (e.e === 'bossIn') { tone(70, 45, 1.1, 0.5, 'sawtooth'); tone(105, 60, 1.1, 0.3, 'square'); buzz([60, 60, 120]); }
    if (e.e === 'smash' || e.e === 'bump') buzz(60);
    if (e.e === 'manDown' && now - lastBuzz > 150) { lastBuzz = now; buzz(12); }
  }
  // every signature move opens with its own sound; the smaller ones follow what the hero is doing
  const CRY = {
    thor() { tone(70, 28, 1.6, 0.5, 'sawtooth'); hiss(1.8, 0.25, 200, 90); }, anubis() { tone(196, 392, 0.5, 0.16, 'sawtooth'); tone(392, 247, 0.9, 0.14, 'sawtooth', 0.45); tone(98, 74, 1.6, 0.3, 'triangle'); },
    medusa() { hiss(1.3, 0.35, 6500, 2400); tone(180, 620, 0.9, 0.1, 'sawtooth', 0.25); }, raven() { [0, 0.16, 0.34].forEach(t => tone(980, 560, 0.13, 0.13, 'sawtooth', t)); tone(330, 990, 1, 0.09, 'sine', 0.1); },
    freya() { [392, 494, 587, 784].forEach((f, i) => tone(f, f, 1.5, 0.1, 'triangle', i * 0.09)); hiss(1.6, 0.25, 500, 2600, 0.3); }, sekhmet() { tone(120, 55, 0.8, 0.45, 'sawtooth'); tone(127, 50, 0.8, 0.35, 'square'); hiss(2.3, 0.45, 500, 1700, 0.45); },
    gluskabe() { tone(2300, 1500, 0.55, 0.13, 'sawtooth'); tone(2300, 1300, 0.6, 0.1, 'sawtooth', 0.5); }, athena() { [392, 392, 523, 784].forEach((f, i) => { tone(f, f, i > 2 ? 0.9 : 0.16, 0.14, 'sawtooth', [0, 0.14, 0.28, 0.44][i]); }); },
    odin() { tone(55, 50, 1.2, 0.4, 'sawtooth'); tone(900, 160, 0.9, 0.16, 'sawtooth', 0.1); }, skywoman() { [330, 392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.9, 0.11, 'sine', i * 0.13)); },
    poseidon() { hiss(3.2, 0.5, 220, 900); tone(60, 42, 2.6, 0.35, 'sawtooth', 0.2); }, ra() { [110, 165, 220, 277].forEach((f, i) => tone(f, f * 1.5, 2.6, 0.09, 'sawtooth', i * 0.1)); hiss(2, 0.25, 800, 3000, 0.8); }
  };
  const soon = {}, thin = (k, gap, f) => { const t = performance.now(); if (t - (soon[k] || 0) > gap) { soon[k] = t; f(); } };   // never stack the same sound
  const DEED = {
    throw() { hiss(0.28, 0.14, 700, 2400); }, shock() { thin('shock', 90, () => { hiss(0.2, 0.2, 6000, 2200); tone(1700, 110, 0.2, 0.12, 'sawtooth'); }); }, bolt() { thin('bolt', 130, () => { tone(2200, 90, 0.3, 0.2, 'sawtooth'); tone(70, 30, 0.7, 0.24, 'sawtooth', 0.04); buzz(16); }); },
    gaze() { tone(280, 840, 0.32, 0.07, 'sine'); hiss(0.3, 0.08, 5200, 3000); }, stone() { thin('stone', 60, () => tone(620, 210, 0.07, 0.07)); }, shatter() { hiss(0.9, 0.4, 3200, 420); tone(130, 40, 0.5, 0.35, 'sawtooth'); buzz(60); },
    swoop() { thin('swoop', 200, () => { tone(1050, 620, 0.11, 0.07, 'sawtooth'); tone(980, 560, 0.12, 0.06, 'sawtooth', 0.13); }); }, dawn() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 1.2, 0.12, 'triangle', i * 0.03)); hiss(1, 0.3, 900, 6000); buzz([20, 20, 60]); },
    rise() { tone(620, 1240, 0.18, 0.08, 'sine'); }, soul() { tone(520, 1040, 0.22, 0.08, 'sine'); }, bloom() { tune([784, 1047], 0.06, 0.06); }, return() { tune([523, 659, 784, 1047], 0.06, 0.14); }, arrow() { tone(1300, 320, 0.2, 0.1, 'triangle'); hiss(0.16, 0.1, 4200, 1500); },
    aegis() { tone(1560, 1500, 0.14, 0.05, 'triangle'); }, clang() { thin('clang', 80, () => { tone(1900, 1750, 0.14, 0.09, 'triangle'); tone(2840, 2700, 0.1, 0.05, 'triangle'); }); }, volley() { hiss(0.3, 0.16, 2600, 900); }, geyser() { hiss(0.6, 0.22, 600, 2800); tone(85, 190, 0.3, 0.2, 'sine'); },
    slash() { thin('slash', 70, () => hiss(0.13, 0.13, 5200, 1900)); }, gust() { hiss(0.9, 0.45, 260, 1700); buzz(30); }, gungnir() { tone(1500, 50, 0.5, 0.35, 'sawtooth'); tone(62, 24, 1.5, 0.55, 'sawtooth'); hiss(1.3, 0.35, 2200, 260); buzz([60, 30, 140]); }
  };
  let lastBuzz = 0; function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ---------- steering: relative drag, or arrow keys ---------- */
  let aim = 0, drag = null, touched = false; const keys = {};
  const view = $('view');
  view.addEventListener('pointerdown', e => { drag = { id: e.pointerId, x: e.clientX, a: aim }; try { view.setPointerCapture(e.pointerId); } catch (_) {} });
  view.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId || !game) return;
    const per = 11.5 / Math.min(innerWidth, 520), dx = (e.clientX - drag.x) * per;
    aim = Sim.clamp(drag.a + dx, -4.3, 4.3);
    if (aim !== drag.a + dx) { drag.x = e.clientX; drag.a = aim; }           // no dead zone after hitting the edge
    if (Math.abs(dx) > 0.5) moved();
  });
  const lift = e => { if (drag && drag.id === e.pointerId) drag = null; };
  view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
  addEventListener('keydown', e => { keys[e.key] = 1; if (e.key === ' ' && game && !game.over && !paused) { e.preventDefault(); game.blast(); } if ((e.key === 'e' || e.key === 'E') && game && !paused) game.cast(); if (!$('hall').hidden && /^Arrow(Left|Right)$/.test(e.key)) turnTo(H.byId(looking).i + (e.key === 'ArrowLeft' ? -1 : 1)); if (e.key === 'Escape' && game && !game.over) pause(!paused); if (/^Arrow/.test(e.key)) e.preventDefault(); });
  addEventListener('keyup', e => { keys[e.key] = 0; });
  function moved() { if (!touched) { touched = true; save.seen = Object.assign({}, save.seen, { drag: 1 }); $('tip').style.opacity = 0; } }

  /* ---------- screens ---------- */
  const show = id => { for (const k of ['home', 'end', 'paused', 'shop', 'perk', 'daily', 'move', 'hall']) $(k).hidden = k !== id; if (id) $('cut').hidden = true; }, quiet = () => { $('hud').hidden = $('count').hidden = $('tip').hidden = $('blast').hidden = $('sig').hidden = true; };
  const fmt = n => n.toLocaleString('en-US');
  function route(el, base, now) {                                            // 1 2 3 4 5 star
    el.innerHTML = [0, 1, 2, 3, 4].map(i => `<i class="${base + i < now ? 'done' : base + i === now ? 'now' : ''} ${i === 4 ? 'boss' : ''}">${base + i}</i>`).join('') + `<i class="star ${now === 'star' ? 'now' : ''}">&#9733;</i>`;
    if (now === 'star') el.querySelectorAll('i:not(.star)').forEach(i => i.classList.add('done'));
  }
  const baseOf = l => Math.floor((l - 1) / Sim.CYCLE) * Sim.CYCLE + 1;
  function where(el) { save.bonus ? route(el, baseOf(save.level - 1), 'star') : route(el, baseOf(save.level), save.level); }
  const SONG = ['sea', 'snow', 'lava', 'city'];
  function home() {
    Music.play('home'); Music.muffle(false);
    game = null; paused = false; View.clear(); place(); dailyHome(); quiet(); show('home'); star(); $('roster').innerHTML = `<span class="edge">Heroes</span><small>${joined()} of ${H.LIST.length} joined</small>`;
    where($('route')); $('play').textContent = save.bonus ? 'Gold rush' : 'Level ' + save.level; $('play').classList.toggle('gold', save.bonus);
    const s = [['Coins', save.coins]]; if (save.best) s.push(['Best gold rush', save.best]);
    $('stats').innerHTML = save.level > 1 || save.coins ? s.map(([k, v]) => `<span><b>${fmt(v)}</b>${k}</span>`).join('') : '';
  }
  const spec0 = () => Sim.special(save.bonus ? Math.max(1, save.level - 1) : save.level);
  function place() { View.setScene({ place: spec0().place, gold: save.bonus }); }
  function shout(t) { const s = $('shout'); s.textContent = t; s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); }

  /* ---------- the shop, before every level ---------- */
  const ICON = {
    men: '<path d="M7 29a18 18 0 0 1 36 0z" fill="#3fb4ff"/><path d="M22 11h6v18h-6z" fill="#fff"/><path d="M4 29h42v6H4z" fill="#0f6fd6"/>',
    dmg: '<path d="M25 3l6 12 13 2-9.500 9 2.300 13L25 33l-11.800 6 2.300-13L6 17l13-2z" fill="#ff5a4a"/><circle cx="25" cy="23" r="5.500" fill="#fff"/>',
    rate: '<path d="M6 7l14 16L6 39h10l14-16L16 7z" fill="#ffd23c"/><path d="M22 7l14 16-14 16h10l14-16L32 7z" fill="#ff9d1c"/>',
    blast: '<path d="M3 23C12 8 38 8 47 23 38 38 12 38 3 23z" fill="#b6ffcb"/><circle cx="25" cy="23" r="10.500" fill="#7a2be0"/><ellipse cx="25" cy="23" rx="3" ry="8" fill="#10203a" stroke="none"/>',
    armor: '<path d="M25 3l17 6v13c0 10-8 17-17 21C16 39 8 32 8 22V9z" fill="#dcefff"/><path d="M25 9l11 4v9c0 7-5 11-11 14z" fill="#3fb4ff"/>',
    bounty: '<path d="M18 5h14l-4 8c10 4 15 12 15 19 0 7-6 9-18 9S7 39 7 32c0-7 5-15 15-19z" fill="#ffb81c"/><path d="M19 12h12v4H19z" fill="#c96b00"/><circle cx="25" cy="28" r="7" fill="#fff0a8"/>'
  };
  const next = u => save.kit[u.id] || 0, bossDue = () => save.level % Sim.CYCLE === 0;
  function shop(bought) {
    Music.play('home');
    show('shop'); quiet(); star(); lead();
    $('bank').textContent = fmt(save.coins); $('go').textContent = save.bonus ? 'Start gold rush' : bossDue() ? 'Fight the boss' : 'Start level ' + save.level; $('go').classList.toggle('fight', !save.bonus && bossDue()); $('go').classList.toggle('gold', save.bonus);
    const q = Sim.special(save.level); $('ahead').textContent = save.bonus || save.level % Sim.CYCLE === 0 ? '' : q.twist ? 'Ahead: ' + TW[q.twist][0].toLowerCase() : q.hero ? 'Ahead: ' + HR[q.hero] + ' to rescue' : (save.level - 1) % 10 === 0 && save.level > 1 ? 'Ahead: ' + PL[q.place].slice(3) : '';
    $('ups').innerHTML = Sim.UPGRADES.map(u => {
      const n = next(u), p = Sim.price(u, n), ok = save.coins >= p;
      return `<button data-id="${u.id}" class="${ok ? '' : 'no'} ${bought === u.id ? 'hit' : ''}" aria-disabled="${!ok}" aria-label="${u.name}, level ${n}. Next: ${u.show(n + 1)}. Costs ${p} coins."><em class="edge">Lv ${n}</em><svg viewBox="0 0 50 46" stroke="#10203a" stroke-width="2.500" stroke-linejoin="round">${ICON[u.id]}</svg><strong class="edge">${u.name}</strong><small><span>${n || u.id === 'men' || u.id === 'blast' ? u.show(n) : 'Not owned yet'}</span><u>Next: ${u.show(n + 1)}</u></small><span class="cost edge">${fmt(p)}<span class="coin"></span></span></button>`;
    }).join('');
  }
  $('ups').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; wake();
    const u = Sim.UPGRADES.find(q => q.id === b.dataset.id), n = next(u), p = Sim.price(u, n);
    if (save.coins < p) { tone(200, 140, 0.15, 0.12); return; }
    save.coins -= p; save.kit = Object.assign({}, save.kit, { [u.id]: n + 1 }); keep(); tune([660, 990, 1320], 0.05); buzz(15); shop(u.id);
    const f = $('ups').querySelector(`[data-id="${u.id}"]`); if (f) f.focus({ preventScroll: true });
  };

  /* ---------- the heroes: one marches with the squad, a new one joins every ten levels ---------- */
  const joined = () => H.count(save.level), lvl = id => H.levelOf(save.hlv, id), face = id => 'gods/' + id + '.jpg', cost = n => `<span class="cost edge">${fmt(n)}<span class="coin"></span></span>`;
  function star() { View.star = { id: save.hero, lv: lvl(save.hero) }; }
  function lead() {                                                          // the strip above the upgrades
    const h = H.byId(save.hero), l = lvl(h.id), p = H.price(l), top = l >= H.MAX; $('lead').style.setProperty('--hue', h.hue);
    $('leadpick').innerHTML = `<img alt="" src="${face(h.id)}"><span><strong class="edge">${h.name}</strong><small>${h.power}, level ${l}</small><small>${joined() > 1 ? 'Change hero' : 'See all heroes'}</small></span>`;
    $('leadup').hidden = top; if (!top) { $('leadup').className = save.coins < p ? 'no' : ''; $('leadup').innerHTML = `<span class="edge">Level up</span>${cost(p)}`; $('leadup').setAttribute('aria-label', `Level up ${h.name} to level ${l + 1}. Costs ${p} coins.`); }
  }
  function raise(id) {
    const l = lvl(id), p = H.price(l); if (l >= H.MAX) return false; if (save.coins < p) { tone(200, 140, 0.15, 0.12); return false; }
    save.coins -= p; save.hlv = Object.assign({}, save.hlv, { [id]: l + 1 }); keep(); tune([523, 784, 1047, 1568], 0.06); buzz(25); return true;
  }
  let looking = 'thor', cameFrom = 'shop', flare = 0, spin = 0, grab = null, news = '';
  function hall(id, from, text) { wake(); looking = id; cameFrom = from || cameFrom; news = text || ''; spin = 0; quiet(); show('hall'); hallDraw(); const b = $('hrow').querySelector('.sel'); if (b) b.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  function hallDraw() {
    const h = H.byId(looking), shut = h.at > save.level, l = lvl(h.id), p = H.price(l), top = l >= H.MAX, mine = h.id === save.hero;
    View.star = { id: h.id, lv: l, lock: shut, yaw: 0 }; $('hall').style.setProperty('--hue', h.hue); $('hbank').textContent = fmt(save.coins);
    $('hnew').hidden = !news; $('hnew').textContent = news; $('hfrom').textContent = h.from; $('hwho').textContent = h.name; $('htitle').textContent = h.title;
    $('hpips').innerHTML = shut ? `<span>Joins after level ${h.at - 1}</span>` : `<span>Level ${l}</span>` + Array.from({ length: H.MAX }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
    $('hpower').textContent = h.power; $('hptext').textContent = h.text(l); $('hsig').textContent = 'Signature: ' + h.sig; $('hstext').textContent = h.big;
    $('hup').hidden = shut || top; $('hup').className = save.coins < p ? 'no' : ''; $('hup').innerHTML = `<span class="edge">Level up</span>${cost(p)}`; $('hup').setAttribute('aria-label', `Level up ${h.name} to level ${l + 1}. Costs ${p} coins.`);
    $('hgo').disabled = shut; $('hgo').textContent = shut ? 'Not joined yet' : mine ? (cameFrom === 'home' ? 'Done' : 'Continue') : 'March with ' + h.name; $('hgo').parentNode.style.gridTemplateColumns = shut || top ? '1fr' : '';
    $('hrow').innerHTML = H.LIST.map(q => `<button data-id="${q.id}" class="${q.id === h.id ? 'sel' : ''} ${q.at > save.level ? 'shut edge' : ''} ${q.id === save.hero ? 'mine' : ''}" data-at="${q.at - 1}" aria-label="${q.name}${q.at > save.level ? ', joins after level ' + (q.at - 1) : q.id === save.hero ? ', marching with you' : ''}"><img alt="" src="${face(q.id)}"></button>`).join('');
  }
  function turnTo(i) { const at = $('hrow').scrollLeft; looking = H.LIST[(i + H.LIST.length) % H.LIST.length].id; news = ''; spin = 0; tone(520, 640, 0.07, 0.06, 'triangle'); hallDraw(); $('hrow').scrollLeft = at; const b = $('hrow').querySelector('.sel'); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  const hallBack = () => { news = ''; if (cameFrom === 'home') home(); else shop(); };
  // someone new has joined since the last visit (or these heroes are new to this player altogether)
  function meet() {
    const n = joined(), first = !save.met, h = H.LIST[n - 1]; if (first && save.level > 1) save.hlv = Object.assign({ thor: Sim.parHero(save.level).lv }, save.hlv);   // players who were already on their way start with a stronger Thor
    save.met = n; keep(); hall(h.id, 'shop', first && n > 1 ? n + ' heroes join you!' : h.name + ' joins you!'); pulse(); tune([392, 523, 659, 784, 1047], 0.09, 0.18); buzz([30, 30, 80]);
  }
  function pulse() { flare = performance.now() + 1100; View.effect({ e: 'cast', id: looking, x: 0, dur: 0 }); }
  $('leadpick').onclick = () => hall(save.hero, 'shop'); $('leadup').onclick = () => { wake(); if (raise(save.hero)) shop(); }; $('roster').onclick = () => hall(save.hero, 'home'); $('hback').onclick = () => hallBack();
  $('hup').onclick = () => { if (raise(looking)) { hallDraw(); pulse(); } }; $('hgo').onclick = () => { if (H.byId(looking).at > save.level) return; if (save.hero !== looking) { save.hero = looking; keep(); tune([523, 784, 1047], 0.07); buzz(20); } hallBack(); };
  $('hprev').onclick = () => turnTo(H.byId(looking).i - 1); $('hnext').onclick = () => turnTo(H.byId(looking).i + 1);
  $('hrow').onclick = e => { const b = e.target.closest('button'); if (b) turnTo(H.byId(b.dataset.id).i); };
  $('hstage').addEventListener('pointerdown', e => { if (e.target.closest('button')) return; grab = { x: e.clientX, s: spin, id: e.pointerId }; try { $('hstage').setPointerCapture(e.pointerId); } catch (_) {} });
  $('hstage').addEventListener('pointermove', e => { if (grab && grab.id === e.pointerId) spin = grab.s + (e.clientX - grab.x) * 0.012; });
  const drop = e => { if (grab && grab.id === e.pointerId) { if (Math.abs(e.clientX - grab.x) < 6 && H.byId(looking).at <= save.level) { pulse(); hiss(0.4, 0.15, 400, 2600); } grab = null; } }; $('hstage').addEventListener('pointerup', drop); $('hstage').addEventListener('pointercancel', drop);

  /* ---------- a perk after every boss ---------- */
  const PICON = {
    ricochet: '<path d="M6 36L20 14l12 16L44 8" fill="none" stroke="#10203a" stroke-width="10"/><path d="M6 36L20 14l12 16L44 8" fill="none" stroke="#ffd23c" stroke-width="5"/>',
    walls: '<path d="M5 10h40v26H5z" fill="#2fa8f5"/><path d="M25 14v18M16 23h18" stroke="#fff" stroke-width="6"/>',
    opener: '<path d="M25 2l5 12 11-6-4 12 11 3-11 4 4 12-11-6-5 12-5-12-11 6 4-12L2 23l11-3L9 8l11 6z" fill="#ffb81c"/>',
    pierce: '<path d="M3 19h28V9l16 14-16 14V27H3z" fill="#7fe3ff"/>',
    second: '<path d="M25 42C8 30 4 21 7 13c3-8 14-8 18 0 4-8 15-8 18 0 3 8-1 17-18 29z" fill="#ff5a5a"/>',
    boom: '<circle cx="22" cy="28" r="14" fill="#39414f"/><path d="M31 17l6-7 6 2" fill="none" stroke="#c9a56a" stroke-width="4"/><circle cx="44" cy="11" r="4" fill="#ffb81c"/>',
    frost: '<path d="M25 3v40M8 13l34 20M42 13L8 33" stroke="#10203a" stroke-width="8"/><path d="M25 3v40M8 13l34 20M42 13L8 33" stroke="#bff0ff" stroke-width="4"/>',
    last: '<path d="M10 4h5v40h-5z" fill="#c9a56a"/><path d="M15 6h28l-7 9 7 9H15z" fill="#ff5a4a"/>'
  };
  function perk() {
    const list = Sim.offer(save.perks, save.round * 131 + save.picks * 17 + save.level * 7);
    if (!save.picks || !list.length) { save.picks = 0; return enter(); }
    show('perk'); quiet();
    $('perks').innerHTML = list.map(p => { const n = save.perks[p.id] || 0; return `<button data-id="${p.id}"><svg viewBox="0 0 50 46" stroke="#10203a" stroke-width="2.500" stroke-linejoin="round" aria-hidden="true">${PICON[p.id]}</svg><span><strong class="edge">${p.name}${n ? ' ' + 'I'.repeat(n + 1) : ''}</strong><small>${n ? 'Stronger: ' + p.text.charAt(0).toLowerCase() + p.text.slice(1) : p.text}</small></span></button>`; }).join('');
  }
  $('perks').onclick = e => {
    const b = e.target.closest('button'); if (!b || !save.picks) return; wake(); const id = b.dataset.id;
    save.perks = Object.assign({}, save.perks, { [id]: (save.perks[id] || 0) + 1 }); save.picks--; keep(); tune([523, 659, 784, 1047], 0.07); buzz(25); perk();
  };

  /* ---------- the daily challenge: same level for everyone that day, one try, keep the streak ---------- */
  const dayNo = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  const TW = { storm: ['Thunderstorm', 'Lightning hits whoever stands in the blue circles.'], wind: ['Strong wind', 'Gusts push your squad. Steer against them.'], fog: ['Thick fog', 'You only see raiders when they are close.'], collapse: ['Broken bridge', 'Part of the road is gone. Stay on the solid side.'] };
  const HR = { medic: 'a medic', sniper: 'a sniper', guardian: 'a guardian' }, PL = ['on the sea bridge', 'in the frozen pass', 'in the lava canyon', 'in the neon city'];
  const streak = () => save.daily && save.daily.last >= dayNo() - 1 ? save.daily.streak : 0, tried = () => save.daily && save.daily.day === dayNo();
  function dailyHome() { const b = $('today'), s = streak(); b.classList.toggle('used', !!tried()); b.innerHTML = `<span class="edge">${tried() ? (save.daily.won ? 'Daily cleared' : 'Daily played') : 'Daily challenge'}</span>${s ? `<small>${s} day streak</small>` : tried() ? '<small>Back tomorrow</small>' : '<small>One try a day</small>'}`; }
  function dailyLabel() { const g = $('dgo'); if (tried()) { g.hidden = true; return; } g.hidden = false; g.disabled = !dailyReady; g.textContent = dailyReady ? 'Take the shot' : 'Building...'; }
  $('today').onclick = () => {
    wake(); const day = dayNo(), o = D.daily(day), s = streak(); View.setScene({ place: o.place, twist: o.twist }); show('daily');
    $('dtext').textContent = tried() ? (save.daily.won ? 'You cleared today’s level. ' : 'Today’s try is used up. ') + 'A new one arrives at midnight.' : `${TW[o.twist][0]} ${PL[o.place]}, with ${HR[o.hero]} to rescue. ${H.byId(o.champ).name} marches with everyone today, and all squads are equal.`;
    $('dstreak').textContent = s; $('dbest').textContent = save.daily ? save.daily.best : 0; dailyLabel();
    if (!dailyReady && !tried()) { if (helper) helper.postMessage({ id: 'daily', level: D.DAILY, heat: 0.5, tries: day % 5000, opt: o }); else setTimeout(() => { dailyReady = D.choose(D.DAILY, 0.5, day % 5000, o); dailyLabel(); }, 60); }
  };
  $('dgo').onclick = () => { if (!dailyReady || tried()) return; const old = save.daily || { streak: 0, last: 0, best: 0 }; save.daily = Object.assign({}, old, { day: dayNo(), won: false }); keep(); start(dailyReady.spec); };
  $('dback').onclick = () => home();

  /* ---------- moving progress between the web page and the app ---------- */
  const pack = () => 'BB1.' + btoa(JSON.stringify(Object.assign({}, save, { gfx: 'auto', auto: 0 })));
  function unpack(t) {
    const m = /BB1\.([A-Za-z0-9+/=]+)/.exec(t.replace(/\s+/g, '')); if (!m) return null; let o; try { o = JSON.parse(atob(m[1])); } catch (e) { return null; }
    const f = fresh(), num = (v, a, b, d) => typeof v === 'number' && isFinite(v) ? Sim.clamp(v, a, b) : d, int = (v, a, b, d) => Math.floor(num(v, a, b, d)), out = Object.assign({}, f, { level: int(o.level, 1, 9999, 1), bonus: !!o.bonus, round: int(o.round, 1, 9999, 1), heat: num(o.heat, 0.2, 3, f.heat), beaten: num(o.beaten, 0, 3, 0), tries: int(o.tries, 0, 999, 0), coins: int(o.coins, 0, 1e9, 0), best: int(o.best, 0, 1e9, 0), sound: o.sound !== false, music: o.music !== false, picks: int(o.picks, 0, 99, 0), kit: {}, perks: {}, seen: {}, hlv: {}, met: int(o.met, 0, H.LIST.length, 0) });
    for (const h of H.LIST) { if (o.hlv && o.hlv[h.id]) out.hlv[h.id] = int(o.hlv[h.id], 1, H.MAX, 1); if (o.hero === h.id && h.at <= out.level) out.hero = h.id; }
    for (const u of Sim.UPGRADES) if (o.kit && o.kit[u.id]) out.kit[u.id] = int(o.kit[u.id], 0, 200, 0); for (const p of Sim.PERKS) if (o.perks && o.perks[p.id]) out.perks[p.id] = int(o.perks[p.id], 0, p.max, 0);
    for (const k of Object.keys(LESSON).concat('drag')) if (o.seen && o.seen[k]) out.seen[k] = 1; if (o.daily) out.daily = { day: int(o.daily.day, 0, 1e6, 0), won: !!o.daily.won, streak: int(o.daily.streak, 0, 99999, 0), last: int(o.daily.last, 0, 1e6, 0), best: int(o.daily.best, 0, 99999, 0) }; return out;
  }
  $('mv').onclick = () => { show('move'); $('code').value = ''; $('mvmsg').textContent = 'Copy your code here, then paste it into the other copy of the game.'; };
  $('mvcopy').onclick = async () => { const c = pack(); $('code').value = c; $('code').select(); try { await navigator.clipboard.writeText(c); $('mvmsg').textContent = 'Copied. Now paste it into the other copy.'; } catch (e) { $('mvmsg').textContent = 'Press and hold the code to copy it.'; } };
  $('mvload').onclick = () => { const o = unpack($('code').value); if (!o) { $('mvmsg').textContent = 'That is not a full save code. Copy it again and paste all of it.'; return; } save = o; keep(); prep(); tune([523, 659, 784], 0.08); home(); };
  $('mvback').onclick = () => home();

  /* ---------- one-line lessons, the first time something new shows up ---------- */
  const LESSON = {
    bomber: ['Bomber!', 'Shoot it inside the crowd to blow them all up.'], guard: ['Shield guards!', 'Slow and tough. Start shooting early.'], thrower: ['Spear throwers!', 'Step out of the red circles.'], open: ['Blue wall!', 'Your shots go through it and still raise it.'], brute: ['Brute!', 'Bring it down before it reaches you.'],
    slider: ['Sliding gate!', 'Line up with it before you get there.'], mul: ['Double gate!', 'Break the barrels, then run through.'], blast: ['Blast is full!', 'Tap the eye to unleash it on every raider ahead.'], warn: ['Red ground!', 'Move off it before the blow lands.'], sig: ['Signature move!', 'Tap your hero for one giant attack. You get one every level.']
  };
  let noteT = 0;
  function teach(k) { if (!LESSON[k] || save.seen[k] || performance.now() < noteT) return; save.seen = Object.assign({}, save.seen, { [k]: 1 }); const [a, b] = LESSON[k]; $('note').innerHTML = `<b>${a}</b>${b}`; $('note').style.opacity = 1; noteT = performance.now() + 3400; }
  function lessons() {
    if (game.over) return;
    if (noteT && performance.now() > noteT) { $('note').style.opacity = 0; noteT = 0; }
    for (const f of game.foes) if (f.d < 34 && LESSON[f.kind] && !save.seen[f.kind]) teach(f.kind);
    for (const q of game.gates) if (q.d < 36) { if (q.slide && !save.seen.slider) teach('slider'); if (q.mul && !save.seen.mul) teach('mul'); }
    for (const q of game.gates) if (q.d < 30 && q.v > 0 && !q.mul && !q.gold && !save.seen.open) teach('open');
    if (game.zones.length && !save.seen.warn) teach('warn'); if (game.charge >= 1 && !save.seen.blast) teach('blast'); if (hot && !save.seen.sig) teach('sig');
  }

  /* ---------- playing ---------- */
  let after = null, slowmo = 0, shownPct = -1, doubled = false;
  let game = null, paused = false, endT = 0, bossSeen = false, shownCount = -1, shownScore = -1, shownSecs = -1;
  function start(given) {
    const daily = given && given.items; wake(); const spec = daily ? given : takeSpec(); View.clear(); game = daily ? new Sim.Game(spec, Sim.parKit(D.DAILY), false, Sim.parPerks(D.DAILY), Sim.parHero(D.DAILY, spec.champ)) : new Sim.Game(spec, save.kit, false, save.perks, { id: save.hero, lv: lvl(save.hero) }); { const h = H.byId(game.champ.id); View.HV.want(h.id); $('sig').style.setProperty('--hue', h.hue); $('sig').firstChild.src = face(h.id); $('sig').className = ''; $('sig').setAttribute('aria-label', h.name + ': ' + h.sig); hot = false; } game.daily = daily; aim = 0; slowmo = 0; shownPct = -1; doubled = false; drag = null; paused = false; endT = 0; bossSeen = false; shownCount = shownScore = shownSecs = -1;
    Music.muffle(false); Music.play(game.bonus ? 'gold' : SONG[spec.place | 0]);
    if (game.bonus) place(); else View.setScene({ place: spec.place, twist: spec.twist }); show(''); $('hud').hidden = false; $('count').hidden = $('blast').hidden = game.bonus; $('sig').hidden = $('cut').hidden = false; $('cut').hidden = true; $('note').style.opacity = 0; noteT = 0; $('boss').hidden = true; $('clock').hidden = !game.bonus;
    $('lvl').textContent = game.bonus ? 'Gold rush' : daily ? 'Daily' : 'Level ' + spec.level;
    if (save.seen.drag) touched = true; $('tip').hidden = touched; $('tip').style.opacity = 1;
    shout(game.bonus ? 'Gold rush!' : spec.boss ? 'Boss battle' : spec.twist ? TW[spec.twist][0] : 'Level ' + spec.level);
    if (spec.twist) { $('note').textContent = TW[spec.twist][1]; $('note').style.opacity = 1; noteT = performance.now() + 4200; } tune([440, 660], 0.1);
  }
  function pause(on) { if (!game || game.over) return; paused = on; Music.muffle(on); if (on) $('gfx').textContent = 'Graphics: ' + (save.gfx === 'auto' ? 'auto (' + View.TIERS[View.tier].name.toLowerCase() + ')' : View.TIERS[save.gfx].name.toLowerCase()); drag = null; show(on ? 'paused' : ''); }

  function finish() {
    const o = game.over, was = save.bonus; let title, text, button;
    $('route2').hidden = !!game.daily;
    if (game.daily) {
      const d = save.daily, t = dayNo(); let gain = 0;
      if (o.won) { d.streak = d.last === d.day - 1 ? d.streak + 1 : 1; d.last = d.day; d.won = true; d.best = Math.max(d.best || 0, d.streak); gain = Math.min(1500, 500 + 100 * d.streak); save.coins += gain; }
      save.daily = Object.assign({}, d); keep(); if (t !== d.day) dailyReady = null;
      $('endT').textContent = o.won ? 'Daily cleared' : 'So close'; $('endN').textContent = fmt(gain); $('endP').textContent = o.won ? `${d.streak} day streak. Come back tomorrow to keep it going.` : `You made it ${Math.floor(game.progress * 100)}% of the way. A new one arrives at midnight.`;
      $('next').textContent = 'Home'; $('next').classList.remove('gold'); after = home; quiet(); $('edge').style.opacity = 0; $('note').style.opacity = 0; show('end'); return;
    }
    after = shop; save.coins += o.score;
    if (was) {
      const record = o.score > save.best; save.best = Math.max(save.best, o.score); save.bonus = false; save.round++;
      title = record ? 'New best!' : 'Time!'; text = record ? 'Your highest gold rush so far.' : 'Your best is ' + fmt(save.best) + '.'; button = 'Level ' + save.level;
    } else if (o.won) {
      const old = save.heat; save.beaten = old; save.heat = D.afterWin(old, o.left / o.peak); save.tries = 0;
      if (bossDue()) save.picks++;
      title = bossDue() ? 'Boss beaten' : 'Level ' + save.level + ' cleared'; save.level++; save.bonus = (save.level - 1) % Sim.CYCLE === 0;
      text = save.bonus ? 'Pick a perk, then grab every point you can.' : (bossDue() ? 'Boss battle next. Stock up first.' : 'The next raiders are ' + Math.max(1, Math.round((save.heat / old - 1) * 100)) + '% tougher.');
      button = save.bonus ? 'Gold rush' : 'Next';
    } else {
      save.heat = D.afterLoss(save.heat, save.beaten); save.tries++;
      title = 'Squad down'; text = 'You made it ' + Math.floor(game.progress * 100) + '% of the way' + (game.boss && game.boss.on ? ', with the boss at ' + Math.ceil(game.boss.hp / game.boss.max * 100) + '% health.' : '.'); button = 'Try again';
    }
    keep(); prep();
    $('endT').textContent = title; $('endN').textContent = fmt(o.score); $('endP').textContent = text; $('next').textContent = button; $('next').classList.toggle('gold', save.bonus);
    where($('route2')); quiet(); $('edge').style.opacity = 0; $('note').style.opacity = 0; show('end'); $('next').focus({ preventScroll: true });
  }

  // the banner when a signature move goes off, and a short moment of slow motion
  let cutT = 0, hot = false;
  function cutIn(id) { const h = H.byId(id), c = $('cut'); c.style.setProperty('--hue', h.hue); c.querySelector('img').src = face(id); c.querySelector('span').textContent = h.name; c.querySelector('b').textContent = h.sig; c.hidden = true; void c.offsetWidth; c.hidden = false; clearTimeout(cutT); cutT = setTimeout(() => { c.hidden = true; }, 1150); $('sig').className = 'used'; if (noteT) { $('note').style.opacity = 0; noteT = 0; } }
  const BOSS = { chief: 'Raider chief!', kraken: 'The kraken!', wagon: 'War wagon!' };
  function hud() {
    const n = game.men.length, S = game.score, tag = n + '/' + game.armor;
    if (tag !== shownCount) { shownCount = tag; $('count').innerHTML = n + (game.armor ? '<svg viewBox="0 0 18 20"><path d="M9 1l8 3v6c0 5-4 7.500-8 9-4-1.500-8-4-8-9V4z" fill="#9fe6ff" stroke="#10203a" stroke-width="1.500"/></svg>' + game.armor : ''); $('edge').style.opacity = n <= 3 && !game.bonus ? 0.75 : 0; }
    const pct = Math.round(game.charge * 100); if (pct !== shownPct) { shownPct = pct; $('blast').style.setProperty('--p', pct); $('blast').classList.toggle('full', pct >= 100); }
    const c = game.champ; if (c.ready && !game.over) { let n = 0; for (const f of game.foes) if (f.d < 15 && f.d > 0 && !f.dead) n++; const now = n > 9 || !!(game.boss && game.boss.on) || (game.bonus && game.time < 40); if (now !== hot) { hot = now; $('sig').className = now ? 'hot' : ''; } }
    lessons();
    if (game.bonus && !doubled && game.time < 10) { doubled = true; shout('Double points!'); tune([660, 880, 1100], 0.08); }
    if (S !== shownScore) { shownScore = S; $('coins').textContent = fmt(S); }
    $('prog').style.transform = 'scaleX(' + game.progress.toFixed(3) + ')';
    let top = 0; for (const m of game.men) top = Math.max(top, m.d);
    const [x, y1] = View.project(game.x, 2.1, top + 0.4), y = Math.min(y1, View.project(game.x, View.HV.topOf(game.champ.id) + 0.25, 0)[1]), el = $('count');
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; el.style.visibility = n ? 'visible' : 'hidden';
    if (game.bonus) { const s = Math.ceil(game.time); if (s !== shownSecs) { shownSecs = s; $('secs').textContent = s; if (s <= 5 && s > 0) tone(880, 880, 0.08, 0.15, 'triangle'); } $('mult').textContent = 'x' + game.mult; $('mult').style.transform = 'scale(' + (1 + game.mult * 0.09) + ')'; }
    else if (game.boss) {
      const b = game.boss; if (!bossSeen && b.on) { bossSeen = true; $('boss').hidden = false; $('bossname').textContent = BOSS[b.type].replace('!', ''); }
      if (bossSeen) $('bossbar').style.transform = 'scaleX(' + Math.max(0, b.dead ? 0 : b.hp / b.max).toFixed(3) + ')';
    }
  }

  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const real = (now - last) / 1000 || 0; last = now; const dt = Math.min(real, 1 / 25);
    if (game && !paused) {
      if (keys.ArrowLeft || keys.a) { aim = Math.max(-4.3, aim - 9 * dt); moved(); }
      if (keys.ArrowRight || keys.d) { aim = Math.min(4.3, aim + 9 * dt); moved(); }
      slowmo = Math.max(0, slowmo - real); const dt2 = slowmo > 0 ? dt * 0.3 : dt;
      game.step(dt2, aim);
      const shots = game.shots.length;
      for (const e of game.events) { View.effect(e, game); hear(e); if (e.e === 'foeDown' && e.kind === 'boss') slowmo = 0.9; if (e.e === 'cast') { slowmo = Math.max(slowmo, 0.55); cutIn(e.id); if (!save.seen.sig) save.seen = Object.assign({}, save.seen, { sig: 1 }); } if (e.e === 'close' && !slowmo) slowmo = 0.3; if (e.e === 'bossIn') Music.play('boss'); if (e.e === 'won' || e.e === 'lost') Music.duck(1.6); if (e.e === 'bossIn') shout(BOSS[game.boss.type]); if (e.e === 'won' && !game.bonus) { shout('Bridge held!'); tune([523, 659, 784, 1047], 0.11); } else if (e.e === 'lost') { shout('Squad down'); tune([330, 262, 196], 0.15); } else if (e.e === 'won') tune([784, 988, 1175], 0.1); }
      game.events.length = 0;
      if (shots && !game.over && now - lastShot > 95 / Math.sqrt(game.gun)) { lastShot = now; tone(720, 260, 0.045, 0.035); }
      hud();
      if (game.over && !endT) endT = now; else if (endT > 0 && now - endT > 1300) { endT = -1; finish(); }
      View.draw(game, slowmo > 0 ? dt * 0.3 : dt, 'play');
    } else if (!game && !$('hall').hidden) { if (!grab) spin += (0 - spin) * Math.min(1, dt * 0.6); const q = View.star; q.yaw = Math.PI - 0.32 + Math.sin(now / 2600) * 0.16 + spin; q.cast = now < flare ? 1 : 0; View.draw(null, dt, 'hall'); }
    else View.draw(game, game ? 0 : dt, game ? 'play' : 'home');
  }

  const enter = () => save.picks ? perk() : save.met < joined() ? meet() : shop();
  $('play').onclick = () => { wake(); enter(); };
  $('next').onclick = () => { game = null; View.clear(); if (after === home) return home(); place(); enter(); };
  $('go').onclick = () => start();
  $('blast').addEventListener('pointerdown', e => { e.preventDefault(); if (game && !paused) game.blast(); });
  $('sig').addEventListener('pointerdown', e => { e.preventDefault(); if (game && !paused) game.cast(); });
  $('pause').onclick = () => pause(true); $('resume').onclick = () => pause(false);
  $('quit').onclick = () => { home(); if (!ready && !save.bonus) prep(); };
  const label = () => { $('sound').textContent = 'Sound: ' + (save.sound ? 'on' : 'off'); $('sound').setAttribute('aria-pressed', save.sound); };
  const GFX = ['auto', 0, 1, 2, 3], gfx = () => { $('gfx').textContent = 'Graphics: ' + (save.gfx === 'auto' ? 'auto (' + View.TIERS[View.tier].name.toLowerCase() + ')' : View.TIERS[save.gfx].name.toLowerCase()); };
  $('gfx').onclick = () => { save.gfx = GFX[(GFX.indexOf(save.gfx) + 1) % GFX.length]; save.auto = 0; View.setQuality(save.gfx); gfx(); keep(); };
  if (save.gfx !== 'auto') View.setQuality(save.gfx); else if (save.auto) View.setQuality('auto', save.auto);
  View.onTier = n => { save.auto = n; };
  const mlabel = () => { $('music').textContent = 'Music: ' + (save.music ? 'on' : 'off'); $('music').setAttribute('aria-pressed', save.music); };
  $('music').onclick = () => { save.music = !save.music; Music.enable(save.music); mlabel(); keep(); };
  Music.enable(save.music); mlabel();
  $('sound').onclick = () => { save.sound = !save.sound; label(); keep(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(true); if (ac) ac.suspend().catch(() => {}); } else if (ac) ac.resume().catch(() => {}); });
  const n = (cx, cy) => `<ellipse cx="${cx}" cy="${cy}" rx="27" ry="24" fill="#10203a"/><ellipse cx="${cx}" cy="${cy}" rx="23.5" ry="20.5" fill="#f5a80f"/><ellipse cx="${cx}" cy="${cy - 2.5}" rx="22" ry="18" fill="#ffd23c"/><ellipse cx="${cx}" cy="${cy - 2.5}" rx="14" ry="11" fill="#ffe887"/>`;
  $('pile').innerHTML = n(48, 32) + n(100, 32) + n(32, 60) + n(118, 60) + n(75, 26) + n(56, 68) + n(96, 68) + n(75, 56);

  label(); home(); prep();
  if (document.fonts && document.fonts.load) document.fonts.load("60px 'Lilita One'").catch(() => {});
  requestAnimationFrame(frame);
  function back() {                                                     // the phone's Back button; false means leave the app
    if (game && !game.over) { pause(!paused); return true; }
    if (!$('hall').hidden) { hallBack(); return true; }
    if ($('home').hidden) { home(); return true; }
    return false;
  }
  window.Brigade = { back, shop, get game() { return game; }, set game(v) { game = v; endT = 0; }, get save() { return save; }, set aim(v) { aim = v; }, keep, prep, home, hall, cast: () => game && game.cast() };
})();
