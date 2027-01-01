/* Tombala'nın ekranı. Kurallar tombala.js'te, app.js'in yardımcılarını kullanır. */
const TM = { ball: 0, start: 0, end: 0, stage: "", timers: [], sent: false, sig: "" };
const sec1 = ms => (ms / 1000).toFixed(1).replace(".", ","), sec2 = ms => (ms / 1000).toFixed(2).replace(".", ",");
const HUE = ["red", "blue", "gold"];
/* Yılbaşı topu: torbadan çıkan sayı */
function bauble(n, cls = "") { const b = el("div", `bauble ${HUE[n % 3]} ${cls}`); b.append(el("b", "", n)); return b; }
const joined = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ve ${a.at(-1)}`;

/* Dönen toplar: cam küre, içinde numaralı toplar. Sunucu sayıyı top öne gelince söyler, buradakiler süs. */
const Globe = (() => {
  const COL = ["#b5322f", "#2b6cb0", "#e3b95b"], N = 20, R = .13, wrap = el("div", "globe"), cv = el("canvas"), g = cv.getContext("2d"); let raf = 0, spin = false, last = 0, turn = 0;
  const balls = Array.from({ length: N }, (_, i) => ({ x: (i % 5 - 2) * .24, y: .1 + Math.floor(i / 5) * .17, vx: 0, vy: 0, a: i, n: 1 + (i * 37) % 90 }));
  function step(dt) {
    turn += dt;
    for (const b of balls) {
      b.vy += 3.2 * dt; if (spin) { const k = 9 * dt; b.vx += (-b.y * 1.15 + 1.5 * Math.sin(turn * 7 + b.a * 2)) * k; b.vy += (b.x * 1.15 - .6 + 1.5 * Math.cos(turn * 6 + b.a * 3)) * k; }
      const d = spin ? .995 : .97; b.vx *= d; b.vy *= d; const v = Math.hypot(b.vx, b.vy); if (v > 3.4) { b.vx *= 3.4 / v; b.vy *= 3.4 / v; } b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.vx * dt * 3;
    }
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { const p = balls[i], q = balls[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || .001, o = 2 * R - d; if (o > 0) { const ux = dx / d, uy = dy / d, s = (q.vx - p.vx) * ux + (q.vy - p.vy) * uy; p.x -= ux * o / 2; p.y -= uy * o / 2; q.x += ux * o / 2; q.y += uy * o / 2; if (s < 0) { p.vx += ux * s * .9; p.vy += uy * s * .9; q.vx -= ux * s * .9; q.vy -= uy * s * .9; } } }
    for (const b of balls) { const d = Math.hypot(b.x, b.y), m = .95 - R; if (d > m) { const ux = b.x / d, uy = b.y / d, s = b.vx * ux + b.vy * uy; b.x = ux * m; b.y = uy * m; if (s > 0) { b.vx -= 1.6 * s * ux; b.vy -= 1.6 * s * uy; } } }
  }
  function paint() {
    const s = cv.width, c = s / 2, k = s * .44, y0 = s * .46; g.clearRect(0, 0, s, s); g.fillStyle = "#0a211b"; g.beginPath(); g.moveTo(s * .3, s * .99); g.lineTo(s * .36, s * .84); g.lineTo(s * .64, s * .84); g.lineTo(s * .7, s * .99); g.fill();
    g.fillStyle = "#0d2b24"; g.beginPath(); g.arc(c, y0, k, 0, 7); g.fill();
    for (const b of balls) { const x = c + b.x * k, y = y0 + b.y * k, r = R * k; g.fillStyle = COL[b.n % 3]; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.save(); g.translate(x, y); g.rotate(Math.sin(b.a) * .9); g.fillStyle = "#f1f3ee"; g.beginPath(); g.arc(0, 0, r * .66, 0, 7); g.fill(); g.fillStyle = "#17211d"; g.font = `700 ${r * .95}px "Barlow Condensed",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(b.n, 0, r * .05); g.restore(); }
    g.strokeStyle = "#c6d6cd"; g.lineWidth = s * .013; g.beginPath(); g.arc(c, y0, k, 0, 7); g.stroke(); g.strokeStyle = "#ffffff55"; g.lineWidth = s * .02; g.lineCap = "round"; g.beginPath(); g.arc(c, y0, k * .87, 3.5, 4.35); g.stroke();
  }
  function loop(t) { const dt = Math.min(.04, (t - last) / 1000 || .016); last = t; step(dt / 2); step(dt / 2); paint(); raf = requestAnimationFrame(loop); }
  cv.setAttribute("aria-hidden", "true");
  return {
    show(on) { spin = on; cv.width = cv.height = Math.round(300 * Math.min(2, devicePixelRatio || 1)); wrap.replaceChildren(cv); wrap.classList.toggle("back", !on); cancelAnimationFrame(raf); last = performance.now(); if (calm.matches) { for (let i = 0; i < 40; i++) step(.016); paint(); } else raf = requestAnimationFrame(loop); return wrap; },
    stop() { cancelAnimationFrame(raf); }
  };
})();
function renderTombala() {
  const T = S.tombala, b = T.ball, d = b?.duel;
  if (b && TM.ball !== b.id) { const t = performance.now(); TM.ball = b.id; TM.sent = false; TM.start = d ? t + d.starts : 0; TM.front = t + b.front; if (d && b.front) { clearTimeout(TM.frontT); TM.frontT = setTimeout(() => S?.tombala?.ball?.id === b.id && renderTombala(), b.front + 15); } }
  const over = S.phase === "over", live = S.phase === "letters", main = $("tombala");
  main.dataset.phase = S.phase; main.classList.toggle("vs", !!d && !b.done); main.classList.toggle("mine", !!d?.me && !b.done);
  document.title = d?.me && !b.done ? "● Düello" : "Uydur";
  $("pauseBtn").hidden = !isHost() || !live; $("pauseBtn").replaceChildren(icon(S.paused ? "play" : "pause", 20)); $("pauseBtn").setAttribute("aria-label", S.paused ? "Oyunu sürdür" : "Oyunu durdur");
  $("tmStatus").textContent = over ? `${T.winner?.name || "Kimse"} kazandı` : S.paused ? "Oyun durduruldu" : S.phase === "ready" ? "Kağıdına bak" : S.phase === "reveal" ? (T.result.id ? `${T.result.name} tombala yaptı` : "El bitti")
    : T.spin ? "Sayı çekiliyor" : d ? (b.front && !b.done && TM.front > performance.now() ? `Çıkan sayı ${b.n}` : `${b.n} için düello`) : "Sende varsa kapat";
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
    if (m) { const g = el("span", "mini"); if (m.no) { paintSlip(g, m.no); g.title = `Kağıt ${m.no}`; } g.setAttribute("aria-hidden", "true"); for (const c of m.map) g.append(el("i", "m" + c)); li.append(g); }
    li.append(el("b", "", T.scores[id] ?? 0)); return li;
  }));
}
function tmCard(T, over) {
  const box = $("tmCard"); box.hidden = !T.card || over; if (box.hidden) { TM.sig = ""; return; }
  const no = T.minis[S.me]?.no, sig = `${T.n}:${T.card}`; if (sig !== TM.sig) {
    TM.sig = sig; paintSlip(box, no); box.replaceChildren(slipEdge(no), slipGrid(T.card.map(n => { if (!n) return el("span", "tcell none"); const b = el("button", "tcell", n); b.type = "button"; b.dataset.n = n; b.onclick = () => tapCell(b, n); return b; })));
  }
  for (const b of box.querySelectorAll(".tcell")) if (b.dataset.n) { const on = T.done.includes(+b.dataset.n); b.classList.toggle("shut", on); b.setAttribute("aria-label", `${b.dataset.n}${on ? ", kapandı" : ""}`); }
}
async function tapCell(b, n) {
  const x = S?.tombala?.ball; if (!x || x.done || x.duel || S.paused || b.classList.contains("shut")) return;
  const r = await ask("tap", { ball: x.id, n }); if (r.miss) { Fx.play("neutral"); b.classList.remove("jam"); void b.offsetWidth; b.classList.add("jam"); }
}
function tmPast(T, live) { const box = $("tmPast"); box.hidden = !live || !T.past.length; box.replaceChildren(...T.past.map(n => el("li", HUE[n % 3], n))); }

/* ---- sahne: top, düello ya da sonuç ---- aynı topta yeniden kurulmaz, yalnızca durumlar tazelenir */
function tmStage(T, b, d, over) {
  const box = $("tmStage"), front = !!d && !b.done && TM.front > performance.now(), key = `${S.phase}:${T.n}:${!!S.paused}:${b?.id || 0}:${!!b?.done}:${front}:${T.spin ? T.past[0] || 1 : ""}`;
  if (key === TM.stage) return d && !front && duelState(T, d);
  TM.stage = key; for (const t of TM.timers) { clearTimeout(t); clearInterval(t); } TM.timers = []; box.replaceChildren(); box.classList.toggle("wide", over); Globe.stop();
  if (over) return tmOver(T, box);
  if (S.paused) return box.append(el("p", "tm-big", "Oyun durdu"), el("p", "tm-say", "Sürünce torbadan yeni sayı çekilir."));
  if (S.phase === "ready") return box.append(el("p", "tm-big", T.inn ? T.minis[S.me]?.no ? `Kağıdın ${T.minis[S.me].no} numara` : "Kartına bak" : "Yeni el başlıyor"), el("p", "tm-say", "Çıkan sayı sendeyse kağıdında dokunup kapat. Başkasında da varsa düelloya girersiniz: kazanan kapatır, kaybedenin sayısı torbaya döner."));
  if (S.phase === "reveal") {
    const r = T.result; box.append(el("p", "tm-big", r.id ? `${r.name}: tombala, +${Tom.PTS.full}` : "Uzun süre kimse sayı kapatmadı"));
    const l = [r.first && `Birinci çinko ${r.first.name}, +${Tom.PTS.first}`, r.second && `ikinci çinko ${r.second.name}, +${Tom.PTS.second}`].filter(Boolean).join("; "); if (l) box.append(el("p", "tm-say", l + ".")); return;
  }
  if (T.spin) {
    const g = Globe.show(true), n = el("strong", "globe-n"), end = performance.now() + T.spin.remaining; n.setAttribute("aria-hidden", "true"); g.append(n);
    for (const k of [3, 2, 1]) { const at = end - k * 1000 - performance.now(); if (at > -900) TM.timers.push(setTimeout(() => { n.textContent = k; n.classList.remove("beat"); void n.offsetWidth; n.classList.add("beat"); Fx.play("tick"); }, Math.max(0, at))); }
    return box.append(g, el("p", "tm-say", ((x) => !x ? "Toplar dönüyor..." : x.none ? `${x.n} kimsede yoktu.` : x.id ? `${x.n}: ${x.id === S.me ? "sen kapattın" : `${x.name} kapattı`}.` : `${x.n} kapatılmadı, torbaya döndü.`)(T.spin.said)));
  }
  if (!b) return;
  if (b.done) return tmDone(T, b, box);
  if (!d || front) { const g = Globe.show(false); g.append(bauble(b.n, "come")); const p = el("p", "tm-say" + (front ? " win" : ""), front ? `Ortak sayı: ${joined(d.in.map(id => (id === S.me ? "sen" : nameOf(id))))}` : "Sende varsa kağıdından kapat."); box.append(g, p); return; }
  tmDuel(T, b, d, box);
}
function tmDone(T, b, box) {
  const x = b.done, won = x.won, top = el("div", "tm-row"), t = el("div", "tm-text"); top.append(bauble(b.n, "small" + (x.id ? "" : " lost")), t); box.append(top);
  t.append(el("p", "tm-big", x.id ? `${x.id === S.me ? "Sen aldın" : `${x.name} aldı`}` : x.none ? "Kimsede yok" : b.duel ? "Kimse alamadı" : "Kimse kapatmadı"));
  const said = won.map(w => ({ first: `Birinci çinko, +${Tom.PTS.first}`, second: `İkinci çinko, +${Tom.PTS.second}`, full: "Tombala!" }[w])).join(". ");
  t.append(el("p", said ? "tm-say win" : "tm-say", said || (x.id ? (x.list?.length > 1 ? `Diğerlerinin ${b.n} sayısı torbaya döndü.` : "") : x.none ? "" : `${b.n} torbaya döndü.`)));
  if (x.list) { const ol = el("ol", "tm-list"), type = b.duel.type; for (const r of x.list) { const li = el("li", [r.id === x.id ? "first" : "", r.id === S.me ? "me" : ""].join(" ")); li.append(el("span", "", r.name), el("b", "", type === "durdur" ? (r.off === undefined ? "basmadı" : `${sec2(r.off)} sn fark`) : r.early ? "erken bastı" : r.ok ? `${sec2(r.ms)} sn` : r.ms === null ? "cevap yok" : "yanlış")); ol.append(li); } box.append(ol); if (["islem", "say"].includes(type)) t.append(el("p", "tm-say", `Doğru cevap ${b.duel.right}.`)); }
}
function duelState(T, d) { for (const x of $("tmStage").querySelectorAll("[data-who]")) x.className = d.got[x.dataset.who] === undefined ? "" : d.got[x.dataset.who] ? "ok" : "no"; if (d.mine && !T.ball.done) $("tmStage").querySelector(".tm-task")?.classList.add("shut"); }
function tmDuel(T, b, d, box) {
  const D = Tom.DUELS[d.type], who = el("p", "tm-who"), head = el("div", "tm-row"), t = el("div", "tm-text"), task = el("div", "tm-task " + d.type), say = el("p", "tm-say", D.how);
  d.in.forEach(id => { const s = el("span", "", id === S.me ? "Sen" : nameOf(id)); s.dataset.who = id; who.append(s); });
  t.append(el("p", "tm-big", D.name), say); head.append(bauble(b.n, "small"), t); box.append(head, who, task);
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
  if (over) a.append(...(isHost() ? [btn("Tekrar oyna", "start", {}, "main"), btn("Kağıdını değiştir", "slips"), btn("Lobiye dön", "lobby")] : [btn("Kağıdını değiştir", "slips"), el("p", "", "Oda sahibi yeni oyunu başlatabilir.")]));
  else if (S.paused && isHost()) a.append(btn("Devam et", "pause", {}, "main")); else if (S.phase === "reveal" && isHost()) a.append(btn("Devam", "skip"));
  if (!over && !T.inn) a.prepend(el("p", "", "İzliyorsun, sonraki elde oynarsın."), me().watch ? "" : btn("Kağıdını seç", "slips"));
}
function announceTombala(was) {
  const T = S.tombala, W = was.tombala, b = T.ball, w = W?.ball;
  if (S.phase === "over") { if (was.phase !== "over") { banner("race", `${T.winner?.name || "Kimse"} kazandı`); Fx.play("win", 150); } return; }
  if (T.spin && !W?.spin) return Fx.play("torba");
  if (!b) return; if (b.id !== w?.id) { Fx.play("cikti"); if (b.duel?.me) Fx.play("mine", b.front); return; }
  if (b.done && !w.done) { const x = b.done; if (x.won.length) { banner("race", `${x.name}: ${x.won.includes("full") ? "tombala!" : x.won.includes("second") ? "ikinci çinko" : "birinci çinko"}`); return Fx.play(x.won.includes("full") ? "cup" : "win"); } Fx.play(x.id === S.me ? "good" : x.id ? "clue" : "neutral"); }
}

/* ---- kağıtlar ---- 1-100 numaralı, renk temalı; lobide, oyun sonunda ya da izlerken seçilir */
function paintSlip(box, no) { const t = Tom.theme(no || 1); box.classList.add("kagit"); box.style.setProperty("--k", t.main); box.style.setProperty("--s", t.soft); box.dataset.mark = t.mark; }
function slipEdge(no) { const e = el("div", "kg-no"); e.append(el("small", "", "No"), el("b", "", no || "")); return e; }
function slipGrid(cells) { const g = el("div", "kg-grid"); g.append(...cells); return g; }
function slipCard(no, tag = "div") { const c = el(tag, "kg-small"); paintSlip(c, no); c.append(slipEdge(no), slipGrid(Tom.CARDS[no].map(n => el("span", n ? "tcell" : "tcell none", n || "")))); return c; }
const PICK = { hue: -1, built: false };
acts.slips = () => { buildSlips(); const d = $("slips"); markSlips(); if (!d.open) d.showModal(); const mine = S.slips?.[S.me]; if (mine) $("slipGrid").children[mine - 1].scrollIntoView({ block: "center" }); };
acts.slipRandom = () => { const taken = Object.values(S.slips || {}), free = [...$("slipGrid").children].filter(x => !x.hidden && !taken.includes(+x.dataset.no)); if (free.length) { const b = free[Math.floor(Math.random() * free.length)]; takeSlip(+b.dataset.no); b.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" }); } };
async function takeSlip(no) { const r = await ask("slip", { no }); if (r.ok) Fx.play("flip"); }
function buildSlips() {
  if (PICK.built) return; PICK.built = true;
  $("slipGrid").append(...Tom.CARDS.slice(1).map((_, i) => { const b = slipCard(i + 1, "button"); b.type = "button"; b.dataset.no = i + 1; b.append(el("span", "kg-who")); b.onclick = () => { if (S.slips?.[S.me] !== i + 1) takeSlip(i + 1); }; return b; }));
  const hue = (i, name, color) => { const b = el("button", "hue", name); b.type = "button"; if (color) b.style.setProperty("--k", color); b.onclick = () => { PICK.hue = i; markSlips(); $("slipGrid").scrollTop = 0; }; return b; };
  $("slipHues").append(hue(-1, "Hepsi"), ...Tom.THEMES.map((t, i) => hue(i, t.name, t.main)));
  $("slipFind").oninput = e => { const n = +e.target.value, b = n && $("slipGrid").children[n - 1]; if (!b) return; PICK.hue = -1; markSlips(); b.scrollIntoView({ block: "center" }); b.classList.remove("found"); void b.offsetWidth; b.classList.add("found"); };
}
function markSlips() {
  const s = S.slips || {}, who = Object.fromEntries(Object.entries(s).filter(([id]) => byId(id)).map(([id, no]) => [no, id])), mine = s[S.me];
  for (const b of $("slipGrid").children) { const no = +b.dataset.no, id = who[no]; b.hidden = PICK.hue >= 0 && (no - 1) % Tom.THEMES.length !== PICK.hue; b.disabled = !!id && id !== S.me; b.classList.toggle("mine", id === S.me); b.classList.toggle("taken", b.disabled); b.lastChild.textContent = id ? (id === S.me ? "" : nameOf(id)) : ""; b.setAttribute("aria-label", `Kağıt ${no}, ${Tom.theme(no).name}: ${Tom.CARDS[no].filter(Boolean).join(", ")}${id ? `. ${id === S.me ? "Seninki" : nameOf(id) + " aldı"}` : ""}`); }
  [...$("slipHues").children].forEach((b, i) => b.setAttribute("aria-pressed", i - 1 === PICK.hue)); $("slipMine").textContent = mine ? `Seçtiğin kağıt: ${mine}` : "Bir kağıda dokun";
}
/* Her durumda çağrılır: lobideki kutu ve açıksa kağıt penceresi */
function renderSlips() {
  const on = S.settings.letters && S.settings.letterKind === "tombala", d = $("slips"), busy = S.tombala?.inn && ["ready", "letters"].includes(S.phase);
  if (d.open) { if (!on || busy || me().watch) d.close(); else markSlips(); }
  const box = $("tomPick"); box.hidden = !on || S.phase !== "lobby"; if (box.hidden) return;
  const s = S.slips || {}, mine = s[S.me], inn = S.players.filter(p => !p.watch), got = inn.filter(p => s[p.id]), rest = inn.filter(p => !s[p.id]), t = el("div", "tp-side"); box.replaceChildren(el("h2", "", "Tombala kağıdın"));
  if (!me().watch) { if (mine) t.append(slipCard(mine)); t.append(btn(mine ? "Başka kağıt seç" : "Kağıdını seç", "slips", {}, mine ? "" : "main")); box.append(t); }
  const p = el("p"); if (got.length) p.append("Seçenler: ", joined(got.map(x => `${x.name} (${s[x.id]})`)), ". "); if (rest.length) p.append(`Seçmeyene rastgele kağıt gelir: ${joined(rest.map(x => x.name))}.`); box.append(p);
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
