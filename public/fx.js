/* Kısa ses efektleri: dosya yok, tarayıcıda üretilir. */
const Fx = (() => {
  let ctx = null, muted = false;
  try { muted = localStorage.getItem("muted") === "1"; } catch { /* depolama kapalı */ }
  // Tarayıcılar ses için önce bir dokunuş ister
  addEventListener("pointerdown", () => {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    ctx ||= new A(); if (ctx.state === "suspended") ctx.resume();
  }, { capture: true });
  function note(freq, at, len, { type = "triangle", vol = .16, to = freq } = {}) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + .02);
  }
  /* Zarfı ve süzgeci olan genel ses: freq [[zaman, Hz], ...] noktalarından geçer */
  function voice(points, { type = "sawtooth", vol = .12, filter, q = 1, at = 0, wob = 0, wobHz = 6 } = {}) {
    const t = ctx.currentTime + at, len = points.at(-1)[0], o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(points[0][1], t);
    for (const [x, f] of points.slice(1)) o.frequency.linearRampToValueAtTime(f, t + x);
    if (wob) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = wobHz; lg.gain.value = wob; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + len); }
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(.03, len / 4));
    g.gain.setValueAtTime(vol, t + len * .75); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    let end = o;
    if (filter) { const b = ctx.createBiquadFilter(); b.type = filter[0]; b.frequency.value = filter[1]; b.Q.value = q; end = o.connect(b); }
    end.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + .02);
    return g;
  }
  function thump(at, freq, vol, len = .14) { note(freq, at, len, { type: "sine", vol, to: freq * .45 }); }
  const S = {
    shield: () => { note(880, 0, .5, { vol: .14 }); note(1320, .02, .6, { vol: .1 }); note(1760, .05, .7, { type: "sine", vol: .08 }); },
    cup: () => { [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => { const at = [0, .13, .26, .39, .62, .85, .98, 1.12][i]; note(f, at, i === 7 ? 1.1 : .2, { vol: .17 }); note(f / 2, at, i === 7 ? 1.1 : .2, { type: "sawtooth", vol: .05 }); }); },
    zap: () => { note(1200, 0, .3, { type: "square", vol: .05, to: 120 }); note(90, .08, .3, { type: "sawtooth", vol: .08, to: 50 }); },
    korna: () => { for (const [at, len] of [[0, .14], [.2, .14], [.4, .75]]) for (const f of [415, 419, 523]) voice([[0, f], [len, f * .985]], { at, vol: .07, filter: ["lowpass", 2600] }); },
    sinek: () => { voice([[0, 205], [.5, 240], [1, 190], [1.6, 262], [2.2, 180], [2.6, 215]], { vol: .13, wob: 14, wobHz: 23, filter: ["bandpass", 900], q: .8 }); voice([[0, 208], [.5, 243], [1, 193], [1.6, 266], [2.2, 183], [2.6, 219]], { vol: .08, wob: 9, wobHz: 31 }); },
    horoz: () => { const o = { vol: .2, filter: ["bandpass", 1500], q: 1.4, wob: 12, wobHz: 28 }; voice([[0, 480], [.08, 700], [.17, 620]], { ...o, at: 0 }); voice([[0, 620], [.07, 820], [.15, 700]], { ...o, at: .24 }); voice([[0, 700], [.14, 1020], [.6, 940], [.95, 480]], { ...o, at: .45 }); },
    telefon: () => { for (const s of [0, .95]) for (let i = 0; i < 12; i++) note(i % 2 ? 1180 : 1480, s + i * .05, .06, { type: "square", vol: .15 }); },
    kapi: () => { for (const s of [0, .22, .44, 1]) { thump(s, 190, .4); thump(s, 420, .14, .05); } },
    gaz: () => { const p = [[0, 105]]; for (let x = .06; x < 1.1; x += .06) p.push([x, 62 + Math.random() * 55]); p.push([1.25, 45]); voice(p, { vol: .3, wob: 22, wobHz: 34, filter: ["lowpass", 520], q: 3 }); },
    kalp: () => { let s = 0; for (const gap of [.85, .72, .6, .5, .42]) { thump(s, 95, .5, .16); thump(s + .17, 75, .4, .16); note(190, s, .06, { vol: .06, to: 120 }); s += gap; } },
    kahkaha: () => { [340, 330, 345, 315, 300, 280, 250].forEach((f, i) => { const o = { at: i * .17, vol: .42, q: 2.2, wob: 8, wobHz: 18 }; voice([[0, f * .85], [.04, f * 1.15], [.13, f * .8]], { ...o, filter: ["bandpass", 850] }); voice([[0, f * .85], [.04, f * 1.15], [.13, f * .8]], { ...o, vol: .26, filter: ["bandpass", 1350] }); }); },
    flip: () => note(300, 0, .09, { to: 620, vol: .08 }),
    good: () => { note(523, 0, .14); note(784, .1, .28); },
    neutral: () => note(330, 0, .3, { to: 262 }),
    bad: () => { note(311, 0, .2, { type: "square", vol: .06 }); note(208, .16, .38, { type: "square", vol: .06 }); },
    assassin: () => { note(110, 0, 1.5, { type: "sawtooth", vol: .2, to: 28 }); note(116, 0, 1.3, { type: "sawtooth", vol: .16, to: 31 }); note(880, 0, .5, { to: 110, vol: .1 }); },
    win: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * .12, i === 3 ? .7 : .2)),
    clue: () => { note(659, 0, .12); note(880, .1, .2); },
    mine: () => { note(587, 0, .14); note(587, .17, .14); note(880, .34, .3); },
    objection: () => { note(440, 0, .15, { type: "square", vol: .06 }); note(440, .2, .25, { type: "square", vol: .06 }); },
    tick: () => note(1000, 0, .04, { vol: .06 })
  };
  return {
    play(name, delay = 0) { if (delay) return void setTimeout(() => this.play(name), delay); if (ctx && ctx.state === "running" && !muted) S[name](); },
    get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.setItem("muted", muted ? "1" : "0"); } catch { /* yoksay */ } if (!muted) this.play("clue"); }
  };
})();
