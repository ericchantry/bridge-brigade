/* The soundtrack: one looping track per place, a boss track, a gold rush track and a menu theme.
   Tracks fade into each other. A track listed in TRACKS but missing from music/ simply stays silent. */
(function () {
  'use strict';
  // from, to: the loop in seconds, cut on a bar line so the repeat cannot be heard
  const TRACKS = {
    home: { from: 0.1000, to: 38.5006, gain: 0.98 },
    sea: { from: 0.1000, to: 30.1000, gain: 0.90 },
    snow: { from: 0.1000, to: 38.5000, gain: 0.90 },
    lava: { from: 0.1000, to: 36.2651, gain: 1.08 },
    city: { from: 0.1000, to: 46.1800, gain: 0.85 },
    boss: { from: 0.1000, to: 32.1114, gain: 0.99 },
    gold: { from: 0.1000, to: 48.1000, gain: 0.86 }
  };
  const FADE = 1.1, LEVEL = 0.34, KEEP = 3;
  let ac = null, bus = null, low = null, on = true, want = '', now = null; const got = new Map();
  function attach(context, out) {
    if (ac || !context) return; ac = context; bus = ac.createGain(); low = ac.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 20000;
    bus.gain.value = on ? LEVEL : 0; bus.connect(low).connect(out); if (want) { const w = want; want = ''; play(w); }
  }
  function load(name) {
    if (!got.has(name)) got.set(name, fetch('music/' + name + '.mp3').then(r => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).catch(() => { got.delete(name); return null; }));
    else { const p = got.get(name); got.delete(name); got.set(name, p); }                       // most recently used goes last
    while (got.size > KEEP) got.delete(got.keys().next().value);                                // decoded music is large: keep only a few
    return got.get(name);
  }
  function drop(t) { const g = t.gain.gain, n = ac.currentTime; g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(0, n + FADE); t.src.stop(n + FADE + 0.05); }
  async function play(name) {
    if (name === want) return; want = name; if (!ac || !on) return;
    const buf = TRACKS[name] ? await load(name) : null; if (want !== name || !on) return;       // something newer was asked for meanwhile
    if (now) { drop(now); now = null; } if (!buf) return;
    const t = TRACKS[name], src = ac.createBufferSource(), gain = ac.createGain(), n = ac.currentTime; src.buffer = buf; src.loop = true; src.loopStart = t.from; src.loopEnd = Math.min(t.to, buf.duration);
    gain.gain.setValueAtTime(0, n); gain.gain.linearRampToValueAtTime(t.gain || 1, n + FADE * 0.6); src.connect(gain).connect(bus); src.start(n, t.from); now = { src, gain };
  }
  function enable(v) { on = v; if (!ac) return; bus.gain.setTargetAtTime(v ? LEVEL : 0, ac.currentTime, 0.08); if (v) { const w = want; want = ''; play(w); } else if (now) { drop(now); now = null; } }
  function muffle(v) { if (ac) low.frequency.setTargetAtTime(v ? 650 : 20000, ac.currentTime, 0.12); }   // paused: the music goes underwater
  function duck(sec) { if (!ac || !on) return; const g = bus.gain, n = ac.currentTime; g.cancelScheduledValues(n); g.setTargetAtTime(LEVEL * 0.3, n, 0.04); g.setTargetAtTime(LEVEL, n + sec, 0.35); }
  window.Music = { TRACKS, attach, play, enable, muffle, duck, get playing() { return now ? want : ''; } };
})();
