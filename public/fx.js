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
  const S = {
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
