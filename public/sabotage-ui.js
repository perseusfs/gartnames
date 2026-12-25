/* Sabotaj paneli, kalkan ve efektlerin ekrana yansıması. app.js'in yardımcılarını kullanır. */
const sab = { timed: null, endless: null, desk: new Set(), openAt: 0, coolUntil: 0, timer: null, frame: null };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const isGuesser = () => S.phase === "guessing" && !S.held && !S.paused && !S.objection && me().team === S.turn && me().role === "agent";
const isVictim = e => (e.where === "agent" ? isGuesser() : isSpyTurn());
const isFrozen = () => sab.timed?.type === "dondur" && sab.until > Date.now();

/* Rakipte panel, herkeste kâğıttaki etiket ve kedi, yalnızca hedefte kalem/tahta etkisi */
function renderSabotage() {
  if (S !== sab.state) {
    sab.state = S; clearTimeout(sab.openTimer);
    const wait = S.sab?.openIn || 0; sab.openAt = Date.now() + wait;
    if (wait) sab.openTimer = setTimeout(() => { if (S) renderPanel(); }, wait + 60);
  }
  const s = S.sab, on = !!s && !S.held && !S.paused, timed = on ? s.effect : null, endless = on ? s.endless : null;
  const id = e => (e ? `${S.clue.id}:${e.where}:${e.type}` : "");
  if (id(timed) !== id(sab.timed) || id(endless) !== id(sab.endless) || S.clue?.id !== sab.clue) {
    const fresh = [timed, endless].filter(e => e && id(e) !== sab.ids?.[e === timed ? 0 : 1]);
    sab.clue = S.clue?.id; sab.ids = [id(timed), id(endless)];
    if (id(timed) !== id(sab.timed)) {
      clearTimeout(sab.timer);
      if (timed) {
        sab.until = Date.now() + timed.remaining; sab.total = timed.remaining;
        sab.timer = setTimeout(() => { sab.timed = null; if (S) { applyEffects(); renderPanel(); } }, timed.remaining);
      }
    }
    sab.timed = timed; sab.endless = endless;
    for (const e of fresh) if (e.type === "sure") Fx.play("wipe"); else if (e.type === "dondur") Fx.play("freeze"); else if (isVictim(e)) Fx.play("zap");
    applyEffects();
  } else if (hitting().join() !== sab.now) applyEffects();
  // Kalkan ilk kez tetiklendi: herkese göster
  const hit = s?.blocked, hitKey = hit && `${S.clue.id}`;
  if (hit && sab.blockKey !== hitKey && !S.held) {
    const d = Sabotage.SHIELD[hit.kind], fx = Sabotage[hit.where][hit.type];
    sticker(d.icon, hit.kind === "ayna" ? `${fx.name} rakibe geri dönüyor!` : `${fx.name} boşa gitti!`); Fx.play("shield");
  }
  if (hitKey) sab.blockKey = hitKey;
  renderPanel();
}
/* Şu an bu ekranı bozan efektler */
const running = () => [sab.endless, sab.timed].filter(Boolean);
const hitting = () => (S ? running().filter(isVictim).map(e => e.type) : []);
function applyEffects() {
  const list = running(), mine = list.filter(e => S && isVictim(e)), cv = $("canvas"), tag = $("sabTag");
  const pen = mine.filter(e => e.where === "draw").map(e => e.type), desk = mine.filter(e => e.where !== "draw").map(e => e.type);
  sab.now = mine.map(e => e.type).join(); sab.desk = new Set(desk);
  pad.setFx(pen);
  $("boardWrap").dataset.fx = desk.join(" ");
  $("paper").classList.toggle("covered", sab.desk.has("ortu"));
  $("wordInput").classList.toggle("mirror", sab.desk.has("tersyaz"));
  if (!sab.desk.has("kacan")) $("submitBtn").style.transform = "";
  tag.hidden = !list.length;
  tag.replaceChildren(...list.map(e => {
    const d = Sabotage[e.where][e.type], t = el("span", "", `${d.icon} ${e.by} ${d.said}`);
    if (e === sab.timed) { const bar = el("i"); bar.style.animationDuration = sab.total + "ms"; bar.style.animationDelay = sab.until - sab.total - Date.now() + "ms"; t.append(bar); }
    return t;
  }));
  cv.classList.toggle("ghost", pen.includes("gorme"));
  cv.classList.toggle("shiver", pen.includes("titrek"));
  const cat = sab.timed?.type === "kedi" ? sab.timed : null;
  if (cat) document.body.style.setProperty("--walk", sab.total + "ms");
  $("cat").classList.toggle("walk", cat?.where === "draw");
  $("catBoard").classList.toggle("walk", !!cat && cat.where !== "draw");
  mixCards(sab.desk.has("karisik"));
  cards.forEach((b, i) => { if (S?.cards[i]) writeWord(b.firstChild, S.cards[i].word); });
  // Dondurma: kalem, yazı ve gönderme kapanır, çözülünce kendiliğinden açılır
  const ice = sab.timed?.type === "dondur";
  $("game").classList.toggle("frozen", ice);
  if (S && isSpyTurn()) {
    pad.enabled = isDrawer() && !words(); if (!pad.enabled) pad.stop();
    $("wordInput").disabled = !isDrawer(); syncSubmit();
  }
  cancelAnimationFrame(sab.frame);
  if (!pen.includes("don")) { cv.style.transform = ""; pad.angle = 0; return; }
  (function spin() {
    const t = Math.min(1, Math.max(0, 1 - (sab.until - Date.now()) / sab.total));
    // Az hareket isteyenlerde kâğıt dönmez, ters durur
    pad.angle = calm.matches ? Math.PI : t * Math.PI * 2;
    cv.style.transform = `rotate(${pad.angle}rad)`;
    if (pad.fx.has("don")) sab.frame = requestAnimationFrame(spin);
  })();
}
/* Eksik harfler: kartın kendisi değişmez, yalnızca ekrandaki yazı */
/* Ters harfler: her harf kendi yerinde baş aşağı durur */
function writeWord(node, word) {
  const w = wordText(word);
  if (!sab.desk.has("harf")) { node.textContent = w; return; }
  node.replaceChildren(...w.split(" ").flatMap((part, i) => {
    const whole = el("span", "whole"); whole.append(...[...part].map(c => el("i", "flip", c)));
    return i ? [" ", whole] : [whole];
  }));
}
function wordText(w) { return sab.desk.has("sesli") ? w.replace(/[aeıioöuüâîûAEIİOÖUÜ]/g, "·") : w; }
/* Karışan kartlar: kartlar yer değiştirir, numaraları değişmez; dokunduğun kart yine doğru karttır */
function mixCards(on) {
  if (on === !!sab.mixed) return;
  sab.mixed = on;
  const cells = cards.map(b => b.parentElement), at = cells.map(b => b.getBoundingClientRect());
  const order = cards.map((_, i) => i).sort(() => Math.random() - .5);
  cells.forEach((b, i) => { b.style.order = on ? order[i] : ""; });
  if (!calm.matches) cells.forEach((b, i) => {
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
for (const t of ["pointerenter", "pointerdown"]) $("submitBtn").addEventListener(t, () => { if (sab.desk.has("kacan")) dodge(); });

function renderPanel() {
  const box = $("sabPanel"), s = S?.sab, idle = !s || S.held || S.paused || S.objection;
  const make = !idle && (s.mine ? attackPanel(s) : s.shield && !isDrawer() && shieldPanel(s));
  box.hidden = !make; if (!make) { box.dataset.sig = ""; return; }
  // Aynı görünümü yeniden kurma: parmak basılıyken düğme kaybolmasın
  if (box.dataset.sig === make.sig) return;
  box.dataset.sig = make.sig; box.replaceChildren(...make.build());
}
function headline(title, text) {
  const head = el("p"); head.append(el("strong", "", title), document.createTextNode(" " + text)); return head;
}
function costTag(n, endless) { const c = el("i", "cost", (endless ? "∞ " : "") + n + "⚡"); c.setAttribute("aria-label", `${n} puan${endless ? ", süresiz" : ""}`); return c; }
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
    : !ready ? (s.stage === "draw" ? "Çizmeye başlayınca sabote edebilirsin." : "Birazdan sabote edebilirsin.") : `Kasada ⚡${purse} var. ∞ olanlar ${guess ? "tur bitene" : "ipucu gelene"} kadar sürer.`;
  const off = !ready, busy = [!!sab.timed, !!sab.endless], cooling = sab.coolUntil > Date.now();
  return { sig: JSON.stringify([s.stage, S.clue.id, why, off, busy, purse, s.used, s.mine.sound, cooling]), build() {
    const out = [headline(guess ? "Ajanları şaşırt" : s.stage === "word" ? "Şefi sabote et" : "Çizimi sabote et", why)];
    // Hak ya da puan kalmadıysa düğmeler yer kaplamasın
    if (left && purse) {
      const grid = el("div", "sab-grid"), heavy = el("div", "sab-heavy"); grid.classList.toggle("five", s.stage !== "draw");
      for (const [type, d] of Object.entries(list)) {
        const b = el("button", "sab-btn"), spent = s.used.includes(type), ic = el("span", "", d.icon);
        b.type = "button"; b.dataset.sab = type; b.disabled = off || spent || d.cost > purse || busy[d.endless ? 1 : 0]; b.classList.toggle("spent", spent); ic.setAttribute("aria-hidden", "true");
        b.append(ic, el("small", "", type === "sure" ? "Süreyi sil: 5 sn kalır" : type === "dondur" ? "Şefi dondur: 10 sn" : d.name), costTag(d.cost, d.endless));
        b.onclick = () => ask("sabotage", { type, clue: S.clue.id }); (d.cost >= 5 ? heavy : grid).append(b);
      }
      out.push(grid); if (heavy.children.length) out.push(heavy);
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
