/* Sabotaj paneli ve efektlerin ekrana yansıması. app.js'in yardımcılarını kullanır. */
const sab = { effect: null, fx: null, openAt: 0, coolUntil: 0, timer: null, frame: null };
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/* Rakipte panel, herkeste kâğıttaki etiket ve kedi, yalnızca ipucu veren şefte kalem/tahta etkisi */
const sabList = () => (words() ? Sabotage.word : Sabotage.draw);
function renderSabotage() {
  if (S !== sab.state) {
    sab.state = S; clearTimeout(sab.openTimer);
    const wait = S.sab?.openIn || 0; sab.openAt = Date.now() + wait;
    if (wait) sab.openTimer = setTimeout(() => { if (S) renderPanel(); }, wait + 60);
  }
  const s = S.sab, live = s?.effect && !S.held ? s.effect : null;
  const key = live && `${S.clue.id}:${live.type}`;
  if (key !== sab.key) {
    clearTimeout(sab.timer); sab.key = key; sab.effect = live;
    if (live) {
      sab.timer = setTimeout(() => { sab.effect = null; applyEffect(); renderPanel(); }, live.remaining);
      if (isDrawer()) Fx.play("zap");
    }
    applyEffect();
  } else if (isDrawer() !== sab.padOn) applyEffect();
  renderPanel();
}
function applyEffect() {
  const e = sab.effect, info = e && sabList()[e.type], tag = $("sabTag"), cv = $("canvas");
  const own = !!S && isDrawer(), fx = e && own ? e.type : null;
  sab.padOn = own; sab.fx = fx;
  pad.setFx(words() ? null : fx);
  $("boardWrap").dataset.fx = words() && fx ? fx : ""; $("wordInput").classList.toggle("mirror", fx === "tersyaz");
  if (fx !== "kacan") $("submitBtn").style.transform = "";
  tag.hidden = !e;
  if (e) {
    const bar = el("i"); bar.style.animationDuration = e.remaining + "ms";
    tag.replaceChildren(el("span", "", `${info.icon} ${e.by} ${info.said}`), bar);
  }
  cv.classList.toggle("ghost", pad.fx === "gorme");
  cv.classList.toggle("shiver", pad.fx === "titrek");
  $("cat").classList.toggle("walk", e?.type === "kedi" && !words());
  $("catBoard").classList.toggle("walk", e?.type === "kedi" && words());
  cancelAnimationFrame(sab.frame);
  if (pad.fx !== "don") { cv.style.transform = ""; pad.angle = 0; return; }
  const from = performance.now(), len = e.remaining;
  (function spin(now) {
    const t = Math.min(1, Math.max(0, (now - from) / len));
    // Az hareket isteyenlerde kâğıt dönmez, ters durur
    pad.angle = calm.matches ? Math.PI : t * Math.PI * 2;
    cv.style.transform = `rotate(${pad.angle}rad)`;
    if (pad.fx === "don") sab.frame = requestAnimationFrame(spin);
  })(from);
}
/* Kaçan düğme: üstüne gelince ya da basınca başka yere atlar */
function dodge() {
  const b = $("submitBtn"), r = $("tools").getBoundingClientRect();
  b.style.transform = `translate(${-Math.random() * Math.max(80, r.width - b.offsetWidth)}px, ${(Math.random() - .5) * 90}px) rotate(${(Math.random() - .5) * 40}deg)`;
}
for (const t of ["pointerenter", "pointerdown"]) $("submitBtn").addEventListener(t, () => { if (sab.fx === "kacan") dodge(); });
function renderPanel() {
  const box = $("sabPanel"), s = S?.sab, rival = s?.mine && !S.held && !S.objection;
  box.hidden = !rival; if (!rival) return;
  const drawing = S.phase === "drawing", list = drawing ? sabList() : Sabotage.sound;
  const purse = s.purse[me().team];
  const left = drawing ? Math.min(s.mine.draw, s.teamLeft) : s.mine.sound, cooling = sab.coolUntil > Date.now();
  const ink = words() ? Date.now() >= sab.openAt : Ops.hasInk(drawings[S.clue.id] || []);
  const why = drawing
    ? (!left ? (s.mine.draw ? "Bu ipucuna üç efekt atıldı." : "Efektini attın, sıra takım arkadaşlarında.") : !purse ? "Kasa boş. Doğru kart açınca dolar." : !ink ? (words() ? "Birazdan sabote edebilirsin." : "Çizmeye başlayınca sabote edebilirsin.") : sab.effect ? "Sabotaj sürüyor, bitince yenisini atarsın." : `Kasada ⚡${purse} var, bir efekt seç.`)
    : left ? `Düşünürken rahat bırakma, ${left} ses hakkın var.` : "Ses hakkın bitti.";
  const off = !left || (drawing && !purse) || (drawing ? !ink || !!sab.effect : cooling);
  // Aynı görünümü yeniden kurma: parmak basılıyken düğme kaybolmasın
  const sig = JSON.stringify([words(), drawing, why, off, purse, s.used]);
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  const head = el("p"), grid = el("div", "sab-grid");
  head.append(el("strong", "", drawing ? (words() ? "Şefi sabote et" : "Çizimi sabote et") : "Ses at"), document.createTextNode(" " + why));
  for (const [type, d] of Object.entries(list)) {
    const b = el("button", "sab-btn"), spent = drawing && s.used.includes(type);
    b.type = "button"; b.dataset.sab = type; b.disabled = off || spent || (drawing && d.cost > purse); b.classList.toggle("spent", spent);
    const ic = el("span", "", d.icon); ic.setAttribute("aria-hidden", "true");
    b.append(ic, el("small", "", d.name));
    if (drawing) { const c = el("i", "cost", "⚡".repeat(d.cost)); c.setAttribute("aria-label", `${d.cost} puan`); b.append(c); }
    b.onclick = () => throwIt(drawing, type);
    grid.append(b);
  }
  // Hak kalmadıysa düğmeler yer kaplamasın
  box.replaceChildren(head); if (left && (purse || !drawing)) box.append(grid);
}
async function throwIt(drawing, type) {
  if (drawing) return ask("sabotage", { type, clue: S.clue.id });
  sab.coolUntil = Date.now() + Sabotage.SOUND_GAP; renderPanel();
  setTimeout(() => { if (S) renderPanel(); }, Sabotage.SOUND_GAP + 30);
  const r = await ask("noise", { type, clue: S.clue.id });
  if (!r.ok) sab.coolUntil = 0;
  else if (S?.sab?.mine) S.sab.mine.sound = r.left;
  if (S) renderPanel();
}
socket.on("draw", () => { if (S?.sab?.mine) renderPanel(); });
/* Sesi kapalı olan da görsün diye tahtada bir çıkartma belirir */
socket.on("noise", ({ type, by }) => {
  const d = Sabotage.sound[type];
  if (!d || !S || S.phase !== "guessing") return;
  Fx.play(type);
  const n = el("div", "noise"); n.append(el("span", "", d.icon), el("b", "", by));
  n.style.left = 12 + Math.random() * 66 + "%"; n.style.top = 10 + Math.random() * 60 + "%";
  $("noises").append(n); setTimeout(() => n.remove(), 2200);
});
