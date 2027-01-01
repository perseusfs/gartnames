/* Kısa ses efektleri: dosya yok, tarayıcıda üretilir. */
const Fx = (() => {
  let ctx = null, master = null, noise = null;
  // Tarayıcılar ses için önce bir dokunuş ister
  addEventListener("pointerdown", () => {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    if (!ctx) {
      ctx = new A();
      // Yüksek ses patlamasın diye çıkışta sınırlayıcı var
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .12;
      master = ctx.createGain(); master.gain.value = 2.8; master.connect(lim).connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
  }, { capture: true });
  function note(freq, at, len, { type = "triangle", vol = .16, to = freq } = {}) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + .02);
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
    end.connect(g).connect(master); o.start(t); o.stop(t + len + .02);
    return g;
  }
  /* Hışırtı: patlama ve alkış için süzülmüş gürültü */
  function hiss(at, len, vol, filter, q = 1) {
    if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const t = ctx.currentTime + at, n = ctx.createBufferSource(), g = ctx.createGain(), b = ctx.createBiquadFilter();
    n.buffer = noise; b.type = filter[0]; b.frequency.setValueAtTime(filter[1], t); if (filter[2]) b.frequency.exponentialRampToValueAtTime(filter[2], t + len); b.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    n.connect(b).connect(g).connect(master); n.start(t, Math.random() * .3); n.stop(t + len);
  }
  function thump(at, freq, vol, len = .14) { note(freq, at, len, { type: "sine", vol, to: freq * .45 }); }
  const S = {
    siren: () => voice([[0, 620], [.45, 1150], [.9, 620], [1.35, 1150], [1.8, 620], [2.25, 1150], [2.7, 620]], { type: "square", vol: .09, filter: ["lowpass", 2400] }),
    kopek: () => { for (const s of [0, .32, .95, 1.27]) { voice([[0, 260], [.05, 560], [.17, 190]], { at: s, vol: .34, filter: ["bandpass", 850], q: .9 }); hiss(s, .1, .12, ["bandpass", 1400]); } },
    bebek: () => { for (const s of [0, .95, 1.9]) { const o = { at: s, vol: .3, wob: 16, wobHz: 9, q: 1.6 }; voice([[0, 400], [.16, 640], [.5, 590], [.78, 380]], { ...o, filter: ["bandpass", 1150] }); voice([[0, 400], [.16, 640], [.5, 590], [.78, 380]], { ...o, vol: .15, filter: ["bandpass", 2700] }); } },
    patlama: () => { hiss(0, 1.9, .5, ["lowpass", 2600, 90]); thump(0, 120, .5, .7); thump(.05, 62, .4, 1.2); },
    spill: () => { hiss(0, .8, .3, ["lowpass", 1400, 200]); for (let i = 0; i < 6; i++) note(520 - i * 50, .1 + i * .09, .12, { type: "sine", vol: .12, to: 200 }); },
    freeze: () => { [1900, 1500, 2300, 1200].forEach((f, i) => note(f, i * .07, .5, { type: "sine", vol: .1, to: f * .8 })); hiss(0, .9, .12, ["highpass", 5200]); note(140, .25, .7, { vol: .14, to: 60 }); },
    wipe: () => { voice([[0, 1400], [.7, 90]], { vol: .16, filter: ["lowpass", 2000] }); for (let i = 0; i < 5; i++) note(1000, .75 + i * .11, .06, { type: "square", vol: .08 }); },
    shield: () => { note(880, 0, .5, { vol: .14 }); note(1320, .02, .6, { vol: .1 }); note(1760, .05, .7, { type: "sine", vol: .08 }); },
    cup: () => { [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => { const at = [0, .13, .26, .39, .62, .85, .98, 1.12][i]; note(f, at, i === 7 ? 1.1 : .2, { vol: .17 }); note(f / 2, at, i === 7 ? 1.1 : .2, { type: "sawtooth", vol: .05 }); }); },
    zap: () => { note(1200, 0, .3, { type: "square", vol: .05, to: 120 }); note(90, .08, .3, { type: "sawtooth", vol: .08, to: 50 }); },
    korna: () => { for (const [at, len] of [[0, .14], [.2, .14], [.4, .75]]) for (const f of [415, 419, 523]) voice([[0, f], [len, f * .985]], { at, vol: .07, filter: ["lowpass", 2600] }); },
    horoz: () => { const o = { vol: .2, filter: ["bandpass", 1500], q: 1.4, wob: 12, wobHz: 28 }; voice([[0, 480], [.08, 700], [.17, 620]], { ...o, at: 0 }); voice([[0, 620], [.07, 820], [.15, 700]], { ...o, at: .24 }); voice([[0, 700], [.14, 1020], [.6, 940], [.95, 480]], { ...o, at: .45 }); },
    gaz: () => { const p = [[0, 105]]; for (let x = .06; x < 1.1; x += .06) p.push([x, 62 + Math.random() * 55]); p.push([1.25, 45]); voice(p, { vol: .3, wob: 22, wobHz: 34, filter: ["lowpass", 520], q: 3 }); },
    kahkaha: () => { [340, 330, 345, 315, 300, 280, 250].forEach((f, i) => { const o = { at: i * .17, vol: .42, q: 2.2, wob: 8, wobHz: 18 }; voice([[0, f * .85], [.04, f * 1.15], [.13, f * .8]], { ...o, filter: ["bandpass", 850] }); voice([[0, f * .85], [.04, f * 1.15], [.13, f * .8]], { ...o, vol: .26, filter: ["bandpass", 1350] }); }); },
    torba: () => { for (let i = 0; i < 28; i++) note(620 + Math.random() * 700, i * .135 + Math.random() * .05, .05, { vol: .035 + Math.random() * .03 }); },
    cikti: () => { note(392, 0, .1, { vol: .1 }); note(587, .09, .12, { vol: .12 }); note(784, .19, .35, { vol: .14 }); },
    flip: () => note(300, 0, .09, { to: 620, vol: .08 }),
    good: () => { note(523, 0, .14); note(784, .1, .28); },
    neutral: () => note(330, 0, .3, { to: 262 }),
    bad: () => { note(311, 0, .2, { type: "square", vol: .12 }); note(208, .16, .38, { type: "square", vol: .12 }); },
    assassin: () => { note(110, 0, 1.5, { type: "sawtooth", vol: .2, to: 28 }); note(116, 0, 1.3, { type: "sawtooth", vol: .16, to: 31 }); note(880, 0, .5, { to: 110, vol: .1 }); },
    win: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * .12, i === 3 ? .7 : .2)),
    clue: () => { note(659, 0, .12); note(880, .1, .2); },
    mine: () => { note(587, 0, .14); note(587, .17, .14); note(880, .34, .3); },
    objection: () => { note(440, 0, .15, { type: "square", vol: .06 }); note(440, .2, .25, { type: "square", vol: .06 }); },
    tick: () => note(1000, 0, .05, { vol: .14 })
  };
  return {
    play(name, delay = 0) { if (delay) return void setTimeout(() => this.play(name), delay); if (ctx && ctx.state === "running") S[name](); },
  };
})();
