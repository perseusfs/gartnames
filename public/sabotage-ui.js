/* Sabotaj paneli, kalkan ve efektlerin ekrana yansıması. app.js'in yardımcılarını kullanır. */
const sab = { effect: null, fx: null, openAt: 0, coolUntil: 0, timer: null, frame: null };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const isGuesser = () => S.phase === "guessing" && !S.held && !S.objection && me().team === S.turn && me().role === "agent";
const isVictim = e => (e.where === "agent" ? isGuesser() : isDrawer());

/* Rakipte panel, herkeste kâğıttaki etiket ve kedi, yalnızca hedefte kalem/tahta etkisi */
function renderSabotage() {
  if (S !== sab.state) {
    sab.state = S; clearTimeout(sab.openTimer);
    const wait = S.sab?.openIn || 0; sab.openAt = Date.now() + wait;
    if (wait) sab.openTimer = setTimeout(() => { if (S) renderPanel(); }, wait + 60);
  }
  const s = S.sab, live = s?.effect && !S.held ? s.effect : null;
  const key = live && `${S.clue.id}:${live.where}:${live.type}`;
  if (key !== sab.key) {
    clearTimeout(sab.timer); sab.key = key; sab.effect = live;
    if (live) {
      sab.timer = setTimeout(() => { sab.effect = null; applyEffect(); renderPanel(); }, live.remaining);
      if (live.type === "sure") Fx.play("wipe"); else if (isVictim(live)) Fx.play("zap");
    }
    applyEffect();
  } else if (sab.effect && isVictim(sab.effect) !== sab.own) applyEffect();
  // Kalkan ilk kez tetiklendi: herkese göster
  const hit = s?.blocked, hitKey = hit && `${S.clue.id}`;
  if (hit && sab.blockKey !== hitKey && !S.held) {
    const d = Sabotage.SHIELD[hit.kind], fx = Sabotage[hit.where][hit.type];
    sticker(d.icon, hit.kind === "ayna" ? `${fx.name} rakibe geri dönüyor!` : `${fx.name} boşa gitti!`); Fx.play("shield");
  }
  if (hitKey) sab.blockKey = hitKey;
  renderPanel();
}
function applyEffect() {
  const e = sab.effect, info = e && Sabotage[e.where][e.type], tag = $("sabTag"), cv = $("canvas");
  const own = !!(S && e && isVictim(e)), fx = own ? e.type : null, pen = own && e.where === "draw" ? fx : null, desk = own && e.where !== "draw" ? fx : null;
  sab.own = own; sab.fx = own && e.where === "word" ? fx : null; sab.desk = desk;
  pad.setFx(pen);
  $("boardWrap").dataset.fx = desk || "";
  $("paper").classList.toggle("covered", desk === "ortu");
  $("wordInput").classList.toggle("mirror", sab.fx === "tersyaz");
  if (sab.fx !== "kacan") $("submitBtn").style.transform = "";
  tag.hidden = !e;
  if (e) {
    const bar = el("i"); bar.style.animationDuration = e.remaining + "ms";
    tag.replaceChildren(el("span", "", `${info.icon} ${e.by} ${info.said}`), bar);
  }
  cv.classList.toggle("ghost", pen === "gorme");
  cv.classList.toggle("shiver", pen === "titrek");
  const cat = e?.type === "kedi";
  if (cat) document.body.style.setProperty("--walk", e.remaining + "ms");
  $("cat").classList.toggle("walk", cat && e.where === "draw");
  $("catBoard").classList.toggle("walk", cat && e.where !== "draw");
  mixCards(desk === "karisik");
  cards.forEach((b, i) => { if (S?.cards[i]) b.firstChild.textContent = wordText(S.cards[i].word); });
  cancelAnimationFrame(sab.frame);
  if (pen !== "don") { cv.style.transform = ""; pad.angle = 0; return; }
  const from = performance.now(), len = e.remaining;
  (function spin(now) {
    const t = Math.min(1, Math.max(0, (now - from) / len));
    // Az hareket isteyenlerde kâğıt dönmez, ters durur
    pad.angle = calm.matches ? Math.PI : t * Math.PI * 2;
    cv.style.transform = `rotate(${pad.angle}rad)`;
    if (pad.fx === "don") sab.frame = requestAnimationFrame(spin);
  })(from);
}
/* Eksik harfler: kartın kendisi değişmez, yalnızca ekrandaki yazı */
function wordText(w) { return sab.desk === "sesli" ? w.replace(/[aeıioöuüâîûAEIİOÖUÜ]/g, "·") : w; }
/* Karışan kartlar: kartlar yer değiştirir, numaraları değişmez; dokunduğun kart yine doğru karttır */
function mixCards(on) {
  if (on === !!sab.mixed) return;
  sab.mixed = on;
  const at = cards.map(b => b.getBoundingClientRect());
  const order = cards.map((_, i) => i).sort(() => Math.random() - .5);
  cards.forEach((b, i) => { b.style.order = on ? order[i] : ""; });
  if (!calm.matches) cards.forEach((b, i) => {
    const r = b.getBoundingClientRect();
    b.animate([{ transform: `translate(${at[i].left - r.left}px,${at[i].top - r.top}px)` }, { transform: "none" }], { duration: 550, easing: "ease-in-out" });
  });
}
/* Fener: ışık parmağı ya da imleci izler */
for (const t of ["pointermove", "pointerdown"]) $("boardWrap").addEventListener(t, e => {
  const r = $("boardWrap").getBoundingClientRect();
  $("boardWrap").style.setProperty("--x", e.clientX - r.left + "px"); $("boardWrap").style.setProperty("--y", e.clientY - r.top + "px");
});
/* Kaçan düğme: üstüne gelince ya da basınca başka yere atlar */
function dodge() {
  const b = $("submitBtn"), r = $("tools").getBoundingClientRect();
  b.style.transform = `translate(${-Math.random() * Math.max(80, r.width - b.offsetWidth)}px, ${(Math.random() - .5) * 90}px) rotate(${(Math.random() - .5) * 40}deg)`;
}
for (const t of ["pointerenter", "pointerdown"]) $("submitBtn").addEventListener(t, () => { if (sab.fx === "kacan") dodge(); });

function renderPanel() {
  const box = $("sabPanel"), s = S?.sab, idle = !s || S.held || S.objection;
  const make = !idle && (s.mine ? attackPanel(s) : s.shield && !isDrawer() && shieldPanel(s));
  box.hidden = !make; if (!make) { box.dataset.sig = ""; return; }
  // Aynı görünümü yeniden kurma: parmak basılıyken düğme kaybolmasın
  if (box.dataset.sig === make.sig) return;
  box.dataset.sig = make.sig; box.replaceChildren(...make.build());
}
function headline(title, text) {
  const head = el("p"); head.append(el("strong", "", title), document.createTextNode(" " + text)); return head;
}
function costTag(n) { const c = el("i", "cost", "⚡".repeat(n)); c.setAttribute("aria-label", `${n} puan`); return c; }
function shieldPanel(s) {
  const purse = s.purse[me().team], up = s.shield.kind;
  if (!up && purse < 2) return null;
  return { sig: JSON.stringify(["kalkan", up, s.shield.by, purse, !!s.blocked]), build() {
    if (up) return [headline(`${Sabotage.SHIELD[up].icon} ${Sabotage.SHIELD[up].name}`, s.blocked ? "işini yaptı." : `hazır, ${s.shield.by} kurdu. Rakip bilmiyor.`)];
    const row = el("div", "shield-row");
    for (const [kind, d] of Object.entries(Sabotage.SHIELD)) {
      const b = el("button", "sab-btn wide"); b.type = "button"; b.dataset.shield = kind; b.disabled = d.cost > purse;
      b.append(el("span", "", d.icon), el("small", "", kind === "ayna" ? "Ayna: ilk sabotaj onlara döner" : "Kalkan: ilk sabotaj boşa gider"), costTag(d.cost));
      b.onclick = () => ask("shield", { kind, clue: S.clue.id }); row.append(b);
    }
    return [headline("Kendinizi koruyun", `Kasada ⚡${purse} var.`), row];
  } };
}
function attackPanel(s) {
  const guess = s.stage === "agent", list = Sabotage[s.stage], purse = s.purse[me().team];
  const left = Math.min(s.mine.draw, s.teamLeft), ready = s.stage === "draw" ? Ops.hasInk(drawings[S.clue.id] || []) : Date.now() >= sab.openAt;
  const why = !left ? (s.mine.draw ? "Takımın efekt sınırına ulaştı." : "Efektini attın, sıra takım arkadaşlarında.") : !purse ? "Kasa boş. Doğru kart açınca dolar."
    : !ready ? (s.stage === "draw" ? "Çizmeye başlayınca sabote edebilirsin." : "Birazdan sabote edebilirsin.") : sab.effect ? "Sabotaj sürüyor, bitince yenisini atarsın." : `Kasada ⚡${purse} var, bir efekt seç.`;
  const off = !ready || !!sab.effect, cooling = sab.coolUntil > Date.now();
  return { sig: JSON.stringify([s.stage, S.clue.id, why, off, purse, s.used, s.mine.sound, cooling]), build() {
    const out = [headline(guess ? "Ajanları şaşırt" : s.stage === "word" ? "Şefi sabote et" : "Çizimi sabote et", why)];
    // Hak ya da puan kalmadıysa düğmeler yer kaplamasın
    if (left && purse) {
      const grid = el("div", "sab-grid");
      for (const [type, d] of Object.entries(list)) {
        const b = el("button", "sab-btn"), spent = s.used.includes(type), ic = el("span", "", d.icon);
        b.type = "button"; b.dataset.sab = type; b.disabled = off || spent || d.cost > purse; b.classList.toggle("spent", spent); ic.setAttribute("aria-hidden", "true");
        b.append(ic, el("small", "", type === "sure" ? "Süreyi sil: 5 saniyesi kalır" : d.name), costTag(d.cost));
        b.onclick = () => ask("sabotage", { type, clue: S.clue.id }); grid.append(b);
      }
      out.push(grid);
    }
    if (guess) {
      const wrap = el("div", "sound-row"), row = el("div", "sounds"); wrap.append(el("small", "", s.mine.sound ? `Ses at, bedava. ${s.mine.sound} hakkın var.` : "Ses hakkın bitti."));
      if (s.mine.sound) for (const [type, d] of Object.entries(Sabotage.sound)) {
        const b = el("button", "sound-btn", d.icon); b.type = "button"; b.dataset.sab = type; b.title = d.name; b.setAttribute("aria-label", d.name); b.disabled = cooling;
        b.onclick = () => throwSound(type); row.append(b);
      }
      wrap.append(row); row.onscroll = () => { sab.scroll = row.scrollLeft; };
      requestAnimationFrame(() => { row.scrollLeft = sab.scroll || 0; });
      out.push(wrap);
    }
    return out;
  } };
}
async function throwSound(type) {
  sab.coolUntil = Date.now() + Sabotage.SOUND_GAP; renderPanel();
  setTimeout(() => { if (S) renderPanel(); }, Sabotage.SOUND_GAP + 30);
  const r = await ask("noise", { type, clue: S.clue.id });
  if (!r.ok) sab.coolUntil = 0;
  else if (S?.sab?.mine) S.sab.mine.sound = r.left;
  if (S) renderPanel();
}
socket.on("draw", () => { if (S?.sab?.mine) renderPanel(); });
function sticker(icon, text) {
  const n = el("div", "noise"); n.append(el("span", "", icon), el("b", "", text));
  n.style.left = 10 + Math.random() * 50 + "%"; n.style.top = 10 + Math.random() * 60 + "%";
  $("noises").append(n); setTimeout(() => n.remove(), 2200);
}
/* Sesi kapalı olan da görsün diye tahtada bir çıkartma belirir */
socket.on("noise", ({ type, by }) => {
  const d = Sabotage.sound[type];
  if (!d || !S || S.phase !== "guessing") return;
  Fx.play(type); sticker(d.icon, by);
});
