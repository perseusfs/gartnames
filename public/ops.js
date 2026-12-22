/* Çizim komutları. Sunucu ve tarayıcı aynı dosyayı kullanır; böylece herkes aynı resmi görür. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Ops = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const W = 800, H = 500;
  const COLORS = ["#1b1b2f", "#7d8296", "#ffffff", "#e0393e", "#ff8a1f", "#ffd12e", "#3aa655", "#1f7ae0", "#7fd0f5", "#8a4fd3", "#ff8fc0", "#8b5a35"];
  const SIZES = [4, 10, 22, 48];
  const LIMITS = { ops: 1500, coords: 60000, fills: 60, chunk: 400 };

  const int = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
  function validPoints(p, max) {
    if (!Array.isArray(p) || p.length < 2 || p.length > max || p.length % 2) return false;
    for (let i = 0; i < p.length; i += 2) {
      if (!Number.isInteger(p[i]) || !Number.isInteger(p[i + 1])) return false;
      if (p[i] < -60 || p[i] > W + 60 || p[i + 1] < -60 || p[i + 1] > H + 60) return false;
    }
    return true;
  }

  /* Komutu ops listesine uygular; geçersizse ya da sınır aşıldıysa false döner.
     b: çizgi başlat, m: çizgiyi sürdür, f: doldur, c: temizle, u: geri al */
  function apply(ops, m) {
    if (!m || typeof m !== "object") return false;
    if (m.k === "u") { return ops.length ? (ops.pop(), true) : false; }
    if (m.k === "m") {
      const last = ops[ops.length - 1];
      if (!last || last.k !== "s" || !validPoints(m.p, LIMITS.chunk)) return false;
      if (coords(ops) + m.p.length > LIMITS.coords) return false;
      for (const v of m.p) last.p.push(v);
      return true;
    }
    if (ops.length >= LIMITS.ops) return false;
    if (m.k === "c") { ops.push({ k: "c" }); return true; }
    if (!int(m.c, COLORS.length) || !validPoints(m.p, 2)) return false;
    if (m.k === "b") {
      if (!int(m.s, SIZES.length)) return false;
      ops.push({ k: "s", c: m.c, s: m.s, p: [m.p[0], m.p[1]] });
      return true;
    }
    if (m.k === "f") {
      if (m.p[0] < 0 || m.p[0] >= W || m.p[1] < 0 || m.p[1] >= H) return false;
      if (ops.filter(o => o.k === "f").length >= LIMITS.fills) return false;
      ops.push({ k: "f", c: m.c, p: [m.p[0], m.p[1]] });
      return true;
    }
    return false;
  }
  /* Dışarıdan gelen listeyi baştan doğrulayarak kurar; bozuksa null */
  function rebuild(list) {
    const out = [];
    for (const o of list) {
      if (!o || typeof o !== "object") return null;
      if (o.k !== "s") { if (!apply(out, o.k === "f" ? { k: "f", c: o.c, p: o.p } : { k: o.k === "c" ? "c" : "?" })) return null; continue; }
      if (!Array.isArray(o.p) || !apply(out, { k: "b", c: o.c, s: o.s, p: o.p.slice(0, 2) })) return null;
      for (let i = 2; i < o.p.length; i += LIMITS.chunk) if (!apply(out, { k: "m", p: o.p.slice(i, i + LIMITS.chunk) })) return null;
    }
    return out;
  }
  function coords(ops) { let n = 0; for (const o of ops) if (o.p) n += o.p.length; return n; }
  /* Son temizlemeden sonraki komutlar */
  function visible(ops) {
    let i = ops.length;
    while (i > 0 && ops[i - 1].k !== "c") i--;
    return ops.slice(i);
  }
  const hasInk = ops => visible(ops).some(o => COLORS[o.c] !== "#ffffff");
  return { W, H, COLORS, SIZES, LIMITS, apply, rebuild, visible, hasInk };
});
