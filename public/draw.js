/* Tuval: komutları çizer (Painter) ve imleci komuta çevirir (Pad). */
class Painter {
  constructor(canvas, cache = false) {
    this.cache = cache; this.shots = []; this.cv = canvas; this.k = canvas.width / Ops.W;
    this.g = canvas.getContext("2d", { willReadFrequently: true });
    this.g.lineCap = this.g.lineJoin = "round";
    this.wipe();
  }
  wipe() { this.g.fillStyle = "#fff"; this.g.fillRect(0, 0, this.cv.width, this.cv.height); }
  /* Doldurma pahalıdır: her doldurmadan sonraki hali saklanır, geri alırken baştan çizilmez. */
  replay(ops) {
    if (this.src !== ops) { this.src = ops; this.shots = []; }
    this.shots = this.shots.filter(s => s.n <= ops.length);
    const start = ops.length - Ops.visible(ops).length, shot = this.shots.at(-1);
    let i = start;
    if (shot && shot.n > start) { this.g.drawImage(shot.cv, 0, 0); i = shot.n; } else this.wipe();
    for (; i < ops.length; i++) { this.op(ops[i]); if (ops[i].k === "f") this.keep(i + 1); }
  }
  keep(n) {
    if (!this.cache) return;
    const s = this.shots.length < 6 ? { cv: Object.assign(document.createElement("canvas"), { width: this.cv.width, height: this.cv.height }) } : this.shots.shift();
    s.n = n; s.cv.getContext("2d").drawImage(this.cv, 0, 0); this.shots.push(s);
  }
  /* Listeye yeni eklenmiş komutu ekrana yansıtır */
  live(ops, m) {
    if (m.k === "u" && ops.some(o => o.r)) this.src = null; // aradan çıkarılmış olabilir, saklananlar geçersiz
    if (m.k === "u" || m.k === "c") return this.replay(ops);
    const o = ops[ops.length - 1];
    this.op(o, m.k === "m" ? o.p.length - m.p.length : 0);
    if (m.k === "f" && this.src === ops) this.keep(ops.length);
  }
  op(o, from = 0) {
    if (o.k === "f") return this.fill(o);
    const g = this.g, k = this.k, p = o.p;
    g.strokeStyle = Ops.COLORS[o.c]; g.lineWidth = Ops.SIZES[o.s] * k;
    // Her parça ayrı çizilir: canlı gelen çizgiyle sonradan yeniden çizilen aynı pikselleri verir
    const one = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0 * k, y0 * k); g.lineTo(x1 * k, y1 * k); g.stroke(); };
    const seg = o.y ? (x0, y0, x1, y1) => { one(x0, y0, x1, y1); one(Ops.W - x0, y0, Ops.W - x1, y1); } : one; // simetri
    if (!from) seg(p[0], p[1], p[0] + .01, p[1]);
    for (let i = Math.max(2, from); i < p.length; i += 2) seg(p[i - 2], p[i - 1], p[i], p[i + 1]);
  }
  fill(o) {
    const W = this.cv.width, H = this.cv.height, img = this.g.getImageData(0, 0, W, H), d = img.data;
    const sx = Math.floor(o.p[0] * this.k), sy = Math.floor(o.p[1] * this.k), s = (sy * W + sx) * 4;
    const r = d[s], gr = d[s + 1], b = d[s + 2], c = parseInt(Ops.COLORS[o.c].slice(1), 16);
    const R = c >> 16, G = c >> 8 & 255, B = c & 255;
    if (Math.abs(r - R) + Math.abs(gr - G) + Math.abs(b - B) < 6) return;
    const hit = i => { const j = i * 4; return Math.abs(d[j] - r) + Math.abs(d[j + 1] - gr) + Math.abs(d[j + 2] - b) < 90; };
    const seen = new Uint8Array(W * H), stack = [sy * W + sx];
    while (stack.length) {
      let i = stack.pop();
      if (seen[i]) continue;
      const row = i - i % W, end = row + W;
      while (i > row && !seen[i - 1] && hit(i - 1)) i--;
      let up = false, down = false;
      for (; i < end && !seen[i] && hit(i); i++) {
        seen[i] = 1;
        const u = i - W, v = i + W;
        if (u >= 0) { const h = !seen[u] && hit(u); if (h && !up) stack.push(u); up = h; }
        if (v < seen.length) { const h = !seen[v] && hit(v); if (h && !down) stack.push(v); down = h; }
      }
    }
    // Bir piksel genişlet: çizgi kenarında beyaz hale kalmasın
    const put = i => { const j = i * 4; d[j] = R; d[j + 1] = G; d[j + 2] = B; };
    for (let i = 0; i < seen.length; i++) if (seen[i]) {
      put(i);
      const x = i % W;
      if (x > 0 && !seen[i - 1]) put(i - 1);
      if (x < W - 1 && !seen[i + 1]) put(i + 1);
      if (i >= W && !seen[i - W]) put(i - W);
      if (i + W < seen.length && !seen[i + W]) put(i + W);
    }
    this.g.putImageData(img, 0, 0);
  }
}

class Pad {
  constructor(canvas, emit) {
    this.cv = canvas; this.emit = emit; this.enabled = false;
    this.tool = "pen"; this.color = 0; this.size = 1; this.pid = null; this.buf = [];
    this.fx = new Set(); this.angle = this.slide = 0; this.rival = false; // rakibin sabotajı, sabotage-ui.js ayarlar
    canvas.addEventListener("pointerdown", e => this.down(e));
    canvas.addEventListener("pointermove", e => this.move(e));
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(t, e => this.up(e));
  }
  get busy() { return this.pid !== null; }
  pt(e) {
    // Ölçü kâğıttan alınır: tuval dönüyor olabilir, kâğıt sabittir
    const r = this.cv.parentElement.getBoundingClientRect(), c = Math.cos(this.angle), s = Math.sin(this.angle);
    const dx = e.clientX - r.left - r.width / 2 - this.slide * r.width, dy = e.clientY - r.top - r.height / 2;
    let x = (dx * c + dy * s) / r.width * Ops.W, y = (dy * c - dx * s) / r.height * Ops.H; // merkeze göre
    if (this.fx.has("ters")) { x = -x; y = -y; }
    if (this.fx.has("titrek")) { x += (Math.random() - .5) * 34; y += (Math.random() - .5) * 34; }
    const f = (v, m) => Math.max(-60, Math.min(m + 60, Math.round(v + m / 2)));
    return [f(x, Ops.W), f(y, Ops.H)];
  }
  /* Etki çizginin ortasında değişirse çizgi bölünür, kâğıt boyunca sıçramaz */
  setFx(list) {
    if (list.length === this.fx.size && list.every(x => this.fx.has(x))) return;
    this.flush(); this.fx = new Set(list); this.split = this.busy;
  }
  /* Yarım kâğıt: kapalı tarafta kalem işlemez */
  covered(e) {
    if (!this.fx.has("yarim")) return false;
    const r = this.cv.parentElement.getBoundingClientRect();
    return (e.clientX < r.left + r.width / 2) === (this.half === "left");
  }
  // "Kalem silgi oldu": kalem siler, silgi çizer
  get erasing() { return !this.rival &&  (this.tool === "eraser") !== this.fx.has("silgi"); }
  // Tek renk: rakip ne bıraktıysa o
  get ink() { return this.rival ? 0 : this.fx.has("tekrenk") ? this.only : this.color; }
  begin(p) {
    this.lastPt = p; this.run = 0; this.split = false;
    this.emit({ k: "b", c: this.erasing ? 2 : this.ink, s: this.rival ? 2 : this.fx.has("dev") ? Ops.SIZES.length - 1 : this.size, p, ...(this.fx.has("titrek") && { j: 1 }), ...(this.fx.has("simetri") && { y: 1 }) });
  }
  down(e) {
    if (!this.enabled || this.busy || e.button) return;
    e.preventDefault();
    const p = this.pt(e), hidden = this.covered(e);
    if (this.tool === "fill" && !this.rival) {
      if (hidden) return;
      return this.emit({ k: "f", c: this.ink, p: [Math.min(Ops.W - 1, Math.max(0, p[0])), Math.min(Ops.H - 1, Math.max(0, p[1]))] });
    }
    this.pid = e.pointerId;
    this.cv.setPointerCapture(e.pointerId);
    if (hidden) this.split = true; else this.begin(p); // kapalı tarafta başladıysa açık tarafa geçince çizer
    this.timer = setInterval(() => this.flush(), 40);
  }
  move(e) {
    if (e.pointerId !== this.pid) return;
    const list = e.getCoalescedEvents?.() || [];
    for (const c of list.length ? list : [e]) {
      if (this.covered(c)) { if (!this.split) { this.flush(); this.split = true; } continue; }
      const p = this.pt(c);
      if (this.split) { this.begin(p); continue; }
      const step = Math.abs(p[0] - this.lastPt[0]) + Math.abs(p[1] - this.lastPt[1]);
      if (step < 2) continue;
      if (this.fx.has("kuru") && this.run > 110) continue; // kalem kurudu: kaldırıp yeniden basmalı
      this.run += step;
      this.buf.push(p[0], p[1]); this.lastPt = p;
    }
  }
  flush() {
    while (this.buf.length) this.emit({ k: "m", p: this.buf.splice(0, Ops.LIMITS.chunk) });
  }
  up(e) {
    if (e && e.pointerId !== this.pid) return;
    clearInterval(this.timer); this.flush(); this.pid = null;
  }
  stop() { if (this.busy) { clearInterval(this.timer); this.buf = []; this.pid = null; } }
}
