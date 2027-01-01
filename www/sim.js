/* Game rules only: no drawing, no DOM. Runs in the page and in Node (for the difficulty tests).
   Distances: x is across the bridge, d is how far ahead of the squad something is. */
(function (root) {
  'use strict';
  const Heroes = typeof module !== 'undefined' && module.exports ? require('./heroes.js') : root.Heroes;
  const HALF = 4.5;          // half the walkable width
  const RANGE = 36;          // how far shots reach
  const WAKE = 44;           // raiders start running at this distance
  const RATE = 2.6;          // shots per second per trooper
  const SPEED = 5;           // marching speed
  const BONUS_SPEED = 7.5;
  const BONUS_TIME = 60;
  const MAX_SQUAD = 90;
  const CYCLE = 5;           // normal levels between bonus rounds

  const TUNE = { wave: 2, last: 2.8, cap: 1.2, per: 3.6, first: 1.2, boss: 16 };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function rng(seed) {
    let a = (seed * 2654435761) >>> 0 || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Upgrades ----------
     Each type has its own price, which climbs every time you buy that type. */
  const UPGRADES = [
    { id: 'men', name: 'Recruits', base: 300, grow: 1.38, show: n => 5 + n + ' troopers' },
    { id: 'dmg', name: 'Firepower', base: 300, grow: 1.35, show: n => '+' + n * 8 + '% damage' },
    { id: 'rate', name: 'Trigger', base: 300, grow: 1.35, show: n => '+' + n * 6 + '% fire rate' },
    { id: 'blast', name: 'Blast', base: 220, grow: 1.35, show: n => blastNeed(n) + ' kills to fill' },
    { id: 'armor', name: 'Shields', base: 220, grow: 1.38, show: n => n * 2 + ' hits blocked' },
    { id: 'bounty', name: 'Bounty', base: 260, grow: 1.42, show: n => '+' + n * 10 + '% coins' }
  ];
  const blastNeed = n => Math.max(12, Math.round(34 * Math.pow(0.94, n)));
  // Each level holds a set purse, shared out over its raiders by size, however many there are.
  const COIN = { grunt: 10, runner: 15, brute: 50, bomber: 20, guard: 30, thrower: 25, crab: 12, boss: 500, gold: 25 };
  const purseOf = level => 800 + 330 * (level - 1);
  const payFor = (level, items) => { let t = 0; for (const i of items) if (i.t === 'foe') t += i.kind === 'boss' ? 750 : COIN[i.kind]; return purseOf(level) / Math.max(1, t); };
  const price = (u, n) => Math.round(u.base * Math.pow(u.grow, n) / 10) * 10;
  // What a typical player could have bought by a given level. Levels are sized for this kit,
  // so buying well really does put you ahead and buying nothing leaves you behind.
  const kits = {};
  function parKit(level) {
    if (kits[level]) return kits[level];
    const kit = {}; let purse = 0; for (const u of UPGRADES) kit[u.id] = 0; kit.hero = 0;
    for (let l = 1; l < level; l++) {
      purse += 0.95 * (purseOf(l) * (1 + 0.1 * kit.bounty) + (l % CYCLE === 0 ? 5000 : 0));
      for (;;) { let best = null; for (const u of UPGRADES) { const p = price(u, kit[u.id]); if (!best || p < best.p) best = { p, id: u.id }; } if (kit.hero < Heroes.MAX - 1 && Heroes.price(kit.hero + 1) < best.p) best = { p: Heroes.price(kit.hero + 1), id: 'hero' }; if (best.p > purse) break; purse -= best.p; kit[best.id]++; }
    }
    return kits[level] = kit;
  }

  const parHero = (level, id = 'thor') => ({ id, lv: Math.max(Heroes.byId(id).start, parKit(level).hero + 1) });     // the hero levels are sized for

  /* ---------- Perks: one is chosen after every boss and kept for good ---------- */
  const PERKS = [
    { id: 'ricochet', name: 'Ricochet', max: 3, text: 'Every sixth hit bounces to another raider nearby.' },
    { id: 'walls', name: 'Big walls', max: 3, text: 'Blue walls give 20% more troopers.' },
    { id: 'opener', name: 'Loaded', max: 1, text: 'Start every level with Blast already full.' },
    { id: 'pierce', name: 'Piercing rounds', max: 2, text: 'Every sixth shot goes straight through raiders.' },
    { id: 'second', name: 'Second chance', max: 2, text: 'Once a level, a wiped-out squad gets back up.' },
    { id: 'boom', name: 'Big booms', max: 2, text: 'Bombers blow up a third wider and hit harder.' },
    { id: 'frost', name: 'Frost blast', max: 2, text: 'Blast also slows raiders for a few seconds.' },
    { id: 'last', name: 'Last stand', max: 2, text: 'Double fire rate when your squad is nearly gone.' }
  ];
  const PAR_PERKS = ['ricochet', 'walls', 'opener', 'pierce', 'second', 'boom', 'ricochet', 'frost', 'walls', 'last', 'pierce', 'ricochet'];
  function parPerks(level) { const p = {}; for (let i = 0; i < Math.min(PAR_PERKS.length, Math.floor((level - 1) / CYCLE)); i++) p[PAR_PERKS[i]] = (p[PAR_PERKS[i]] || 0) + 1; return p; }
  function offer(perks, seed) {
    const r = rng(seed), pool = PERKS.filter(p => (perks[p.id] || 0) < p.max), out = [];
    while (pool.length && out.length < 3) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    return out;
  }

  /* ---------- What is special about a level ----------
     In every group of five: one level has a twist, another has a caged helper. Places change every ten. */
  const TWISTS = ['storm', 'wind', 'fog', 'collapse'], HEROES = ['medic', 'sniper', 'guardian'], PLACES = ['sea', 'snow', 'lava', 'city'];
  function special(level) {
    const c = Math.floor((level - 1) / CYCLE), pos = (level - 1) % CYCLE + 1, tw = 2 + (c * 7) % 3, he = tw === 4 ? 2 : tw + 1;
    return { twist: c > 0 && pos === tw ? TWISTS[c % 4] : null, hero: c > 0 && pos === he ? HEROES[c % 3] : null, place: Math.floor((level - 1) / 10) % 4 };
  }

  /* ---------- Level generator ----------
     Walks along the bridge keeping a running guess of how strong a steady player
     would be there ("par"), and sizes each fight against that guess times heat. */
  function makeLevel(level, heat, seed, push, opt) {
    const sp = opt || special(level);
    push = push || 1;
    const kit = parKit(level);
    const r = rng(seed || level * 7919 + 13);
    const pick = a => a[Math.floor(r() * a.length)];
    const items = [];
    let s = 30, par = 5 + kit.men, gun = (1 + 0.08 * kit.dmg) * (1 + 0.06 * kit.rate), row = 0, lastKind = '';
    const dps = () => par * RATE * gun;
    const isBoss = level % CYCLE === 0, legs = isBoss ? 3 : 6 + Math.min(3, Math.floor((level - 1) / 4));

    const wave = (at, seconds) => {
      const budget = dps() * seconds * heat * push;
      const hp = Math.max(1, Math.round(par * gun / 7));
      let left = budget, n = 0;
      const shape = pick(['block', 'wedge', 'sides', 'column', 'split', 'split']);
      const cx = (r() * 2 - 1) * 2.2;
      if (level > 2 && par > 11 && r() < 0.5 && left > hp * 14) {
        const big = Math.round(hp * 7);
        items.push({ t: 'foe', kind: 'brute', s: at + 3, x: clamp(cx, -3, 3), hp: big });
        left -= big;
      }
      if (level > 2 && r() < 0.5) {                        // bombers: pop one inside the crowd
        const k = level > 7 && r() < 0.4 ? 2 : 1;
        for (let i = 0; i < k; i++) items.push({ t: 'foe', kind: 'bomber', s: at + 1.2 + i * 1.6, x: clamp(cx + (r() - 0.5) * 3, -3.6, 3.6), hp: Math.max(1, Math.round(hp * 1.5)) });
        left += hp * 3 * k;                                 // a bigger crowd, because the blast thins it
      }
      if (level > 4 && r() < 0.4 && left > hp * 12) {       // guards: slow, with a shield up front
        const k = 2 + Math.floor(r() * 3), gh = Math.round(hp * 3.2);
        for (let i = 0; i < k; i++) items.push({ t: 'foe', kind: 'guard', s: at - 1.6, x: clamp(cx + (i - (k - 1) / 2) * 1.15, -3.9, 3.9), hp: gh });
        left -= gh * k * 0.8;
      }
      if (level > 1 && r() < 0.6) {                         // throwers: hang back and lob spears
        const k = clamp(Math.round((1 + level * 0.08) * push * (0.7 + r() * 0.6)), 1, 5);
        for (let i = 0; i < k; i++) items.push({ t: 'foe', kind: 'thrower', s: at + 7 + i * 0.5, x: clamp((r() * 2 - 1) * 3.8, -3.8, 3.8), hp: Math.round(hp * 2.2 * Math.max(1, push * 0.8)) });
        left -= hp * k * 1.5;
      }
      const count = clamp(Math.round(left / hp), 3, 44);
      const each = Math.max(1, Math.round(left / count));
      for (; n < count; n++) {
        let x, z;
        if (shape === 'block') { x = cx + (n % 6 - 2.5) * 0.85; z = Math.floor(n / 6) * 1.1; }
        else if (shape === 'wedge') { const k = Math.floor((Math.sqrt(8 * n + 1) - 1) / 2), j = n - k * (k + 1) / 2; x = cx + (j - k / 2) * 0.9; z = k * 1.1; }
        else if (shape === 'sides') { x = (n % 2 ? 1 : -1) * (1.7 + (n >> 1) % 3 * 0.85); z = Math.floor(n / 6) * 1.3; }
        else if (shape === 'split') { x = (n % 2 ? 1 : -1) * (3 + (n >> 1) % 2 * 0.8); z = Math.floor(n / 4) * 1.1 + (n % 2 ? 3 : 0); }   // two flanks, one behind the other
        else { x = cx + (n % 3 - 1) * 0.9; z = Math.floor(n / 3) * 1.15; }
        const fast = level > 1 && r() < 0.16;
        items.push({
          t: 'foe', kind: fast ? 'runner' : 'grunt',
          s: at + z + r() * 0.4, x: clamp(x + (r() - 0.5) * 0.3, -HALF + 0.3, HALF - 0.3), hp: each
        });
      }
    };

    wave(s, TUNE.first); s += 17;
    for (let i = 0; i < legs; i++) {
      row++;
      const gain = 2.2 + par * 0.12;                       // what this row should be worth
      const per = dps() * TUNE.per / (gain * 1.4);            // damage needed for each +1
      const cap = Math.ceil(gain * TUNE.cap) + 1;
      const kinds = ['pair', 'pair', 'wall', 'crate', 'trap'];
      if (level > 3) kinds.push('slider', 'slider');
      if (level > 5 && par < 22) kinds.push('times', 'times');
      let kind = pick(kinds);
      if (i === 0) kind = 'pair';
      if (kind === lastKind && kind !== 'pair') kind = 'pair';
      lastKind = kind;
      const flip = r() < 0.5;
      const G = (side, v, p) => items.push({
        t: 'gate', row, s, v, per: p || per, cap,
        x0: side === 0 ? -HALF : (side > 0) !== flip ? 0 : -HALF,
        x1: side === 0 ? HALF : (side > 0) !== flip ? HALF : 0
      });
      if (kind === 'pair') { G(1, Math.max(1, Math.round(gain * 0.35))); G(-1, -Math.max(2, Math.round(gain * 1.1))); }
      else if (kind === 'wall') { G(0, -Math.max(1, Math.round(gain * 0.55)), per * 0.62); }
      else if (kind === 'slider') {                         // one good gate sweeping side to side
        items.push({ t: 'gate', row, s, v: Math.max(1, Math.round(gain * 0.45)), per: per * 0.8, cap: cap + 2, x0: -1.8, x1: 1.8, slide: 2.6, sp: 0.85 + r() * 0.5, ph: r() * 6.28 });
      }
      else if (kind === 'times') {                          // a doubling gate behind barrels
        const x = flip ? -2.5 : 2.5;
        items.push({ t: 'gate', row, s, v: 1, mul: 2, per: 1e9, cap: 1, x0: x - 1.7, x1: x + 1.7 });
        items.push({ t: 'crate', s: s - 5, x, hp: Math.ceil(dps() * 2.7), reward: 'coins', amt: 60 });
        const g = Math.max(1, Math.round(gain * 0.3)); items.push({ t: 'gate', row, s, v: g, per, cap, x0: x > 0 ? -HALF : 0.7, x1: x > 0 ? -0.7 : HALF });
      }
      else if (kind === 'trap') { G(1, -Math.max(1, Math.round(gain * 0.4)), per * 0.6); G(-1, 1, per * 2.6); }
      else {
        G(1, Math.max(1, Math.round(gain * 0.4)));
        const men = r() < 0.4;
        items.push({
          t: 'crate', s: s + 1, x: flip ? 2.4 : -2.4, hp: Math.ceil(dps() * 2.1),
          reward: men ? 'men' : 'gun', amt: men ? Math.ceil(gain * 1.5) : 1
        });
        if (!men) gun *= 1.2; else par += gain;
      }
      par = Math.min(MAX_SQUAD * 0.8, par + (kind === 'times' ? par * 0.8 : gain * 0.95));
      s += 13;
      if (sp.twist === 'collapse' && i % 2) {               // one side of the road has fallen into the sea
        const right = r() < 0.5; items.push({ t: 'hole', s: s - 9, len: 9 + r() * 4, x0: right ? 0.9 + r() * 0.7 : -5.3, x1: right ? 5.3 : -0.9 - r() * 0.7 });
      }
      if (sp.hero && i === 1) items.push({ t: 'crate', cage: sp.hero, s: s - 6, x: r() < 0.5 ? 2.4 : -2.4, hp: Math.ceil(dps() * 1.9), reward: 'hero', amt: 1 });
      wave(s, TUNE.wave);
      s += 21;
    }
    if (isBoss) {
      s += 8; const min = Math.max(1, Math.round(par * gun / 7)), full = dps() / par * Math.min(par, 52);
      const type = ['chief', 'kraken', 'wagon'][(level / CYCLE - 1) % 3];
      items.push({ t: 'foe', kind: 'boss', type, s: s + 60, x: 0, hp: Math.round(full * (TUNE.boss + 5 * heat) * push), minion: min, level });
      return { mode: 'level', boss: type, bossAt: s, level, heat, items, stop: Infinity, squad: 5, pay: payFor(level, items), place: sp.place, par, dps: full };
    }
    wave(s, TUNE.last);                                          // the last stand, right in front of the finish line
    items.push({ t: 'finish', s: s + 26, x: 0 });
    return { mode: 'level', level, heat, items, stop: s + 26, squad: 5, pay: payFor(level, items), place: sp.place, twist: sp.twist, hero: sp.hero, champ: opt && opt.champ };
  }

  /* ---------- Bonus round: one minute, nobody gets hurt ---------- */
  function makeBonus(round, seed) {
    const r = rng(seed || round * 104729 + 5);
    const items = [];
    const end = BONUS_SPEED * BONUS_TIME + 50;
    let s = 22, last = -1, row = 1000;
    while (s < end) {
      let k = Math.floor(r() * 5); if (k === last) k = (k + 1) % 5; last = k;
      const side = r() < 0.5 ? -1 : 1;
      if (k === 0) {                                      // weaving line of coins
        const amp = 2 + r() * 1.6, ph = r() * 6.28;
        for (let i = 0; i < 20; i++) items.push({ t: 'coin', s: s + i * 1.1, x: Math.sin(ph + i * 0.32) * amp });
        s += 25;
      } else if (k === 1) {                               // gold crates, with a spike in the way
        for (let i = 0; i < 3; i++) items.push({ t: 'crate', s: s + 6 + i * 5, x: (i % 2 ? -side : side) * 2.5, hp: 26 + 10 * i, reward: 'gold', amt: 60 + 30 * i });
        items.push({ t: 'spike', s: s + 9, x: 0 });
        s += 24;
      } else if (k === 2) {                               // gold gates: shoot them up, pick one
        row++;
        items.push({ t: 'gate', row, s: s + 12, v: 40, per: 0.9, cap: 200, gold: 1, x0: -HALF, x1: 0 });
        items.push({ t: 'gate', row, s: s + 12, v: 70, per: 2.2, cap: 200, gold: 1, x0: 0, x1: HALF });
        for (let i = 0; i < 8; i++) items.push({ t: 'coin', s: s + i * 1.1, x: side * 2.4 });
        s += 20;
      } else if (k === 3) {                               // golden raiders running away with loot
        for (let i = 0; i < 12; i++) items.push({ t: 'foe', kind: 'gold', s: s + 5 + (i >> 2) * 1.6, x: (i % 4 - 1.5) * 1.9, hp: 3 });
        s += 20;
      } else {                                            // coin lanes guarded by spikes
        for (let i = 0; i < 14; i++) items.push({ t: 'coin', s: s + i * 1.1, x: (i < 7 ? side : -side) * 2.9 });
        items.push({ t: 'spike', s: s + 9, x: side * 2.9 });
        items.push({ t: 'spike', s: s + 3, x: -side * 2.9 });
        s += 20;
      }
    }
    return { mode: 'bonus', round, items, stop: Infinity, squad: 12 };
  }

  /* ---------- Simulation ---------- */
  function slot(i) { const a = i * 2.39996, q = 0.47 * Math.sqrt(i); return [Math.cos(a) * q, Math.sin(a) * q]; }

  class Game {
    constructor(spec, kit, lite, perks, champ) {
      this.fallen = 0; this.flying = []; this.sig = null; this.fury = 0; this.rich = this.pull = -1; this.rad = 1; this.purse = purseOf(spec.level || 1); this.champ = null; if (champ) Heroes.join(this, champ); this.gap = champ ? 3 : 0;   // the squad stands round its hero
      this.pk = perks || {}; this.second = this.pk.second || 0; this.safe = -1; this.holes = []; this.hero = null; this.slowT = 0; this.gust = 0; this.strikeT = 5; this.closeT = -9; this.nth = this.nth2 = 0;
      this.gunners = lite ? 9 : 28; this.lite = lite;     // lite: fewer, heavier shots for quick bot runs
      this.kit = kit = Object.assign({ men: 0, dmg: 0, rate: 0, blast: 0, armor: 0, bounty: 0 }, kit);
      this.power = 1 + 0.08 * kit.dmg; this.armor = kit.armor * 2; this.pays = (spec.pay || 1) * (1 + 0.1 * kit.bounty);
      this.charge = 0; this.need = blastNeed(kit.blast); this.zones = []; this.lobs = []; this.wave = null; this.supplyT = 4; this.drops = 0;
      this.spec = spec; this.bonus = spec.mode === 'bonus';
      this.queue = spec.items.slice().sort((a, b) => a.s - b.s); this.qi = 0;
      this.p = 0; this.t = 0; this.x = 0; this.aim = 0; this.gun = 1 + 0.06 * kit.rate; this.guns = 0;
      this.men = []; this.foes = []; this.gates = []; this.crates = []; this.coins = []; this.spikes = []; this.shots = [];
      this.events = []; this.rowsDone = {}; this.over = null; this.score = 0; this.kills = 0;
      this.streak = 0; this.peak = 0; this.smash = 0; this.boss = null; this.nid = 1; this.r = rng(77);
      this.time = BONUS_TIME; this.hurtT = 0;
      if (this.pk.opener) this.charge = 1;
      this.addMen(spec.squad + kit.men, true);
    }
    get mult() { return Math.min(5, 1 + Math.floor(this.streak / 15)) * (this.time < 10 ? 2 : 1); }
    emit(e, o) { if (this.events.length < 300) this.events.push(Object.assign({ e }, o)); }
    addMen(n, quiet) {
      n = Math.min(n, MAX_SQUAD - this.men.length);
      for (let i = 0; i < n; i++) {
        const k = this.men.length, q = slot(k + this.gap);
        this.men.push({ id: this.nid++, x: quiet ? q[0] : this.x + q[0] * 0.3, d: quiet ? q[1] : q[1] * 0.3 - 0.5, cd: this.r() / RATE, born: this.t });
      }
      this.peak = Math.max(this.peak, this.men.length);
    }
    loseMan(i, why) {
      const m = this.men[i]; if (!m || this.t < this.safe) return;
      if (this.armor > 0 && why !== 'gate') { this.armor--; this.emit('block', { x: m.x, d: m.d }); return; }
      this.men.splice(i, 1); this.fallen++; if (this.champ) Heroes.fall(this, m, why);
      this.emit('manDown', { x: m.x, d: m.d, why });
      if (!this.men.length) this.finish(false);
    }
    finish(won) {
      if (this.over) return;
      if (!won && this.second > 0 && !this.bonus) {
        this.second--; this.safe = this.t + 1.6; this.lobs.length = 0; this.addMen(8 + Math.round(this.peak * 0.15)); this.emit('second', { x: this.x });
        this.wave = { d: 0, dmg: this.men.length * RATE * this.gun * this.power * 2.5, done: {} }; return;
      }
      this.over = { won, left: this.men.length, peak: this.peak, score: this.score, kills: this.kills };
      this.emit(won ? 'won' : 'lost', {});
    }
    get dps() { return this.men.length * RATE * this.gun * this.power; }
    cast() { return Heroes.cast(this); }
    pay(n, x, d, y) { this.bank(n * this.pays, x, d, y); }
    bank(n, x, d, y) { n = Math.max(1, Math.round(n)); this.score += n; const w = this.reaping; if (w) { w.sum += n; w.got++; } this.emit('pay', { n, x, d, y: y || 1.6, hex: !!w }); }

    step(dt, aim) {
      if (this.over) return;
      this.t += dt;
      const V = this.bonus ? BONUS_SPEED : SPEED;
      const go = V;
      this.p += go * dt; this.moving = go > 0;
      if (this.bonus) { this.time -= dt; if (this.time <= 0) { this.time = 0; this.finish(true); return; } }

      while (this.qi < this.queue.length && this.queue[this.qi].s - this.p < 80) this.spawn(this.queue[this.qi++]);

      // squad
      const n = this.men.length, rad = this.rad = 0.47 * Math.sqrt(n + this.gap);
      const lim = Math.max(1.2, HALF - 0.25 - rad * 0.42);
      if (this.spec.twist === 'wind') this.gust = 2.1 * Math.sin(this.t * 0.62) * clamp(this.t / 4, 0, 1) + 0.5 * Math.sin(this.t * 1.9);
      this.aim = clamp(aim + this.gust, -lim, lim);
      const hole = this.holes.find(h => h.d < rad && h.d + h.len > -rad), inHole = hole && (hole.x0 > 0 ? this.x > hole.x0 : this.x < hole.x1);
      const px = this.x;
      this.x += clamp(this.aim - this.x, -13 * dt, 13 * dt);
      this.vx = (this.x - px) / dt;
      const ease = 1 - Math.exp(-11 * dt);
      const shooters = Math.min(n, this.gunners), stride = n / shooters, dmg = n / shooters * this.power;
      let next = 0;
      for (let i = 0; i < n; i++) {
        const m = this.men[i], q = slot(i + this.gap);
        let tx = clamp(this.x + q[0], -HALF + 0.15, HALF - 0.15);
        if (hole && !inHole) tx = hole.x0 > 0 ? Math.min(tx, hole.x0 - 0.2) : Math.max(tx, hole.x1 + 0.2);   // the edge squeezes the squad
        m.x += (tx - m.x) * ease; m.d += (q[1] - m.d) * ease;
        if (i === Math.floor(next * stride) && next < shooters) {
          next++;
          m.cd -= dt * RATE * this.gun * (1 + this.fury) * (this.pk.last && n <= 5 + this.pk.last * 2 ? 2 : 1);
          if (m.cd <= 0) { m.cd += 1; m.fired = this.t; this.shots.push({ x: m.x, d: m.d + 0.7, dmg, through: this.pk.pierce && ++this.nth % (7 - this.pk.pierce) === 0 }); }
        }
      }

      const move = go * dt;
      for (let i = this.holes.length - 1; i >= 0; i--) { const h = this.holes[i]; h.d -= move; if (h.d + h.len < -12) this.holes.splice(i, 1); }
      if (inHole && this.t > (hole.next || 0)) {
        hole.next = this.t + 0.13; const k = this.men.findIndex(m => m.d > hole.d && m.d < hole.d + hole.len && m.x > hole.x0 + 0.2 && m.x < hole.x1 - 0.2);
        if (k >= 0) { this.emit('fell', { x: this.men[k].x, d: this.men[k].d }); this.loseMan(k, 'gate'); if (this.over) return; }
      }
      if (this.hero) this.stepHero(dt);
      if (this.champ) { Heroes.step(this, dt); if (this.over) return; }
      if (this.slowT > 0) this.slowT -= dt;
      if (this.spec.twist === 'storm' && (this.strikeT -= dt) <= 0) {        // lightning: hurts whoever stands under it
        this.strikeT = 2.3 + this.r() * 1.4; const near = this.foes.filter(f => f.d > 5 && f.d < 26), f = near[Math.floor(this.r() * near.length)];
        const own = !f || this.r() < 0.35; this.lobs.push({ bolt: true, x: own ? clamp(this.x + (this.r() - 0.5) * 2, -HALF, HALF) : f.x, d: own ? 0 : f.d - 3, r: 1.5, t: 0, dur: 1.35 });
      }
      if (this.wave) this.stepWave(dt);
      for (let i = this.lobs.length - 1; i >= 0; i--) {
        const z = this.lobs[i]; z.t += dt;
        if (z.t > z.dur - 0.5 && !z.grazed && this.men.some(m => Math.hypot(m.x - z.x, m.d - z.d) < z.r)) z.grazed = true;
        if (z.t < z.dur) continue;
        this.lobs.splice(i, 1); this.emit(z.bolt ? 'strike' : 'thud', { x: z.x, d: z.d }); let k = z.bolt ? 5 : 2 + Math.floor((this.spec.level || 1) / 7), got = 0;
        for (let q = this.men.length - 1; q >= 0 && k > 0; q--) if (Math.hypot(this.men[q].x - z.x, this.men[q].d - z.d) < z.r) { got++; this.loseMan(q, 'lob'); k--; if (this.over) return; }
        if (z.bolt) for (const f of this.foes) if (!f.dead && f.kind !== 'boss' && Math.hypot(f.x - z.x, f.d - z.d) < z.r + 0.7) { f.hp -= this.men.length * RATE * this.gun * this.power * 0.7; f.hit = this.t; if (f.hp <= 0.001) this.killFoe(f, true); }
        if (!got && z.grazed) this.closeCall();
      }
      this.stepFoes(dt, move, rad);
      if (this.over) return;
      this.stepShots(dt, move);
      this.stepProps(dt, move, rad);
      if (this.finishLine) this.finishLine.d = this.spec.stop - this.p;
      if (this.over) return;
      if (!this.bonus && (this.bossDead || (this.p >= this.spec.stop && !this.spec.boss))) this.finish(true);
    }

    spawn(it) {
      const o = Object.assign({ id: this.nid++, d: it.s - this.p, max: it.hp }, it);
      if (it.t === 'foe') {
        const K = { grunt: [2.3, 1, 1], runner: [5, 1, 0.92], brute: [1.7, 4, 1.75], bomber: [2.5, 4, 1.05], guard: [1.9, 2, 1.15], boss: [0, 0, 5.4], crab: [2.9, 1, 1], thrower: [2.4, 1, 1.05], gold: [-3.4, 0, 1.05] }[it.kind];
        o.v = K[0] * (0.9 + this.r() * 0.2); o.bite = K[1]; o.size = K[2]; o.hit = -9; o.ph = this.r() * 6.28;
        this.foes.push(o); if (it.kind === 'boss') { this.boss = o; o.phase = 0; o.n = 0; o.cool = 1; o.stun = 0; }
      } else if (it.t === 'gate') { o.acc = 0; o.hit = -9; this.gates.push(o); }
      else if (it.t === 'crate') { o.hit = -9; o.w = 1.15; this.crates.push(o); }
      else if (it.t === 'coin') this.coins.push(o);
      else if (it.t === 'finish') this.finishLine = o;
      else if (it.t === 'hole') this.holes.push(o);
      else this.spikes.push(o);
      this.emit('spawn', { o });
    }

    stepFoes(dt, move, rad) {
      const F = this.foes;
      for (let i = F.length - 1; i >= 0; i--) {
        const f = F[i]; if (!f.on) f.d -= move;
        if (f.dead) { F.splice(i, 1); continue; }
        const awake = f.kind === 'boss' ? f.d < 60 : f.d < WAKE; f.awake = awake;
        if (awake) {
          if (f.kind === 'boss') {
            if (f.d > 19) f.d = Math.max(19, f.d + move - 26 * dt);       // strides in, then keeps its distance
            else { f.d = 19; if (!f.on) { f.on = true; this.emit('bossIn', { x: f.x, d: f.d }); } this.bossFight(f, dt); if (this.over) return; }
          } else if (f.stone > this.t) {                                     // turned to stone: the road carries it
          } else if (f.kind === 'thrower' && f.d < 18 && f.life !== 0 && !(f.blind > this.t)) {
            f.d += Math.min(move, move * clamp((18 - f.d) * 2, 0, 1));       // keeps its distance for a few throws
            f.cool = (f.cool === undefined ? 0.4 + this.r() * 0.8 : f.cool) - dt;
            if (f.cool <= 0) {
              f.cool = 2.1 + this.r() * 0.7; f.life = (f.life === undefined ? 5 : f.life) - 1; f.threw = this.t;
              this.lobs.push({ x: clamp(this.x + (this.r() - 0.5) * Math.max(1, rad), -HALF, HALF), d: (this.r() - 0.5) * rad, r: 0.95, t: 0, dur: 1.15, fx: f.x, fd: f.d });
              this.emit('throw', { x: f.x, d: f.d });
            }
          } else {
            f.d -= f.v * dt * (this.slowT > 0 ? 0.4 : 1) * (f.blind > this.t ? 0.3 : 1);
            if (f.d < 17 && f.kind !== 'gold' && !(f.blind > this.t)) f.x += clamp(this.x - f.x, -1.5 * dt, 1.5 * dt);
          }
          for (let j = i - 1; j >= 0 && !(this.lite && f.d > 20); j--) { // keep the crowd from stacking up
            const g = F[j]; if (g.d - f.d > 3 || f.d - g.d > 3) continue;
            const dx = f.x - g.x, dd = f.d - g.d, w = (f.size + g.size) * 0.33;
            if (dx < w && dx > -w && dd < w && dd > -w) {
              const q = Math.hypot(dx, dd) || 0.01;
              if (q < w) { const k = (w - q) / q * 0.25; const heavy = f.kind === 'boss' ? 0 : 1, hg = g.kind === 'boss' ? 0 : 1; f.x += dx * k * heavy; f.d += dd * k * heavy; g.x -= dx * k * hg; g.d -= dd * k * hg; }
            }
          }
          f.x = clamp(f.x, -HALF + 0.2, HALF - 0.2);
          for (const h of this.holes) if (f.d > h.d - 1 && f.d < h.d + h.len + 1) f.x = h.x0 > 0 ? Math.min(f.x, h.x0 - 0.3) : Math.max(f.x, h.x1 + 0.3);
        }
        if (f.d < -7 || (f.kind === 'gold' && f.d > 75)) { F.splice(i, 1); continue; }
        if (f.bite && f.d < rad + 1.4) {
          for (let k = this.men.length - 1; k >= 0; k--) {
            const m = this.men[k], rr = 0.3 + 0.3 * f.size;
            if (Math.abs(m.x - f.x) < rr && Math.abs(m.d - f.d) < rr) {
              if (f.stone > this.t) { f.how = 'stone'; this.killFoe(f, true); F.splice(i, 1); break; }   // the squad runs right through statues
              const bites = Math.max(1, Math.ceil(f.bite * f.hp / f.max));
              this.loseMan(k, 'hit');
              for (let b = 1; b < bites && this.men.length; b++) this.loseMan(Math.min(k, this.men.length - 1), 'hit');
              this.killFoe(f, false); F.splice(i, 1);
              break;
            }
          }
          if (this.over) return;
        }
      }
    }

    killFoe(f, paid) {
      f.dead = true; this.kills++;
      this.emit('foeDown', { x: f.x, d: f.d, kind: f.kind, size: f.size, hex: f.hex, ph: f.ph, how: f.how || (f.stone > this.t ? 'stone' : ''), dir: f.dir }); if (this.champ && paid) Heroes.kill(this, f);
      if (paid) {
        const c = COIN[f.kind] * (this.rich > this.t ? 3 : 1);
        this.pay(this.bonus ? c * this.mult : c, f.x, f.d, 1.4 * f.size);
        if (this.bonus) this.streak += 2;
      }
      if (f.kind === 'boss') { this.bossDead = true; this.zones.length = 0; }
      if (!this.bonus && paid && !this.wave && this.charge < 1) {
        this.charge = Math.min(1, this.charge + ({ brute: 4, guard: 2 }[f.kind] || 1) / this.need);
        if (this.charge >= 1) this.emit('charged', {});
      }
      if (f.kind === 'bomber') {
        this.emit('boom', { x: f.x, d: f.d });
        for (const g of this.foes) if (!g.dead && Math.hypot(g.x - f.x, g.d - f.d) < 2.7 * (1 + 0.33 * (this.pk.boom || 0))) {
          g.hp -= f.max * (5 + 3 * (this.pk.boom || 0)); g.hit = this.t; if (g.hp <= 0.001) this.killFoe(g, true);
        }
      }
    }

    /* The player's own ability: a shockwave that hits every raider ahead. */
    blast() {
      if (this.charge < 1 || this.over || this.bonus) return false;
      this.charge = 0; this.wave = { d: 0, dmg: this.men.length * RATE * this.gun * this.power * 1.8 * (1 + 0.1 * this.kit.blast), done: {}, magic: true, sum: 0, got: 0, x: this.x }; if (this.pk.frost) this.slowT = 2 + this.pk.frost * 1.5;
      this.emit('blast', { x: this.x }); return true;
    }
    stepWave(dt) {
      const w = this.wave; w.d += (w.magic ? 25 : 42) * dt;
      for (const f of this.foes) if (!f.dead && !w.done[f.id] && f.d > -2 && f.d < w.d) {
        w.done[f.id] = 1; f.hit = this.t; f.hp -= w.dmg * (f.stun > 0 || f.stone > this.t ? 1.6 : 1) * (f.mark || 1); if (f.hp <= 0.001) { f.hex = w.magic; this.reaping = w.magic ? w : null; this.killFoe(f, true); this.reaping = null; } else { if (w.magic) this.emit('scorch', { x: f.x, d: f.d, size: f.size, boss: f.kind === 'boss' }); if (f.kind !== 'boss') f.d += 1.5; }
      }
      if (w.d > 25) { if (w.got) this.emit('reaped', { n: w.sum, kills: w.got, x: w.x }); this.wave = null; }
    }

    closeCall() {
      if (this.t - this.closeT < 2.5) return; this.closeT = this.t;
      this.score += 15; this.emit('close', { x: this.x });
    }
    /* A rescued helper stays until the level ends. */
    stepHero(dt) {
      const h = this.hero; h.cd -= dt; const rad = this.rad;
      h.x += (clamp(this.x + (h.kind === 'guardian' ? 0 : rad + 0.55) * (this.x > 0.5 ? -1 : 1), -HALF + 0.3, HALF - 0.3) - h.x) * Math.min(1, dt * 5); h.d += ((h.kind === 'guardian' ? rad + 0.7 : 0.2) - h.d) * Math.min(1, dt * 5);
      if (h.cd > 0) return;
      if (h.kind === 'medic') { h.cd = 2.6; if (this.men.length < MAX_SQUAD) { this.addMen(1); h.act = this.t; this.emit('heal', { x: h.x, d: h.d }); } }
      else if (h.kind === 'guardian') { h.cd = 2.2; if (this.armor < 8 + this.kit.armor * 2) { this.armor++; h.act = this.t; this.emit('ward', { x: h.x, d: h.d }); } }
      else {
        let best = null; for (const f of this.foes) if (!f.dead && f.d > 1 && f.d < 34 && (!best || f.hp > best.hp)) best = f;
        if (!best) { h.cd = 0.2; return; }
        h.cd = 1.25; h.act = this.t; this.emit('snipe', { x: h.x, d: h.d, x2: best.x, d2: best.d, s: best.size });
        best.hit = this.t; best.hp -= this.men.length * RATE * this.gun * this.power * 0.55 + 2; if (best.hp <= 0.001) this.killFoe(best, true);
      }
    }

    /* ---------- Boss battles ----------
       The boss backs away along the bridge while you chase it. It marks the ground before every
       blow, tires for a moment each time it loses a third of its health, and supplies keep landing. */
    bossFight(f, dt) {
      f.time = (f.time || 0) + dt;
      const third = f.max / 3;
      if (f.phase < 2 && f.hp < f.max - third * (f.phase + 1)) {
        f.phase++; f.stun = 2.2; f.swing = 0; f.cool = 0.5; this.zones.length = 0;
        this.emit('phase', { x: f.x, d: f.d, phase: f.phase }); this.pay(60, f.x, f.d - 2, 5);
      }
      this.supplyT -= dt; if (this.supplyT <= 0) { this.supplyT = 8; this.supply(f); }
      if (f.stun > 0) { f.stun -= dt; return; }
      f.x += clamp(this.x * 0.5 - f.x, -0.9 * dt, 0.9 * dt);
      const angry = f.time > 70;
      if (this.zones.length) {
        let done = false; for (const z of this.zones) { z.t += dt; if (z.t >= z.dur) done = true; if (z.t > z.dur - 0.45 && !f.grazed && this.men.filter(m => z.r ? Math.hypot(m.x - z.x, m.d - z.d) < z.r : m.x > z.x0 && m.x < z.x1).length > this.men.length * 0.15) f.grazed = true; }
        f.swing = clamp(this.zones[0].t / this.zones[0].dur, 0, 1);
        if (!done) return;
        const zs = this.zones; this.zones = []; f.swing = 0; f.cool = 0.95 - 0.12 * f.phase; f.struck = this.t;
        this.emit('smash', { x: f.x, d: 0, zones: zs, move: f.move, type: f.type });
        let left = Math.ceil(1 + this.men.length * (angry ? 0.45 : 0.17)); const full = left, brush = f.grazed; f.grazed = false;
        for (let i = this.men.length - 1; i >= 0 && left > 0; i--) {
          const m = this.men[i];
          if (m && zs.some(z => z.r ? Math.hypot(m.x - z.x, m.d - z.d) < z.r : m.x > z.x0 && m.x < z.x1)) { this.loseMan(i, 'boss'); left--; if (this.over) return; }
        }
        if (brush && left === full) this.closeCall();
        return;
      }
      f.cool -= dt; if (f.cool > 0) return;
      const dur = clamp(1.5 - 0.012 * f.level, 1.1, 1.5) - 0.1 * f.phase, Z = o => this.zones.push(Object.assign({ t: 0, dur }, o)), E = HALF + 0.6;
      const list = { chief: ['half', 'sides', 'call', 'middle', 'half'], kraken: ['half', 'lanes', 'call', 'half', 'sides'], wagon: ['shells', 'ram', 'call', 'shells', 'half'] }[f.type];
      const m = f.move = list[f.n++ % list.length];
      if (m === 'call') {
        const kind = f.type === 'kraken' ? 'crab' : 'grunt';
        for (let i = 0; i < 6 + f.phase; i++) this.spawn({ t: 'foe', kind: i === 2 && kind === 'grunt' ? 'bomber' : kind, s: this.p + f.d - 2.2 - (i % 2), x: clamp(f.x + (i - 2.5) * 1.2, -4, 4), hp: f.minion });
        f.cool = 1.5; this.emit('call', { x: f.x, d: f.d });
      } else if (m === 'half') { const right = Math.abs(this.x) < 0.5 ? this.r() < 0.5 : this.x > 0; Z(right ? { x0: 0, x1: E, side: 1 } : { x0: -E, x1: 0, side: -1 }); }
      else if (m === 'sides') { Z({ x0: -E, x1: -1.9 }); Z({ x0: 1.9, x1: E }); }
      else if (m === 'middle') Z({ x0: -1.6, x1: 1.6 });
      else if (m === 'lanes') { const o = this.r() < 0.5 ? 0 : 1.7; for (let i = 0; i < 3; i++) Z({ x0: -4.7 + o + i * 3.4, x1: -3.2 + o + i * 3.4 }); }
      else if (m === 'ram') { const c = clamp(this.x, -2.9, 2.9); f.aim = c; Z({ x0: c - 1.7, x1: c + 1.7 }); }
      else { Z({ x: this.x, d: 0.3, r: 1.7 }); for (let i = 0; i < 2 + f.phase; i++) Z({ x: (this.r() * 2 - 1) * 3.6, d: (this.r() * 2 - 1) * 2, r: 1.35 }); }
      if (this.zones.length) this.emit('warn', {});
    }
    supply(f) {
      const g = Math.max(3, Math.round(this.spec.par * 0.16)), per = this.spec.dps * 2.4 / g, s = this.p + f.d - 2, flip = this.r() < 0.5 ? 1 : -1;
      const row = 5000 + this.nid; this.emit('supply', { d: f.d - 2 });
      this.spawn({ t: 'gate', row, s, v: g, per, cap: g * 3, x0: flip > 0 ? 0 : -HALF, x1: flip > 0 ? HALF : 0, drop: this.t });
      if (this.drops++ % 2) this.spawn({ t: 'crate', s, x: -flip * 2.4, hp: Math.ceil(this.spec.dps * 1.5), reward: 'gun', amt: 1, drop: this.t });
      else this.spawn({ t: 'gate', row, s, v: -g, per: per * 0.4, cap: g * 4, x0: flip > 0 ? -HALF : 0, x1: flip > 0 ? 0 : HALF, drop: this.t });
    }

    stepShots(dt, move) {
      const S = this.shots;
      for (let i = S.length - 1; i >= 0; i--) {
        const b = S[i], d0 = b.d - 0.4, d1 = b.d + 46 * dt;
        let best = null, bd = 1e9, type = 0;
        for (const f of this.foes) {
          if (f.dead || f.id === b.went) continue; if (f.d > d1 + 2 || f.d < d0 - 2) continue; const w = 0.36 * f.size + 0.1;
          if (f.d + w > d0 && f.d - w < d1 && Math.abs(f.x - b.x) < w && f.d < bd) { best = f; bd = f.d; type = 1; }
        }
        for (const g of this.gates) if (!g.used && !g.mul && g.d > d0 && g.d < d1 && b.x >= g.x0 && b.x < g.x1) {
          if (g.v < 0) { if (g.d < bd) { best = g; bd = g.d; type = 2; } }
          else if (b.last !== g.id && g.d < bd) { b.last = g.id; this.charge1(g, b.dmg); this.emit('hit', { x: b.x, d: g.d, type: 4 }); }
        }
        for (const c of this.crates) if (!c.dead && c.d - 0.8 < d1 && c.d + 0.8 > d0 && Math.abs(c.x - b.x) < c.w && c.d - 0.8 < bd) { best = c; bd = c.d - 0.8; type = 3; }
        if (best) {
          best.hit = this.t; this.emit('hit', { x: b.x, d: bd, type });
          if (type === 1) { best.hp -= b.dmg * (best.stun > 0 || best.stone > this.t ? 1.6 : 1) * (best.mark || 1); if (best.hp <= 0.001) this.killFoe(best, true);
            if (this.pk.ricochet && ++this.nth2 % 6 === 0) {
              let o = null, od = 3.2; for (const g of this.foes) if (!g.dead && g !== best) { const q = Math.hypot(g.x - best.x, g.d - best.d); if (q < od) { od = q; o = g; } }
              if (o) { o.hit = this.t; o.hp -= b.dmg * (0.8 + 0.4 * this.pk.ricochet); this.emit('zap', { x: best.x, d: best.d, x2: o.x, d2: o.d }); if (o.hp <= 0.001) this.killFoe(o, true); }
            }
            if (b.through) { b.went = best.id; b.d = d1; continue; } }
          else if (type === 2) this.charge1(best, b.dmg);
          else { best.hp -= b.dmg; if (best.hp <= 0.001) this.openCrate(best); }
          S.splice(i, 1); continue;
        }
        b.d = d1;
        if (b.d > RANGE) S.splice(i, 1);
      }
      for (let i = this.foes.length - 1; i >= 0; i--) if (this.foes[i].dead) this.foes.splice(i, 1);
    }

    charge1(g, dmg) {
      g.hit = this.t; g.acc += dmg;
      while (g.acc >= g.per) { g.acc -= g.per; if (g.v < g.cap) { g.v++; if (g.v === 0) { g.v = 1; this.emit('open', { x: (g.x0 + g.x1) / 2, d: g.d }); } } }
    }

    openCrate(c) {
      c.dead = true; this.emit('crate', { x: c.x, d: c.d, reward: c.reward });
      if (c.reward === 'hero') { this.hero = { kind: c.cage, x: c.x, d: c.d, cd: 0.8 }; this.emit('rescue', { x: c.x, d: c.d, kind: c.cage }); return; }
      if (c.reward === 'gun') { this.gun *= 1.28; this.guns++; this.emit('note', { text: 'Faster fire!', x: c.x, d: c.d }); }
      else if (c.reward === 'men') { this.addMen(c.amt); this.emit('note', { text: '+' + c.amt, x: c.x, d: c.d }); }
      else { this.pay(c.amt * (this.bonus ? this.mult : 1), c.x, c.d, 2.2); this.streak += 3; }
    }

    stepProps(dt, move, rad) {
      for (let i = this.gates.length - 1; i >= 0; i--) {
        const g = this.gates[i]; g.d -= move;
        if (g.slide) { const c = Math.sin(this.t * g.sp + g.ph) * g.slide; g.x0 = c - 1.8; g.x1 = c + 1.8; }
        if (!g.used && g.d <= 0) {
          g.used = true;
          if (!this.rowsDone[g.row] && this.x >= g.x0 && this.x < g.x1) {
            this.rowsDone[g.row] = 1; g.taken = true;
            this.emit('gate', { v: g.v, gold: g.gold, mul: g.mul, x: this.x });
            if (g.gold) { this.pay(g.v * this.mult, this.x, 1, 2.4); this.streak += 3; }
            else if (g.mul) this.addMen(this.men.length * (g.mul - 1));
            else if (g.v > 0) this.addMen(Math.ceil(g.v * (1 + 0.2 * (this.pk.walls || 0)) - 0.001));
            else for (let k = 0; k < -g.v && this.men.length; k++) this.loseMan(this.men.length - 1, 'gate');
            if (this.over) return;
          }
        }
        if (g.d < -9) this.gates.splice(i, 1);
      }
      for (let i = this.crates.length - 1; i >= 0; i--) {
        const c = this.crates[i]; c.d -= move;
        if (!c.dead && c.d < rad + 1.2 && c.d > -rad - 1.2) {
          for (let k = this.men.length - 1; k >= 0; k--) {
            const m = this.men[k];
            if (Math.abs(m.x - c.x) < c.w && Math.abs(m.d - c.d) < 0.9) {
              if (this.bonus) { this.streak = 0; c.dead = true; this.emit('bump', { x: c.x, d: c.d }); break; }
              this.loseMan(k, 'crate'); c.bumps = (c.bumps || 0) + 1;
              if (this.over) return;
              if (c.bumps >= 5) { c.dead = true; this.emit('crate', { x: c.x, d: c.d }); break; }
            }
          }
        }
        if (c.dead || c.d < -9) this.crates.splice(i, 1);
      }
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const c = this.coins[i]; c.d -= move;
        if (this.pull > this.t && c.d < 24) { c.d -= Math.min(c.d + 0.2, 26 * dt); c.x += (this.x - c.x) * Math.min(1, dt * 7); }
        const dx = this.x - c.x;
        if (c.d < rad + 0.9 && c.d > -rad - 0.9 && Math.abs(dx) < rad + 0.55) {
          this.streak++; this.pay(5 * this.mult, c.x, c.d, 1.2); this.emit('coin', { x: c.x, d: c.d });
          this.coins.splice(i, 1); continue;
        }
        if (c.d < -8) this.coins.splice(i, 1);
      }
      for (let i = this.spikes.length - 1; i >= 0; i--) {
        const k = this.spikes[i]; k.d -= move;
        if (!k.used && Math.abs(k.d) < rad + 0.5 && Math.abs(this.x - k.x) < rad * 0.8 + 0.6) {
          k.used = true; this.streak = 0; const cost = Math.min(this.score, 40);
          this.score -= cost; this.emit('bump', { x: k.x, d: k.d, cost });
        }
        if (k.d < -9) this.spikes.splice(i, 1);
      }
    }

    get progress() {
      if (this.bonus) return 1 - this.time / BONUS_TIME;
      if (this.spec.boss) { const b = this.boss; return 0.4 * clamp(this.p / this.spec.bossAt, 0, 1) + (this.bossDead ? 0.6 : b ? 0.6 * (1 - Math.max(0, b.hp) / b.max) : 0); }
      return clamp(this.p / this.spec.stop, 0, 1);
    }
  }

  const api = { PERKS, parPerks, parHero, purseOf, offer, special, TWISTS, HEROES, PLACES, TUNE, UPGRADES, price, parKit, blastNeed, HALF, RANGE, SPEED, BONUS_TIME, CYCLE, makeLevel, makeBonus, Game, rng, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(this);
