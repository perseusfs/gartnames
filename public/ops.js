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
    if (m.k === "u") { // rakibin çizdikleri geri alınmaz
      let i = ops.length - 1;
      while (i >= 0 && ops[i].r) i--;
      return i >= 0 ? (ops.splice(i, 1), true) : false;
    }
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
      ops.push({ k: "s", c: m.c, s: m.s, p: [m.p[0], m.p[1]], ...flags(m) });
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
      if (!Array.isArray(o.p) || !apply(out, { k: "b", c: o.c, s: o.s, p: o.p.slice(0, 2), ...flags(o) })) return null;
      for (let i = 2; i < o.p.length; i += LIMITS.chunk) if (!apply(out, { k: "m", p: o.p.slice(i, i + LIMITS.chunk) })) return null;
    }
    return out;
  }
  /* r: rakibin çizdiği, j: titreyen elle, y: aynasıyla birlikte */
  const flags = m => ({ ...(m.r && { r: 1 }), ...(m.j && { j: 1 }), ...(m.y && { y: 1 }) });
  /* ---- mürekkep ---- çizginin uzunluğu kadar harcanır. Beyaz ve rakibin çizdiği bedava, geri alınca geri gelir. */
  const INK = { az: 2800, normal: 4500, sinirsiz: 0 };
  function cost(o) {
    if (o.r || o.c === 2 || o.k === "c") return 0;
    if (o.k === "f") return 200;
    let n = 0;
    for (let i = 2; i < o.p.length; i += 2) n += Math.hypot(o.p[i] - o.p[i - 2], o.p[i + 1] - o.p[i - 1]);
    return 12 + n * (o.j ? .35 : 1);
  }
  const inkUsed = ops => ops.reduce((n, o) => n + cost(o), 0);
  /* Kalan mürekkep. lost: dökülen (doldurulduysa eksi) */
  const inkLeft = (ops, limit, lost = 0) => (limit ? Math.max(0, Math.min(limit, limit - lost - inkUsed(ops))) : Infinity);
  /* Leke: birkaç kalın noktadan oluşur */
  function splat(x, y, rnd = Math.random) {
    const near = (v, max, r) => Math.max(0, Math.min(max, Math.round(v + (rnd() - .5) * r))), out = [], p = [x, y];
    for (let i = 0; i < 9; i++) p.push(near(x, W, 78), near(y, H, 78));
    out.push({ k: "s", c: 0, s: 3, p, r: 1 });
    for (let i = 0; i < 4; i++) out.push({ k: "s", c: 0, s: 2, p: [near(x, W, 230), near(y, H, 200)], r: 1 });
    return out;
  }
  function coords(ops) { let n = 0; for (const o of ops) if (o.p) n += o.p.length; return n; }
  /* Son temizlemeden sonraki komutlar */
  function visible(ops) {
    let i = ops.length;
    while (i > 0 && ops[i - 1].k !== "c") i--;
    return ops.slice(i);
  }
  const hasInk = ops => visible(ops).some(o => !o.r && o.k !== "c" && COLORS[o.c] !== "#ffffff");
  return { W, H, COLORS, SIZES, LIMITS, INK, apply, rebuild, visible, hasInk, inkUsed, inkLeft, splat };
});
