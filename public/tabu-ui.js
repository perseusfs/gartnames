/* Yasak modunun ekranları. app.js'in yardımcılarını kullanır. */
const tellerOf = t => S.players.find(p => p.id === S.tabu.chef[t]);
const isTeller = () => !!me().team && S.tabu.chef[me().team] === S.me && (!words() || me().team === S.turn);
const pts = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const tabuLeaders = () => (words()
  ? [["En çok anlatan", s => s.good, 1], ["En çok yasak söyleyen", s => s.wrong, 1], ["En çok yasak yakalayan", s => s.caught, 1], ["En çok sabotaj", s => s.sab, 1]]
  : [["En çok bilen", s => s.good, 1], ["En çok bildiren şef", s => s.told, 1], ["En çok yanlış tahmin", s => s.wrong, 1], ["En çok sabotaj", s => s.sab, 1]]);

/* ---- lobi ---- */
function renderTabuLobby(box) {
  for (const t of ["red", "blue"]) {
    const people = S.players.filter(p => p.team === t), sec = el("section", "lobby-team " + t), top = el("header"), d = el("div", "role"), ul = el("ul");
    top.append(el("h2", "", TEAM[t] + " takım"), el("span", "", `${people.length} kişi`)); people.forEach(p => ul.append(person(p, t))); d.append(ul);
    if (me().team !== t) d.append(btn("Bu takıma geç", "seat", { team: t, role: "agent" }));
    sec.append(top, d); box.append(sec);
  }
  const idle = S.players.filter(p => !p.team);
  $("lobbyIdle").replaceChildren(...(idle.length ? ["Takım seçmeyenler:", ...idle.map(p => { const b = el("b", p.connected ? "" : "away", p.name); if (isHost()) b.append(manage(p)); return b; })] : []));
  const ready = ["red", "blue"].every(t => S.players.filter(p => p.team === t && p.connected).length >= 2);
  $("lobbyHint").textContent = !me().team ? "Takımını seç." : !ready ? ["red", "blue"].map(t => [t, 2 - S.players.filter(p => p.team === t && p.connected).length]).filter(x => x[1] > 0).map(([t, n]) => `${TEAM[t]} takıma ${n} kişi`).join(", ") + " daha lazım." : isHost() ? "Herkes hazır, başlatabilirsin." : "Oda sahibinin başlatması bekleniyor.";
  $("startBtn").hidden = !isHost(); $("startBtn").disabled = !ready || (!words() && S.poolSize < 25); $("startBtn").textContent = "Oyunu başlat";
  $("shuffleBtn").hidden = !isHost(); $("shuffleBtn").disabled = S.players.filter(p => p.connected).length < 4;
  const sc = S.score; $("lobbyScore").hidden = !(sc.red + sc.blue); $("lobbyScore").firstChild.textContent = scoreText(); $("lobbyScore").lastElementChild.hidden = !isHost();
}

/* ---- üst satır ve alt satır ---- */
function tabuStatus() {
  const T = S.tabu, w = words(), who = w ? tellerOf(S.turn)?.name || "Şef" : "", mine = isTeller();
  $("status").textContent = S.paused ? "Oyun durduruldu" : S.phase === "reveal" ? (w ? "Tur bitti" : "Çizimler açıldı")
    : S.phase === "ready" ? (w ? (mine ? "Anlatma sırası sende" : `Sıra ${who} adlı oyuncuda`) : mine ? "Çizmeye hazırlan" : "Tahmine hazırlan")
    : mine ? (w ? "Anlat" : "Çiz") : w ? (me().team === S.turn ? "Dinle ve bil" : me().team ? "Yasağı yakala" : `${who} anlatıyor`) : me().team ? "Tahminini yaz" : "İki şef de çiziyor";
  $("last").textContent = S.last || (w && S.phase === "telling" && mine ? `${T.pass} pas hakkın var.` : mine && S.phase === "drawing" ? "Harf ve rakam çizmek yasak." : `Hedef ${S.settings.tabuGoal} puan`);
  if (S.phase === "drawing" && me().team) document.title = "● Yarış sürüyor";
}
function tabuActions(a) {
  if (S.paused) { a.append(el("p", "", "Oda sahibi devam ettirince kaldığı yerden sürer.")); if (isHost()) a.append(btn("Devam et", "pause", {}, "main")); return; }
  if (isHost() && words() && ["telling", "reveal"].includes(S.phase) && S.tabu.list.length) a.append(btn("Son kelimeyi geri al", "untell"));
  if (S.phase === "reveal") { a.prepend(el("p", "", "Birazdan yeni tur başlıyor.")); if (isHost()) a.append(btn("Sonraki tur", "skip", {}, "main")); }
}
acts.untell = () => ask("untell"); acts.ready = () => ask("ready"); 
/* Kart yeni geldiyse basış eski karta aittir, sayılmaz */
let cardSeen = 0, cardAt = 0;
acts.tell = d => { if (Date.now() - cardAt > 600) ask("tell", { how: d.how, n: +d.n }); };

/* ---- ana ekran ---- */
let sheetOf = null;
function renderTabu() {
  const T = S.tabu, on = !!T, over = S.phase === "over", w = words();
  if (T?.card && T.card.id !== cardSeen) { cardSeen = T.card.id; cardAt = Date.now(); }
  // Sabotaj paneli Yasak modunda sağ sütunda durur, öbür modlarda kâğıdın altına döner
  const panel = $("sabPanel"), inBox = panel.parentElement === $("tabuBox");
  if (on !== inBox) on ? $("tabuBox").insertBefore(panel, $("tellBox")) : $("history").before(panel);
  $("tabuBox").hidden = !on || over;
  if (!on) { for (const k of ["secret", "tcard", "tbtns", "duel"]) $(k).hidden = true; $("paper").hidden = false; return; }
  const both = !w && !over && (S.phase === "reveal" || !me().team);
  $("paper").hidden = over || both;
  $("secret").hidden = w || over || both || !T.card?.word; if (!$("secret").hidden) $("secret").replaceChildren(el("span", "", "Çiz:"), el("b", "", T.card.word));
  $("tcard").hidden = !w || over; if (w && !over) renderCard(); renderButtons();
  renderDuel(both); renderGuesses(); renderTold();
}
function renderCard() {
  const T = S.tabu, box = $("tcard"); if (!T || !words() || S.phase === "over") return;
  const c = T.card, t = S.turn, who = tellerOf(t)?.name || "Şef", say = (big, small) => { const d = el("div", "tmsg"); d.append(el("b", "", big), el("span", "", small)); box.replaceChildren(d); };
  box.className = "tcard " + t;
  if (S.paused) return say("Oyun durdu", "Kart, oyun sürünce geri gelir.");
  if (S.phase === "ready") return say(isTeller() ? "Hazır mısın?" : `${who} hazırlanıyor`, isTeller() ? "Başla deyince süren işler." : me().team === t ? "Sesli tahmin edeceksiniz, bilince o basacak." : "Kelimeyi ve yasakları göreceksin. Yasağı duyunca bas.");
  if (S.phase === "reveal") { const n = T.list.reduce((s, x) => s + (x.how === "iyi" ? 1 : x.how === "tabu" ? -1 : 0), 0); return say(`${who}: ${pts(n)}`, `${T.list.filter(x => x.how === "iyi").length} kelime bilindi, ${T.list.filter(x => x.how === "tabu").length} tabu.`); }
  if (!c?.word) return say(`${who} anlatıyor`, "Bildiğini sesli söyle.");
  const h = el("div", "tw"), ul = el("ul"), hide = sab.desk.has("kor"); writeWord(h, c.word); h.style.setProperty("--w", Math.max(...c.word.split(" ").map(wide)).toFixed(2));
  for (const b of c.ban) { const li = el("li", hide ? "hid" : ""); hide ? li.textContent = "Gizlendi" : writeWord(li, b); ul.append(li); }
  box.replaceChildren(h, ul);
}
function renderButtons() {
  const T = S.tabu, box = $("tbtns"), w = words(), go = w && !S.paused, list = [], n = T.card?.id;
  if (go && S.phase === "ready" && isTeller()) list.push(["Başla", "ready", {}, "main"]);
  if (go && S.phase === "telling" && isTeller()) { const lock = S.sab?.endless?.type === "paskilit"; list.push(["Bildiler", "tell", { how: "iyi", n }, "good"], [lock ? "Pas kilitli" : `Pas (${T.pass})`, "tell", { how: "pas", n }, "", lock || !T.pass]); }
  if (go && S.phase === "telling" && me().team && me().team !== S.turn) list.push(["Yasak!", "tell", { how: "tabu", n }, "taboo"]);
  box.hidden = !list.length; const sig = JSON.stringify(list); if (box.dataset.sig === sig) return; box.dataset.sig = sig; // basılıyken düğme kaybolmasın
  // Aynı düğmeler duruyorsa yalnızca kart numarası yenilenir
  const old = [...box.children]; if (old.length === list.length && old.every((b, i) => b.textContent === list[i][0])) return old.forEach((b, i) => { Object.assign(b.dataset, list[i][2]); b.disabled = !!list[i][4]; });
  box.replaceChildren(...list.map(([t, a, d, c, off]) => { const b = btn(t, a, d, c); b.disabled = !!off; return b; }));
}
/* İki çizim yan yana: tur sonunda herkese, tur sürerken izleyicilere */
function renderDuel(on) {
  const box = $("duel"), T = S.tabu; box.hidden = !on; if (!on) { sheetOf = null; return; }
  const r = T.result; box.replaceChildren();
  if (r?.word) { box.append(el("h2", "", r.word), el("p", "", r.won ? `${r.by} ${(r.ms / 1000).toFixed(1).replace(".", ",")} saniyede bildi.` : "Kimse bilemedi, puan yok.")); }
  sheetOf = {};
  for (const t of ["red", "blue"]) {
    const f = el("figure", t + (r?.won === t ? " won" : "")), c = el("canvas"), cap = el("figcaption"); c.width = 800; c.height = 500; sheetOf[t] = c;
    cap.append(el("span", "", tellerOf(t)?.name || TEAM[t]), el("span", "", r?.won === t ? "+1" : "")); f.append(c, cap); box.append(f);
  }
  paintDuel();
}
let duelAt = null;
function paintDuel() {
  duelAt = null; if (!sheetOf || !S?.tabu?.paper) return;
  for (const t of ["red", "blue"]) { const g = sheetOf[t].getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(thumbFull(S.tabu.paper[t]), 0, 0, 800, 500); }
}
for (const e of ["draw", "drawings"]) socket.on(e, () => { if (sheetOf && !duelAt) duelAt = setTimeout(paintDuel, 120); });

/* ---- tahmin yazma ---- */
function renderGuesses() {
  const T = S.tabu, can = !words() && S.phase === "drawing" && !S.paused && !!me().team && !isTeller(), form = $("guessForm"), was = form.hidden;
  form.hidden = !can; $("guessList").hidden = words() || S.phase === "over" || !me().team; if (can && was) { $("guessInput").value = ""; if (matchMedia("(pointer: fine)").matches) $("guessInput").focus(); }
  $("guessList").replaceChildren(...[...T.guesses].reverse().slice(0, 12).map(g => { const li = el("li"); li.append(el("small", "", g.name), el("b", "", g.text)); if (g.ok || g.near) li.append(el("em", "", g.ok ? "bildi" : "çok yakın")); return li; }));
}
$("guessForm").onsubmit = async e => {
  e.preventDefault(); const i = $("guessInput"), text = i.value.trim(); if (!text) return;
  i.value = ""; i.focus(); const r = await ask("guess", { text }); if (r.near && !i.value) i.value = text;
};
function renderTold() {
  const T = S.tabu, box = $("tellBox"); box.replaceChildren(); if (!words()) return; if (!T.list.length) { if (me().team) box.append(el("p", "empty-told", "Bu turda anlatılan kelimeler burada birikir.")); return; }
  const head = el("div", "tell-head"), ul = el("ol", "told"); head.append(el("h2", "", "Bu turun kelimeleri")); box.append(head, ul);
  for (const x of [...T.list].reverse()) { const li = el("li", x.how); li.append(el("b", "", x.word)); if (x.how === "tabu") li.append(el("small", "", `${x.by} yakaladı`)); li.append(el("i", "", x.how === "iyi" ? "+1" : x.how === "tabu" ? "−1" : "pas")); ul.append(li); }
}

function announceTabu(was) {
  const T = S.tabu, W = was.tabu; if (!W) return;
  if (T.n !== W.n) { if (words()) banner(S.turn, isTeller() ? "Anlatma sırası sende" : `Sıra ${TEAM[S.turn].toLowerCase()} takımda`); else if (isTeller()) banner(me().team, "Çizme sırası sende"); if (isTeller()) Fx.play("mine", 200); return; }
  if (S.phase !== was.phase && S.phase !== "reveal") return Fx.play("clue");
  if (T.list.length > W.list.length) { const h = T.list.at(-1).how; return Fx.play(h === "iyi" ? "good" : h === "tabu" ? "objection" : "flip"); }
  if (S.phase === "reveal" && was.phase !== "reveal") Fx.play(words() || !T.result.won ? "neutral" : T.result.won === me().team ? "good" : "bad");
}
