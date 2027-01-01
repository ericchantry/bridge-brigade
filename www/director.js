/* The difficulty algorithm. For every level the phone drafts several layouts, lets a quick
   built-in bot play each one, and keeps the layout whose strain is closest to the target.
   The target creeps up a little after every win. */
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.Sim;
  const H = typeof module !== 'undefined' && module.exports ? require('./heroes.js') : root.Heroes;
  const HEAT_START = 0.34, DRAFTS = 8, RUNS = 5;
  const clamp = S.clamp;

  // How much harder the next level gets. Winning with your squad intact asks for a bit more,
  // scraping through asks for a bit less, and steps shrink at the top so it never hits a wall.
  function afterWin(heat, margin) {
    const step = 0.012 + 0.018 * clamp(margin, 0, 1);
    return heat + step / (1 + Math.pow(heat / 0.78, 6));
  }
  // A lost level is eased slightly on retry, but stays harder than the last one you beat.
  function afterLoss(heat, beaten) { return Math.max(beaten + 0.003, heat - 0.008); }

  // Strain: 0 = nobody lost, about 1 = barely survived, up to 2 = wiped out at the start.
  const CURVE = [[0.3, 0.12], [0.4, 0.21], [0.5, 0.3], [0.6, 0.4], [0.7, 0.52], [0.8, 0.68], [0.9, 0.85], [1, 1], [1.2, 1.4]];
  function target(h) {
    if (h <= CURVE[0][0]) return CURVE[0][1];
    for (let i = 1; i < CURVE.length; i++) if (h <= CURVE[i][0]) {
      const [a, b] = CURVE[i - 1], [c, d] = CURVE[i]; return b + (d - b) * (h - a) / (c - a);
    }
    return CURVE[CURVE.length - 1][1];
  }

  const SKILL = { weak: { react: 0.55, err: 2.4, look: 13 }, ok: { react: 0.3, err: 1.4, look: 18 }, good: { react: 0.12, err: 0.5, look: 22 } };
  function botAim(g, st, k) {
    if (g.t < st.next) return st.aim;
    st.next = g.t + k.react;
    let close = 0; for (const f of g.foes) if (f.bite && f.d < 15 && f.d > 0) close++;
    if (g.charge >= 1 && (close > 7 || (close && g.men.length < 7) || (g.boss && g.boss.on))) g.blast();
    if (g.champ && g.champ.ready && !g.wave && g.t > 5 && g.charge < 1 && (close > 9 || (close > 1 && g.men.length < 7) || (g.boss && g.boss.on && g.boss.time > 3))) g.cast();
    if (g.zones.length) {                                   // get out of the marked ground
      let bx = g.x, bc = 1e9; const spread = 0.47 * Math.sqrt(g.men.length);
      for (let x = -4; x <= 4; x += 0.5) { let c = Math.abs(x - g.x) * 0.05; for (const z of g.zones) c += z.r ? Math.max(0, z.r + spread * 0.6 - Math.abs(x - z.x)) * 0.5 : Math.max(0, Math.min(z.x1, x + spread) - Math.max(z.x0, x - spread)); if (c < bc) { bc = c; bx = x; } }
      return st.aim = bx + (st.r() - 0.5) * k.err * 0.5;
    }
    let threat = null, near = 1e9;
    for (const f of g.foes) if (f.bite && f.d < k.look && f.d > 0) { const c = f.d + Math.abs(f.x - g.x) * 0.8; if (c < near) { near = c; threat = f; } }
    let first = null;
    for (const q of g.gates) if (!q.used && q.d > 0 && (!first || q.d < first.d)) first = q;
    let best = null, bv = -1e9;
    if (first) for (const q of g.gates) if (q.row === first.row) {
      const v = q.v + Math.min(q.cap - q.v, g.men.length * 2.6 * g.gun * (q.d / 5) * 0.5 / q.per);
      if (v > bv) { bv = v; best = q; }
    }
    const wide = best && best.x1 - best.x0 > 6, bx = best && (best.x0 + best.x1) / 2;
    let x = g.x;
    if (best && best.d < 7) x = wide ? g.x : bx;
    else if (threat) x = threat.x;
    else if (best) x = wide ? 0 : bx;
    else { const c = g.crates.find(c => c.d > 8); if (c) x = c.x; else if (g.boss && !g.boss.dead) x = g.boss.x; }
    for (const h of g.holes) if (h.d < 9 && h.d + h.len > -3) x = h.x0 > 0 ? Math.min(x, h.x0 - 1.6) : Math.max(x, h.x1 + 1.6);
    x -= g.gust;
    for (const c of g.crates) if (c.d < 6 && c.d > -2 && Math.abs(x - c.x) < 2.6) x = c.x > 0 ? -1.5 : 1.5;
    return st.aim = x + (st.r() - 0.5) * k.err;
  }
  function play(spec, skill, seed, dt, kit, perks, champ) {
    const g = new S.Game(spec, kit || S.parKit(spec.level), !kit, perks || S.parPerks(spec.level), kit ? champ : S.parHero(spec.level, spec.champ)), st = { next: 0, aim: 0, r: S.rng(seed) }, k = SKILL[skill];
    while (!g.over && g.t < 240) { g.step(dt || 1 / 30, botAim(g, st, k)); g.events.length = 0; }
    return g;
  }
  const strain = g => g.over && g.over.won ? 1 - g.over.left / g.over.peak : 2 - g.progress;
  function rate(spec, runs, salt) { let s = 0; for (let i = 0; i < runs; i++) s += strain(play(spec, i % 2 ? 'weak' : 'ok', salt + i * 17 + 1)); return s / runs; }

  // Each draft is played by the bot; the next one is made a little stronger or weaker until the
  // strain lands on the target. Yields after every bot run so the work can be cut into slices.
  function* draft(level, heat, attempt, opt) {
    const want = target(heat); let best = null, push = startPush(level), lo = 0, hi = 0;
    for (let i = 0; i < DRAFTS; i++) {
      const spec = S.makeLevel(level, heat, level * 7919 + attempt * 613 + (i >> 1) * 101 + 7, push, opt);
      let got = 0;
      for (let q = 0; q < RUNS; q++) { got += strain(play(spec, q % 2 ? 'weak' : 'ok', i + q * 17 + 1)) / RUNS; if (q < RUNS - 1) yield best; }
      const off = Math.abs(got - want);
      if (!best || off < best.off) best = { off, got, want, push, spec };
      yield best;
      if (off < 0.035) break;
      if (got < want) lo = push; else hi = push;
      push = lo && hi && lo < hi ? (lo + hi) / 2 : got < want ? push * 1.3 : push / 1.3;
    }
    return best;
  }
  const startPush = level => level % S.CYCLE === 0 ? 1.1 + level * 0.02 : Math.min(2.8, 1.4 + level * 0.07);
  function choose(level, heat, attempt, opt) { let b; for (b of draft(level, heat, attempt || 0, opt)); return b; }
  // The daily: the same level for everyone on that date, with a set kit and its own twist, hero and place.
  const DAILY = 11;
  function daily(day) { return { twist: S.TWISTS[day % 4], hero: S.HEROES[(day >> 1) % 3], place: (day * 3 + 1) % 4, champ: H.LIST[(day * 5 + Math.floor(day / 12) + 2) % H.LIST.length].id }; }

  const api = { DAILY, daily, HEAT_START, DRAFTS, afterWin, afterLoss, target, draft, choose, play, strain, rate, botAim, SKILL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Director = api;
})(this);
