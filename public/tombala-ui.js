/* Tombala'nın ekranı. Kurallar tombala.js'te, app.js'in yardımcılarını kullanır. */
const TM = { ball: 0, start: 0, end: 0, stage: "", timers: [], sent: false, sig: "" };
const sec1 = ms => (ms / 1000).toFixed(1).replace(".", ","), sec2 = ms => (ms / 1000).toFixed(2).replace(".", ",");
const HUE = ["red", "blue", "gold"];
/* Yılbaşı topu: torbadan çıkan sayı */
function bauble(n, cls = "") { const b = el("div", `bauble ${HUE[n % 3]} ${cls}`); b.append(el("b", "", n)); return b; }
const joined = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ve ${a.at(-1)}`;

function renderTombala() {
  const T = S.tombala, b = T.ball, d = b?.duel, over = S.phase === "over", live = S.phase === "letters", main = $("tombala");
  main.dataset.phase = S.phase; main.classList.toggle("vs", !!d && !b.done); main.classList.toggle("mine", !!d?.me && !b.done);
  document.title = d?.me && !b.done ? "● Düello" : "Uydur";
  $("pauseBtn").hidden = !isHost() || !live; $("pauseBtn").replaceChildren(icon(S.paused ? "play" : "pause", 20)); $("pauseBtn").setAttribute("aria-label", S.paused ? "Oyunu sürdür" : "Oyunu durdur");
  $("tmStatus").textContent = over ? `${T.winner?.name || "Kimse"} kazandı` : S.paused ? "Oyun durduruldu" : S.phase === "ready" ? "Kartına bak" : S.phase === "reveal" ? (T.result.id ? `${T.result.name} tombala yaptı` : "El bitti")
    : d ? `${b.n} için düello` : "Sende varsa kapat";
  $("tmLast").textContent = over ? scoreText() + "." : T.rounds > 1 ? `El ${T.n}, toplam ${T.rounds} el` : !T.first ? "Sırada birinci çinko" : !T.second ? "Sırada ikinci çinko" : "Sırada tombala";
  tmPlayers(T, live); tmCard(T, over); tmPast(T, live); tmStage(T, b, d, over); tmActions(T, over);
}
function tmPlayers(T, live) {
  const ids = [...T.order].sort((a, b) => T.scores[b] - T.scores[a]), d = T.ball?.duel, box = $("tmPlayers"); box.classList.toggle("many", ids.length > 6);
  box.replaceChildren(...ids.map(id => {
    const p = byId(id), m = T.minis[id], li = el("li", ["lt-p", id === S.me ? "me" : "", p.connected ? "" : "away", d?.in.includes(id) && !T.ball.done ? "in" : ""].join(" ")), n = el("span", "name", p.name), tag = [];
    if (T.first === id) tag.push("1. çinko"); if (T.second === id) tag.push("2. çinko");
    const one = live && m && (m.left === 1 ? "Tombalaya 1 kaldı" : m.row === 1 && !T.second ? "Çinkoya 1 kaldı" : "");
    n.append(el("small", one ? "hot" : "", one || tag.join(", ") || (m ? `${m.left} sayı kaldı` : "Sonraki eli bekliyor"))); li.append(n);
    if (id === S.me) li.append(el("em", "tag-me", "sen"));
    if (m) { const g = el("span", "mini"); g.setAttribute("aria-hidden", "true"); for (const c of m.map) g.append(el("i", "m" + c)); li.append(g); }
    li.append(el("b", "", T.scores[id] ?? 0)); return li;
  }));
}
function tmCard(T, over) {
  const box = $("tmCard"); box.hidden = !T.card || over; if (box.hidden) { TM.sig = ""; return; }
  const sig = `${T.n}:${T.card}`; if (sig !== TM.sig) {
    TM.sig = sig; box.replaceChildren(...T.card.map(n => { if (!n) return el("span", "tcell none"); const b = el("button", "tcell", n); b.type = "button"; b.dataset.n = n; b.onclick = () => tapCell(b, n); return b; }));
  }
  for (const b of box.children) if (b.dataset.n) { const on = T.done.includes(+b.dataset.n); b.classList.toggle("shut", on); b.setAttribute("aria-label", `${b.dataset.n}${on ? ", kapandı" : ""}`); }
}
async function tapCell(b, n) {
  const x = S?.tombala?.ball; if (!x || x.done || x.duel || S.paused || b.classList.contains("shut")) return;
  const r = await ask("tap", { ball: x.id, n }); if (r.miss) { Fx.play("neutral"); b.classList.remove("jam"); void b.offsetWidth; b.classList.add("jam"); }
}
function tmPast(T, live) { const box = $("tmPast"); box.hidden = !live || !T.past.length; box.replaceChildren(...T.past.map(n => el("li", HUE[n % 3], n))); }

/* ---- sahne: top, düello ya da sonuç ---- aynı topta yeniden kurulmaz, yalnızca durumlar tazelenir */
function tmStage(T, b, d, over) {
  const box = $("tmStage"), key = `${S.phase}:${T.n}:${!!S.paused}:${b?.id || 0}:${!!b?.done}`;
  if (b && TM.ball !== b.id) { TM.ball = b.id; TM.sent = false; TM.start = d ? performance.now() + d.starts : 0; }
  if (key === TM.stage) return d && duelState(T, d);
  TM.stage = key; for (const t of TM.timers) { clearTimeout(t); clearInterval(t); } TM.timers = []; box.replaceChildren(); box.classList.toggle("wide", over);
  if (over) return tmOver(T, box);
  if (S.paused) return box.append(el("p", "tm-big", "Oyun durdu"), el("p", "tm-say", "Sürünce torbadan yeni sayı çekilir."));
  if (S.phase === "ready") return box.append(el("p", "tm-big", T.inn ? `${T.card.filter(Boolean).length} sayın var` : "Yeni el başlıyor"), el("p", "tm-say", "Çıkan sayı sendeyse kartında dokunup kapat. Başkasında da varsa düelloya girersiniz: kazanan kapatır, kaybedenin sayısı torbaya döner."));
  if (S.phase === "reveal") {
    const r = T.result; box.append(el("p", "tm-big", r.id ? `${r.name}: tombala, +${Tom.PTS.full}` : "Uzun süre kimse sayı kapatmadı"));
    const l = [r.first && `Birinci çinko ${r.first.name}, +${Tom.PTS.first}`, r.second && `ikinci çinko ${r.second.name}, +${Tom.PTS.second}`].filter(Boolean).join("; "); if (l) box.append(el("p", "tm-say", l + ".")); return;
  }
  if (!b) return;
  if (b.done) return tmDone(T, b, box);
  if (!d) { const x = bauble(b.n, "drop"); x.style.setProperty("--ms", b.remaining + "ms"); box.append(x, el("p", "tm-say", "Bu sayı tek kişide. Sendeyse kartından kapat.")); return; }
  tmDuel(T, b, d, box);
}
function tmDone(T, b, box) {
  const x = b.done, won = x.won, top = el("div", "tm-row"), t = el("div", "tm-text"); top.append(bauble(b.n, "small" + (x.id ? "" : " lost")), t); box.append(top);
  t.append(el("p", "tm-big", x.id ? `${x.id === S.me ? "Sen aldın" : `${x.name} aldı`}` : b.duel ? "Kimse alamadı" : "Kimse kapatmadı"));
  const said = won.map(w => ({ first: `Birinci çinko, +${Tom.PTS.first}`, second: `İkinci çinko, +${Tom.PTS.second}`, full: "Tombala!" }[w])).join(". ");
  t.append(el("p", said ? "tm-say win" : "tm-say", said || (x.id ? (x.list?.length > 1 ? `Diğerlerinin ${b.n} sayısı torbaya döndü.` : "") : `${b.n} torbaya döndü.`)));
  if (x.list) { const ol = el("ol", "tm-list"), type = b.duel.type; for (const r of x.list) { const li = el("li", [r.id === x.id ? "first" : "", r.id === S.me ? "me" : ""].join(" ")); li.append(el("span", "", r.name), el("b", "", type === "durdur" ? (r.off === undefined ? "basmadı" : `${sec2(r.off)} sn fark`) : r.early ? "erken bastı" : r.ok ? `${sec2(r.ms)} sn` : r.ms === null ? "cevap yok" : "yanlış")); ol.append(li); } box.append(ol); if (["islem", "say"].includes(type)) t.append(el("p", "tm-say", `Doğru cevap ${b.duel.right}.`)); }
}
function duelState(T, d) { for (const x of $("tmStage").querySelectorAll("[data-who]")) x.className = d.got[x.dataset.who] === undefined ? "" : d.got[x.dataset.who] ? "ok" : "no"; if (d.mine && !T.ball.done) $("tmStage").querySelector(".tm-task")?.classList.add("shut"); }
function tmDuel(T, b, d, box) {
  const D = Tom.DUELS[d.type], who = el("p", "tm-who"), head = el("div", "tm-row"), t = el("div", "tm-text"), task = el("div", "tm-task " + d.type), say = el("p", "tm-say", D.how);
  d.in.forEach(id => { const s = el("span", "", id === S.me ? "Sen" : nameOf(id)); s.dataset.who = id; who.append(s); });
  t.append(el("p", "tm-big", D.name), say); head.append(bauble(b.n, "small drop"), t); box.append(head, who, task);
  const later = (ms, fn) => TM.timers.push(setTimeout(fn, Math.max(0, TM.start + ms - performance.now()))), left = el("strong", "tm-count"); task.append(left);
  const tick = () => { left.textContent = Math.max(1, Math.ceil((TM.start - performance.now()) / 800)); }; tick(); TM.timers.push(setInterval(tick, 100));
  later(0, () => { left.remove(); clearInterval(TM.timers[0]); tmTask(T, b, d, task, later); duelState(T, S.tombala.ball?.duel || d); });
}
/* Dokunur dokunmaz gönderir; süre oyuncunun kendi ekranından ölçülür */
function onHit(b, fn) { b.type = "button"; b.addEventListener("pointerdown", e => { if (e.button) return; e.preventDefault(); fn(); }); b.addEventListener("click", e => { if (!e.detail) fn(); }); }
function answer(b, extra, el2) {
  if (TM.sent || S?.tombala?.ball?.id !== b.id || S.tombala.ball.done) return; TM.sent = true; const ms = Math.round(performance.now() - TM.start); el2?.classList.add("picked"); $("tmStage").querySelector(".tm-task")?.classList.add("shut");
  ask("tap", { ball: b.id, ms, ...extra }).then(r => { if (r.right === false) { Fx.play("bad"); el2?.classList.add("wrong"); } else if (r.right && b.duel.type !== "durdur") Fx.play("good"); }); return ms;
}
function tmTask(T, b, d, task, later) {
  const A = d.ask, me = d.me && !d.mine; task.classList.toggle("watch", !d.me);
  const opts = () => { const o = el("div", "tm-opts"); for (const v of A.opts) { const x = el("button", "tm-opt", v); x.disabled = !me; onHit(x, () => answer(b, { v }, x)); o.append(x); } task.append(o); };
  if (d.type === "islem") { task.append(el("strong", "tm-sum", A.text)); opts(); }
  if (d.type === "say") { const f = el("div", "tm-field"); f.setAttribute("aria-hidden", "true"); for (const [star, x, y, r] of A.items) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", star ? "star" : "flake"); s.style.cssText = `left:${x}%;top:${y}%;rotate:${r}deg`; s.innerHTML = star ? '<path d="M12 1.500l3.200 7 7.600.8-5.700 5.100 1.600 7.500L12 18l-6.700 3.900 1.600-7.500L1.200 9.300l7.600-.8z"/>' : '<path d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9 3.500l3 2.500 3-2.500M9 20.500l3-2.500 3 2.500"/>'; f.append(s); } task.append(f); opts(); }
  if (d.type === "bul") { const g = el("div", "tm-grid"); for (const v of A.grid) { const x = el("button", "tm-num", v); x.disabled = !me; onHit(x, () => answer(b, { v }, x)); g.append(x); } task.append(g); }
  if (d.type === "refleks") {
    const x = el("button", "tm-pad", "Bekle"); x.disabled = !me; onHit(x, () => answer(b, {}, x)); task.append(x);
    later(A.go, () => { if (!TM.sent) { x.classList.add("go"); x.textContent = "BAS"; } });
  }
  if (d.type === "durdur") {
    const c = el("strong", "tm-clock", "0,0"), x = el("button", "tm-pad stop", "Dur"), g = el("p", "tm-goal", "Hedef "); g.append(el("b", "", `${sec1(A.target)} saniye`)); x.disabled = !me; task.append(g, c, x);
    const run = setInterval(() => { const ms = performance.now() - TM.start; if (TM.sent) return; c.textContent = ms < 1600 ? sec1(ms) : "?"; }, 50); TM.timers.push(run); onHit(x, () => { const ms = answer(b, {}, x); if (ms !== undefined) c.textContent = sec2(ms); });
  }
}
/* ---- oyun sonu ---- */
function tmOver(T, box) {
  const list = el("ol", "standings"), ids = [...T.order].sort((a, b) => T.scores[b] - T.scores[a]), res = el("section", "lt-result"); res.id = "tmResult"; res.append(el("h2", "", "Tombala sonucu"));
  ids.forEach((id, i) => { const t = T.tally[id] || {}, li = el("li", id === S.me ? "me" : ""), n = el("span", "name"), info = [t.full && `${t.full} tombala`, t.duel && `${t.duel} düellonun ${t.win} tanesini aldı`].filter(Boolean).join(", "); n.append(el("span", "", byId(id).name)); if (info) n.append(el("small", "", info)); li.append(el("i", "", i + 1), n, el("b", "", T.scores[id] ?? 0)); list.append(li); });
  res.append(list); box.append(res);
}
function tmActions(T, over) {
  const a = $("tmActions"); a.replaceChildren();
  if (over) a.append(...(isHost() ? [btn("Tekrar oyna", "start", {}, "main"), btn("Lobiye dön", "lobby")] : [el("p", "", "Oda sahibi yeni oyunu başlatabilir.")]));
  else if (S.paused && isHost()) a.append(btn("Devam et", "pause", {}, "main")); else if (S.phase === "reveal" && isHost()) a.append(btn("Devam", "skip"));
  if (!over && !T.inn) a.prepend(el("p", "", "İzliyorsun, sonraki elde kart alırsın."));
}
function announceTombala(was) {
  const T = S.tombala, W = was.tombala, b = T.ball, w = W?.ball;
  if (S.phase === "over") { if (was.phase !== "over") { banner("race", `${T.winner?.name || "Kimse"} kazandı`); Fx.play("win", 150); } return; }
  if (!b) return; if (b.id !== w?.id) return Fx.play(b.duel?.me ? "mine" : "flip");
  if (b.done && !w.done) { const x = b.done; if (x.won.length) { banner("race", `${x.name}: ${x.won.includes("full") ? "tombala!" : x.won.includes("second") ? "ikinci çinko" : "birinci çinko"}`); return Fx.play(x.won.includes("full") ? "cup" : "win"); } Fx.play(x.id === S.me ? "good" : x.id ? "clue" : "neutral"); }
}

/* ---- yılbaşı görünümü ---- 20 Aralık - 6 Ocak arasında kendiliğinden açılır */
(() => {
  const [m, d] = new Intl.DateTimeFormat("en", { timeZone: "Europe/Istanbul", month: "numeric", day: "numeric" }).format(new Date()).split("/").map(Number);
  if (!((m === 12 && d >= 20) || (m === 1 && d <= 6))) return;
  document.body.classList.add("xmas"); const snow = el("div", "snow"); snow.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 34; i++) { const f = el("i"), s = 3 + (i * 7) % 6; f.style.cssText = `left:${(i * 37.3) % 100}%;width:${s}px;height:${s}px;opacity:${.25 + (i % 4) * .12};--d:${9 + (i * 5) % 11}s;--x:${(i % 2 ? 1 : -1) * (20 + (i * 11) % 50)}px;animation-delay:-${(i * 3.7) % 20}s`; snow.append(f); } document.body.append(snow);
  const wire = el("span", "wire"); wire.setAttribute("aria-hidden", "true"); for (let i = 0; i < 15; i++) wire.append(el("i")); document.querySelector("#welcome .mark").append(wire);
})();
$("tomBtn").onclick = async () => { await submitEntry(true); if (code) ask("settings", { letters: true, letterKind: "tombala" }); };
