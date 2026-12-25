const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const store = (box, key, val) => { try { if (val === undefined) return box().getItem(key); val === null ? box().removeItem(key) : box().setItem(key, val); } catch { return null; } };
const tab = () => sessionStorage, disk = () => localStorage;

const socket = io();
const TEAM = { red: "Kırmızı", blue: "Mavi" };
const other = t => (t === "red" ? "blue" : "red");
const numText = n => (n === -1 ? "∞" : String(n));
const clueNum = c => numText(c.number) + (c.plus ? ` +${c.plus}` : "");
let invite = (new URLSearchParams(location.search).get("oda") || "").trim().toUpperCase(); // davet bağlantısındaki kod
let S = null, code = null, categories = [], drawings = JSON.parse(store(tab, "carry") || "{}"), shown = null, deadline = null, number = null, prev = {};

const painter = new Painter($("canvas"), true);
const pad = new Pad($("canvas"), m => {
  const id = S?.clue?.id, ops = drawings[id];
  if (!ops || !Ops.apply(ops, m)) return;
  painter.live(ops, m);
  socket.emit("draw", { id, m });
  syncSubmit();
});

/* ---- sunucu ---- */
const ask = (event, data = {}) => new Promise(done => socket.timeout(8000).emit(event, data, (err, r) => {
  const res = err ? { ok: false, error: "Sunucu yanıt vermedi." } : r;
  if (!res.ok && event !== "room:join" && event !== "room:create") toast(res.error);
  done(res);
}));
function toast(text) {
  $("toast").textContent = text; $("toast").hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { $("toast").hidden = true; }, 3500);
}
async function enter(event, data) {
  const r = await ask(event, data);
  if (!r.ok) return r;
  code = r.code;
  store(tab, "seat", JSON.stringify({ code, token: r.token }));
  store(disk, "seat:" + code, r.token);
  // Sunucu yeniden başlamış: ondaki eksik çizimleri buradan tamamla
  for (const id of r.need || []) if (drawings[id]) socket.emit("room:drawing", { id, ops: drawings[id] });
  invite = ""; back.code = null;
  // Oda, geçmişte ana sayfanın üstüne eklenir: geri tuşu siteden çıkarmaz, ana sayfaya döner
  if (!history.state?.room) { history.replaceState(null, "", location.pathname); history.pushState({ room: code }, ""); }
  else if (history.state.room !== code) history.replaceState({ room: code }, "");
  showUrl();
  return r;
}
store(tab, "carry", null);
/* ---- geri tuşu ---- odadan ayrılmadan ana sayfaya döner, koltuk bir süre saklanır */
const back = { code: null, quiet: false };
function showReturn() {
  $("returnBtn").hidden = !back.code;
  $("returnBtn").textContent = hideOn() ? "Odana geri dön" : `${back.code} odasına geri dön`;
}
async function returnToRoom(c) {
  const r = await enter("room:join", { code: c, name: store(disk, "name"), token: store(disk, "seat:" + c) });
  if (!r.ok) { back.code = null; showReturn(); toast(r.error); if (history.state?.room) history.replaceState(null, "", location.pathname); }
}
addEventListener("popstate", e => {
  if (back.quiet) { back.quiet = false; return; }
  const to = e.state?.room;
  if (S && !to) { const c = code; ask("room:away"); goHome(); back.code = c; showReturn(); }
  else if (!S && to) returnToRoom(to); // ileri tuşu
});
/* Sunucu, bu sekme gerçekten açık mı diye sorar */
socket.on("alive", ok => ok());
/* Sunucuya yeni sürüm yüklenmiş: çizimleri yanına alıp sayfayı bir kez yenile */
socket.on("build", v => {
  const own = document.querySelector("meta[name=build]").content;
  if (v === own || store(tab, "built") === v) return;
  store(tab, "built", v);
  if (S) store(tab, "carry", JSON.stringify(drawings));
  location.reload();
});
socket.on("connect", async () => {
  $("offline").hidden = true;
  const seat = JSON.parse(store(tab, "seat") || "null");
  if (!seat || (invite && invite !== seat.code)) return;
  const r = await enter("room:join", { code: seat.code, token: seat.token, resume: true, name: store(disk, "name"), save: store(tab, "save") });
  if (!r.ok && !r.error.startsWith("Sunucu")) { const had = S; goHome(); if (had) toast("Oda kapanmış. Yeni bir oda kurabilirsin."); }
});
socket.on("disconnect", why => { pad.stop(); pad.enabled = false; if (S && why !== "io server disconnect") $("offline").hidden = false; });
socket.on("bye", text => { goHome(); toast(text); setTimeout(() => socket.connect(), 300); });
socket.on("drawings", d => { Object.assign(drawings, d); for (const id in d) thumbs.delete(+id); shown = null; if (S) { paintPaper(); syncObject(); } });
socket.on("draw", ({ id, m }) => {
  const ops = drawings[id];
  if (ops && Ops.apply(ops, m) && shown === id) painter.live(ops, m);
});
let latest = null, hold = null;
socket.on("state", (s, save) => {
  code = s.code; latest = s;
  if (save) store(tab, "save", save);
  if (s.clue && !drawings[s.clue.id]) drawings[s.clue.id] = [];
  if (hold) return; // kart dönüyor, bitince en son durum gösterilecek
  const i = S && S.cards.length && s.cards.length && S.cards[0].word === s.cards[0].word ? s.cards.findIndex((c, k) => c.revealed && !S.cards[k].revealed) : -1;
  if (i >= 0) return flip(i, s);
  show(s);
});
function show(s) {
  const was = S; S = s;
  deadline = s.remaining === null || s.paused ? null : Date.now() + s.remaining;
  // Kopan şefin yeri saklanırken "Şef ol" görünmez, süre dolunca çıkar
  s.at = Date.now(); clearTimeout(show.t);
  const wait = Math.max(0, ...s.players.map(p => p.hold || 0));
  if (wait) show.t = setTimeout(() => { if (S === s) render(); }, wait + 200);
  render(); announce(was); keepAwake();
}
/* Açılan kart önce döner; tur ya da oyun bittiyse sonuç kart döndükten sonra görünür. */
function flip(i, s) {
  const color = s.cards[i].color, killer = color === "assassin", mid = killer ? 1500 : 620;
  const good = color === S.turn, ends = s.clue?.id !== S.clue?.id || s.phase === "over";
  cards[i].classList.remove("turning", "killer"); void cards[i].offsetWidth;
  const next = ends ? { ...S, held: true, marks: [], canObject: false, cards: S.cards.map((c, k) => (k === i ? s.cards[k] : c)) } : s;
  if (ends) { S = next; deadline = null; render(); } else show(s);
  cards[i].classList.add("turning"); if (killer) cards[i].classList.add("killer");
  Fx.play("flip"); Fx.play(killer ? "assassin" : good ? "good" : color === "neutral" ? "neutral" : "bad", killer ? 700 : 280);
  if (killer) setTimeout(() => document.body.classList.add("dark"), 700);
  setTimeout(() => cards[i].classList.remove("turning", "killer"), mid + 300);
  if (ends) hold = setTimeout(() => { hold = null; document.body.classList.remove("dark"); if (latest) show(latest); }, mid + (killer ? 700 : 350));
}
function announce(was) {
  if (!was || S.phase === "lobby") return;
  const m = me(), my = m.team === S.turn;
  if (S.phase === "over") { if (was.phase !== "over" && was.phase !== "lobby") { banner(S.winner, `${TEAM[S.winner]} takım kazandı`); Fx.play("win", 150); } return; }
  if (S.objection && !was.objection) return Fx.play("objection");
  if (S.clue.id !== was.clue?.id) { banner(S.turn, `Sıra ${TEAM[S.turn].toLowerCase()} takımda`); if (my && m.role === "spy") Fx.play("mine", 200); }
  else if (S.phase === "guessing" && was.phase === "drawing") Fx.play(my && m.role === "agent" ? "mine" : "clue");
}
function banner(team, text) {
  const b = $("banner"); b.className = "banner " + team; b.textContent = text; void b.offsetWidth; b.classList.add("run");
}
function goHome() {
  clearTimeout(hold); hold = latest = null; document.body.classList.remove("dark"); store(tab, "save", null);
  S = null; code = null; drawings = {}; shown = null; thumbs.clear();
  store(tab, "seat", null); $("offline").hidden = true;
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
  back.code = null; showReturn();
  if (history.state?.room) { back.quiet = true; history.back(); }
  document.body.dataset.table = "none"; document.title = "Gartnames";
  $("lobby").hidden = $("game").hidden = true; $("welcome").hidden = false;
}

/* ---- giriş ---- */
/* Yayıncılar için: kod ekranda, başlıkta ve adres çubuğunda görünmez, davet bağlantısı yine kopyalanır */
const hideOn = () => store(disk, "hideCode") === "1";
function showUrl() {
  if (code) history.replaceState(history.state, "", hideOn() ? location.pathname : "?oda=" + code);
  else if (hideOn()) history.replaceState(history.state, "", location.pathname);
}
function setHide(on) {
  store(disk, "hideCode", on ? "1" : null);
  document.body.classList.toggle("hidecode", on); $("hideCode").checked = on;
  $("hideBtn").textContent = on ? "👁️ Kodu göster" : "🙈 Kodu gizle";
  showUrl(); showReturn(); if (S) { if (S.phase === "lobby") renderLobby(); else renderMenu(); }
}
$("hideCode").onchange = e => setHide(e.target.checked);
$("name").value = store(disk, "name") || "";
$("code").value = invite; setHide(hideOn());
if (invite) document.body.classList.add("invited");
async function submitEntry(create) {
  const name = $("name").value.trim(), c = $("code").value.trim().toUpperCase();
  $("entryError").textContent = "";
  if (!name) { $("entryError").textContent = "Önce adını yaz."; return $("name").focus(); }
  if (!create && !c) { $("entryError").textContent = "Katılmak için oda kodunu yaz."; return $("code").focus(); }
  store(disk, "name", name);
  const r = await enter(create ? "room:create" : "room:join", create ? { name } : { code: c, name, token: store(disk, "seat:" + c) });
  if (!r.ok) $("entryError").textContent = r.error;
}
$("entry").noValidate = true;
$("entry").onsubmit = e => { e.preventDefault(); submitEntry(false); };
$("createBtn").onclick = () => submitEntry(true);
$("returnBtn").onclick = () => returnToRoom(back.code);

/* ---- ortak eylemler ---- */
const acts = {
  async invite() {
    const url = `${location.origin}/?oda=${code}`;
    try { await navigator.clipboard.writeText(url); toast("Davet bağlantısı kopyalandı."); }
    catch { if (hideOn()) toast("Tarayıcı kopyalamaya izin vermedi. Kodu göster, elle kopyala."); else prompt("Bağlantıyı kopyala:", url); }
  },
  async leave() { await ask("room:leave"); store(disk, "seat:" + code, null); goHome(); },
  start: () => ask("start"), lobby: () => ask("lobby"), skip: () => ask("skip"), pass: () => ask("pass"),
  help: () => { $("help").showModal(); $("help").scrollTop = 0; },
  manage: d => openManage(d.id),
  assign: d => { $("manage").close(); ask("assign", { id: d.id, team: d.team || null, role: d.role }); },
  score: () => ask("score"), pause: () => ask("pause"),
  shuffle: () => { if (S.settings.series > 1 && S.score.red + S.score.blue && !confirm("Takımlar değişince seri skoru sıfırlanır. Karıştıralım mı?")) return; ask("shuffle"); },
  object: () => ask("object"),
  accept: () => ask("answer", { accept: true }), refuse: () => ask("answer", { accept: false }), album: () => saveAlbum(),
  hide: () => setHide(!hideOn()),
  watch: () => ask("seat", { team: null }),
  seat: d => ask("seat", { team: d.team, role: d.role }),
  kick: d => { $("manage").close(); if (confirm(`${S.players.find(p => p.id === d.id)?.name || "Oyuncu"} odadan çıkarılsın mı?`)) ask("kick", { id: d.id }); },
  reveal: d => ask("reveal", { card: +d.card, clue: S.clue.id })
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (b) { acts[b.dataset.act](b.dataset); if (b.closest(".menu")) $("menu").open = false; }
  else if (!e.target.closest(".menu")) $("menu").open = false;
});
function btn(text, act, data, cls = "") {
  const b = el("button", "btn " + cls, text); b.type = "button"; b.dataset.act = act; Object.assign(b.dataset, data); return b;
}

/* ---- çizim ekranı: genel ---- */
const me = () => S.players.find(p => p.id === S.me) || {};
const words = () => S.settings.clue === "word";
const isHeld = p => p.connected || (p.hold || 0) > Date.now() - S.at; // koltuğu dolu sayılır
const isHost = () => S.hostId === S.me;
function render() {
  const lobby = S.phase === "lobby";
  $("welcome").hidden = true; $("lobby").hidden = !lobby; $("game").hidden = lobby;
  document.body.dataset.table = lobby ? "none" : S.phase === "over" ? S.winner : S.turn;
  if (lobby) { document.title = "Gartnames lobi"; shown = null; renderLobby(); } else renderGame();
  // Ekran değişince ya da çizim sırası gelince sayfanın başına dön (telefonda kaydırılmış olabilir)
  if (lobby !== prev.lobby || (isDrawer() && S.clue?.id !== prev.clue)) scrollTo(0, 0);
  prev = { lobby, clue: S.clue?.id };
}

/* ---- lobi ---- */
const timeLabel = n => (n ? (n % 60 ? `${n} saniye` : `${n / 60} dakika`) : "Sınırsız");
for (const id of ["drawTime", "guessTime"]) {
  for (const n of [60, 90, 120, 180, 0]) $(id).append(new Option(timeLabel(n), n));
  $(id).onchange = e => ask("settings", { [id]: +e.target.value });
}
for (const n of [0, 10, 15, 30]) $("bonus").append(new Option(n ? `+${n} saniye` : "Yok", n));
$("bonus").onchange = e => ask("settings", { bonus: +e.target.value });
$("series").onchange = e => ask("settings", { series: +e.target.value });
$("rotate").onchange = e => ask("settings", { rotate: e.target.value === "1" });
$("level").onchange = e => ask("settings", { level: e.target.value });
$("modes").onchange = e => ask("settings", { clue: e.target.value.replace("+", ""), sabotage: e.target.value.endsWith("+") });
fetch("/api/categories").then(r => r.json()).then(list => {
  categories = list;
  for (const c of list) {
    const l = el("label", "cat"), i = el("input");
    i.type = "checkbox"; i.value = c.id; i.onchange = sendCats;
    l.append(i, el("span", "", c.label)); $("cats").append(l);
  }
  if (S?.phase === "lobby") renderLobby();
});
const catInputs = () => [...$("cats").querySelectorAll("input")];
const sendCats = () => ask("settings", { categories: catInputs().filter(i => i.checked).map(i => i.value) });
$("catsAll").onclick = () => { catInputs().forEach(i => { i.checked = true; }); sendCats(); };
$("catsNone").onclick = () => { catInputs().forEach(i => { i.checked = false; }); sendCats(); };
$("custom").onchange = e => ask("settings", { custom: e.target.value });

function person(p, team) {
  const li = el("li", (p.connected ? "" : "away ") + (p.id === S.me ? "me" : ""));
  li.append(el("span", "name", p.name));
  if (p.id === S.hostId) li.append(el("small", "tag", "oda sahibi"));
  if (!p.connected) li.append(el("small", "", "bağlantı yok"));
  else if (p.id === S.me) li.append(el("small", "tag you", "sen"));
  if (isHost()) li.append(manage(p));
  return li;
}
/* Oda sahibi: rol ver ya da çıkar */
const ROLES = [["red", "spy", "Kırmızı şef"], ["blue", "spy", "Mavi şef"], ["red", "agent", "Kırmızı ajan"], ["blue", "agent", "Mavi ajan"]];
function manage(p) {
  const b = btn("Yönet", "manage", { id: p.id }, "tiny manage");
  b.setAttribute("aria-label", `${p.name}: rol ver ya da çıkar`);
  return b;
}
function openManage(id) {
  const p = S.players.find(x => x.id === id), d = $("manage"); if (!p) return;
  d.querySelector("h2").textContent = p.name;
  const give = (team, role, text) => {
    const b = btn(text, "assign", { id, role, ...(team ? { team } : {}) }, team || "none");
    b.disabled = (p.team || "") === (team || "") && (!team || p.role === role); return b;
  };
  const out = [...ROLES.map(r => give(...r)), give(null, "agent", "Takımsız bırak")];
  if (id !== S.me) out.push(btn("Odadan çıkar", "kick", { id }, "out"));
  d.querySelector("div").replaceChildren(...out);
  if (!d.open) d.showModal();
}
function renderLobby() {
  $("lobbyCode").textContent = hideOn() ? "••••" : S.code;
  const m = me(), box = $("lobbyTeams"); box.replaceChildren();
  for (const t of ["red", "blue"]) {
    const sec = el("section", "lobby-team " + t);
    sec.append(el("h2", "", TEAM[t] + " takım"));
    for (const [role, title, hint] of [["spy", "Şef", "Anahtarı görür, ipucu verir"], ["agent", "Ajanlar", "İpucuna bakıp kartları açar"]]) {
      const people = S.players.filter(p => p.team === t && p.role === role), d = el("div", "role");
      const h = el("h3", "", title); h.append(el("small", "", hint)); d.append(h);
      const ul = el("ul"); people.forEach(p => ul.append(person(p, t))); d.append(ul);
      const mine = m.team === t && m.role === role, full = role === "spy" && people.some(isHeld);
      if (!mine && !full) d.append(btn(role === "spy" ? "Şef ol" : "Ajan ol", "seat", { team: t, role }));
      sec.append(d);
    }
    box.append(sec);
  }
  const idle = S.players.filter(p => !p.team);
  $("lobbyIdle").replaceChildren(...(idle.length ? ["Takım seçmeyenler:", ...idle.map(p => { const b = el("b", p.connected ? "" : "away", p.name); if (isHost()) b.append(manage(p)); return b; })] : []));
  const ready = ["red", "blue"].every(t => ["spy", "agent"].every(r => S.players.some(p => p.team === t && p.role === r && p.connected)));
  $("lobbyHint").textContent = !m.team ? "Takımını ve rolünü seç." : !ready ? "Her takıma bir şef ve en az bir ajan gerekiyor." : isHost() ? "Herkes hazır, başlatabilirsin." : "Oda sahibinin başlatması bekleniyor.";
  $("settings").disabled = !isHost();
  $("startBtn").hidden = !isHost(); $("startBtn").disabled = !ready || S.poolSize < 25;
  const sc = S.score;
  $("lobbyScore").hidden = !(sc.red + sc.blue); $("lobbyScore").firstChild.textContent = scoreText();
  $("lobbyScore").lastElementChild.hidden = !isHost();
  $("shuffleBtn").hidden = !isHost(); $("shuffleBtn").disabled = S.players.filter(p => p.connected).length < 4;
  $("series").value = S.settings.series; $("rotate").value = S.settings.rotate ? "1" : "0";
  $("bonus").value = S.settings.bonus; $("level").value = S.settings.level;
  for (const r of $("modes").querySelectorAll("input")) r.checked = r.value === S.settings.clue + (S.settings.sabotage ? "+" : "");
  $("drawTime").value = S.settings.drawTime; $("guessTime").value = S.settings.guessTime;
  catInputs().forEach(i => { i.checked = S.settings.categories.includes(i.value); });
  if (document.activeElement !== $("custom")) $("custom").value = S.settings.custom.join(", ");
  $("poolSize").textContent = S.poolSize < 25 ? `${S.poolSize} kelime, en az 25 gerekiyor` : `${S.poolSize} kelime`;
}

/* ---- oyun ---- */
const cards = Array.from({ length: 25 }, (_, i) => {
  const cell = el("div", "cell"), b = el("button", "card"); b.type = "button";
  b.append(el("span", "word"), el("span", "who"), el("span", "cover"));
  b.onclick = () => ask("mark", { card: i });
  const open = el("button", "confirm", "✓"); open.type = "button"; open.dataset.act = "reveal"; open.dataset.card = i; open.title = "Kesinleştir, kartı aç";
  cell.append(b, open); $("board").append(cell);
  return b;
});
const isSpyTurn = () => S.phase === "drawing" && !S.held && !S.paused && !S.objection && me().team === S.turn && me().role === "spy";
const isDrawer = () => isSpyTurn() && !isFrozen();
function renderGame() {
  const m = me(), over = S.phase === "over";
  const free = !S.held && !S.paused && !S.objection;
  const drawing = S.phase === "drawing" && !S.held && m.team === S.turn && m.role === "spy";
  const guessing = S.phase === "guessing" && free && m.team === S.turn && m.role === "agent";
  $("game").classList.toggle("over", over); $("game").classList.toggle("drawing", drawing); $("game").classList.toggle("words", words());

  renderTeam($("teamRed"), "red"); renderTeam($("teamBlue"), "blue"); renderMenu();

  const spyName = S.players.find(p => p.team === S.turn && p.role === "spy")?.name;
  $("status").textContent = over ? `${TEAM[S.winner]} takım kazandı`
    : S.paused ? "Oyun durduruldu"
    : S.objection ? "İtiraz var, oyun durdu"
    : drawing ? (words() ? "İpucu sırası sende" : "Çizim sırası sende")
    : guessing ? "Tahmin sırası sizde"
    : S.phase === "drawing" ? (spyName ? `${spyName} ${words() ? "ipucu düşünüyor" : "çiziyor"}` : `${TEAM[S.turn]} takımın şefi yok`)
    : `${TEAM[S.turn]} takım tahmin ediyor`;
  $("last").textContent = over ? (S.reason === "assassin" ? `${TEAM[other(S.winner)]} takım suikastçıyı buldu. ` : "") + (S.last || "")
    : S.last || (drawing ? (words() ? "Tahtadaki kelimeler yasak." : "Harf ve rakam çizmek yasak.") : "");
  document.title = drawing || guessing ? "● Sıra sende" : "Gartnames";

  S.cards.forEach((c, i) => {
    const b = cards[i], marks = S.marks.filter(x => x.card === i), mine = marks.some(x => x.id === S.me);
    const spin = ["turning", "killer"].filter(x => b.classList.contains(x)).join(" ");
    b.className = ["card", spin, c.color || "", c.revealed ? "open" : "", !c.revealed && c.color ? "key" : "", mine ? "mine" : ""].join(" ");
    b.disabled = !guessing || c.revealed;
    b.setAttribute("aria-pressed", mine);
    writeWord(b.firstChild, c.word);
    const go = b.nextSibling; go.hidden = !guessing || c.revealed; go.setAttribute("aria-label", `${c.word} kartını aç`);
    b.classList.toggle("two", c.word.includes(" "));
    b.style.setProperty("--len", Math.max(6, ...c.word.split(" ").map(w => w.length)));
    b.lastChild.textContent = c.word; b.children[1].textContent = marks.map(x => x.name).join(", ");
    const cn = c.color && { red: "kırmızı", blue: "mavi", neutral: "tarafsız", assassin: "suikastçı" }[c.color];
    b.setAttribute("aria-label", c.word + (cn ? `, ${cn}` : "") + (c.revealed ? ", açık" : ""));
  });

  const a = $("actions"); a.replaceChildren();
  if (over) {
    a.append(el("p", "", (S.champion ? "Seri bitti. " : "") + scoreText() + "." + (S.next?.length ? ` Sıradaki şefler: ${S.next.join(" ve ")}.` : "")));
    if (S.clues.length) a.append(btn(words() ? "İpuçlarını indir" : "Çizimleri indir", "album"));
    if (isHost()) a.append(btn(S.champion ? "Yeni seri" : S.settings.series > 1 ? "Sıradaki oyun" : "Tekrar oyna", "start", {}, "main"), btn("Lobiye dön", "lobby"));
  } else if (S.held || S.paused || S.objection) {
    a.append(el("p", "", S.paused ? "Oda sahibi devam ettirince kaldığı yerden sürer." : S.objection ? "İtiraz yanıtlanınca devam edilecek." : ""));
  } else if (guessing) {
    a.append(el("p", "", `Kartlara dokunup işaretle, köşedeki ✓ ile aç. ${S.guessesLeft === -1 ? "Tahmin hakkınız sınırsız." : `${S.guessesLeft} tahmin hakkınız var.`}`));
    if (S.canPass) a.append(btn("Tahmini bitir", "pass"));
  } else if (S.phase === "guessing") {
    a.append(el("p", "", S.guessesLeft === -1 ? "Sınırsız tahmin hakları var." : `Kalan tahmin hakkı: ${S.guessesLeft}.`));
  } else {
    a.append(el("p", "", drawing ? "Renkli kartları yalnızca şefler görür." : m.role === "spy" && m.team ? "Sıradaki ipucunu şimdiden düşün." : "İpucu gönderilince tahmin başlar."));
  }

  if (S.canObject) { const b = btn(words() ? "İtiraz et: kurala aykırı" : "İtiraz et: harf ya da rakam var", "object"); b.id = "objectBtn"; a.append(b); syncObject(); }
  renderObjection();
  $("pauseBtn").hidden = !isHost() || over || !!S.objection; $("pauseBtn").textContent = S.paused ? "▶" : "⏸";
  $("pauseBtn").setAttribute("aria-label", S.paused ? "Oyunu sürdür" : "Oyunu durdur"); $("pauseBtn").title = $("pauseBtn").getAttribute("aria-label");
  $("pauseCover").hidden = !S.paused; $("pauseGo").hidden = !isHost();

  if (drawing && prev.clue !== S.clue.id) { number = S.clue.draft; plus = S.clue.draftPlus; $("wordInput").value = typed = ""; }
  pad.enabled = isDrawer() && !words(); if (!pad.enabled) pad.stop();
  $("tools").hidden = !drawing; if (drawing) syncSubmit();
  paintPaper(); renderHistory(); renderSabotage(); renderResults(); maybeCup();
}
// Düğme kâğıtta çizgi belirince çıkar; çizgiler durum yayınlamadan geldiği için burada denetlenir
function syncObject() { const b = $("objectBtn"); if (b) b.hidden = words() ? S.phase !== "guessing" : !Ops.hasInk(drawings[S.clue?.id] || []); }
function renderObjection() {
  const o = S.objection, box = $("objection"); box.hidden = !o; box.replaceChildren();
  if (!o) return;
  const drawer = S.players.find(p => p.team === S.turn && p.role === "spy")?.name || "Şef";
  box.append(el("p", "", o.mine ? `${o.by} itiraz etti: ${words() ? "ipucu kurala aykırı" : "çizimde harf ya da rakam var"}.` : `${o.by} itiraz etti. ${drawer} yanıtlıyor…`));
  if (o.mine) box.append(btn("Haklı, sıra geçsin", "accept"), btn("Yok, devam edelim", "refuse"));
}
const purses = {};
function renderTeam(box, t) {
  const m = me(); box.replaceChildren();
  box.classList.toggle("active", t === (S.phase === "over" ? S.winner : S.turn));
  const n = el("strong", "", S.left[t]); n.setAttribute("aria-label", `${TEAM[t]} takımın ${S.left[t]} kartı kaldı`);
  if (S.sab) {
    const z = S.sab.purse[t], c = el("span", "purse", `⚡${z}`); c.title = `Sabotaj kasası: ${z}`; c.setAttribute("aria-label", c.title);
    if (purses[t] !== undefined && z > purses[t]) c.classList.add("gain");
    purses[t] = z; n.append(c);
  } else delete purses[t];
  const pip = pips(t); if (pip) n.append(pip);
  const ppl = el("div", "people"), spy = S.players.find(p => p.team === t && p.role === "spy");
  const line = el("div", "spy" + (spy && !spy.connected ? " away" : ""));
  line.append(el("small", "", "Şef "), el("span", "", spy ? spy.name : "yok")); ppl.append(line);
  const ag = el("div", "agents"); ag.append(el("small", "", "Ajan "));
  const list = S.players.filter(p => p.team === t && p.role === "agent");
  list.forEach((p, i) => ag.append(el("span", p.connected ? "" : "away", p.name + (i < list.length - 1 ? ", " : ""))));
  if (!list.length) ag.append(el("span", "", "yok"));
  ppl.append(ag);
  if (S.locked && (!S.locked.team || S.locked.team === t)) {
    if ((!spy || !isHeld(spy)) && !(m.team === t && m.role === "spy")) ppl.append(btn("Şef ol", "seat", { team: t, role: "spy" }, "tiny"));
    if (!m.team && !S.locked.sawKey) ppl.append(btn("Ajan ol", "seat", { team: t, role: "agent" }, "tiny"));
  }
  box.append(n, ppl);
}
function renderMenu() {
  const b = $("menuBody"); b.replaceChildren(btn(hideOn() ? "Davet bağlantısını kopyala" : `Davet et (${S.code})`, "invite"));
  b.append(btn("Nasıl oynanır?", "help"), btn(hideOn() ? "Oda kodunu göster" : "Oda kodunu gizle", "hide"), el("p", "", scoreText()));
  const watchers = S.players.filter(p => !p.team);
  if (watchers.length) b.append(el("p", "", "İzleyenler: " + watchers.map(p => p.name).join(", ")));
  if (isHost()) {
    if (S.phase !== "over") b.append(btn("Sırayı geç", "skip"), btn("Oyunu bitir, lobiye dön", "lobby"));
    const ul = el("ul"); S.players.forEach(p => ul.append(person(p))); b.append(ul);
  }
  if (me().team && S.phase !== "over") b.append(btn("İzleyici ol", "watch"));
  b.append(btn("Odadan çık", "leave"));
}

/* ---- kâğıt ve ipucu geçmişi ---- */
function paintPaper() {
  if (S.phase === "lobby") return;
  const id = S.clue?.id ?? S.clues.at(-1)?.id;
  if (id !== undefined && shown !== id) { painter.replay(drawings[id] || []); shown = id; pad.stop(); }
  const n = S.clue ? S.clue.number : S.clues.at(-1)?.number;
  $("number").hidden = n == null; if (n != null) $("number").textContent = clueNum(S.clue || S.clues.at(-1));
  if (words()) {
    const w = S.clue ? S.clue.word : S.clues.at(-1)?.word, giving = S.phase === "drawing" && $("game").classList.contains("drawing");
    $("canvas").hidden = true; $("wordInput").hidden = !giving; $("wordInput").disabled = !isDrawer();
    $("wordClue").hidden = !w; $("wordClue").textContent = w || ""; $("wordClue").style.setProperty("--len", Math.max(6, (w || "").length));
    $("paperHint").hidden = giving || !!w; $("paperHint").textContent = "İpucu burada görünecek";
    return;
  }
  $("canvas").hidden = false; $("wordInput").hidden = $("wordClue").hidden = true;
  const mine = S.phase === "drawing" && pad.enabled;
  $("paperHint").textContent = mine ? "Buraya çiz" : S.phase === "drawing" ? "Çizim burada canlı görünecek" : "";
  $("paperHint").hidden = !!(drawings[id]?.length) || S.phase !== "drawing";
}
socket.on("draw", () => { if (S?.phase === "drawing") { $("paperHint").hidden = true; syncObject(); } });
const thumbs = new Map(), scratch = document.createElement("canvas"); scratch.width = 1600; scratch.height = 1000;
let scratchPainter;
function thumbFull(id) { scratchPainter ||= new Painter(scratch); scratchPainter.replay(drawings[id] || []); return scratch; }
function thumb(id) {
  if (!thumbs.has(id)) {
    thumbFull(id);
    const c = el("canvas"); c.width = 400; c.height = 250;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(scratch, 0, 0, 400, 250);
    thumbs.set(id, c);
  }
  return thumbs.get(id);
}
function renderHistory() {
  const h = $("history"), at = h.scrollLeft; h.replaceChildren();
  const past = S.clues.filter(c => S.phase === "over" || c.id !== S.clue?.id);
  for (const c of [...past].reverse()) {
    const b = el("button", "past " + c.team); b.type = "button";
    b.setAttribute("aria-label", `${TEAM[c.team]} takımın ipucu, ${clueNum(c)} kart. Büyüt`);
    const cap = el("span", "cap"); cap.append(el("strong", "", clueNum(c)));
    if (c.word) { b.disabled = true; b.classList.add("said"); b.setAttribute("aria-label", `${c.word}, ${clueNum(c)}`); cap.prepend(el("em", "", c.word)); }
    if (c.invalid) cap.append(el("i", "void", "geçersiz"));
    for (const g of c.guesses) cap.append(el("i", g.color, g.word));
    if (!c.word) b.append(thumb(c.id));
    b.append(cap); b.onclick = () => zoom(c); h.append(b);
  }
  h.scrollLeft = at;
}
let zoomPainter;
function zoom(c) {
  const d = $("zoom"); zoomPainter ||= new Painter(d.querySelector("canvas"));
  zoomPainter.replay(drawings[c.id] || []);
  d.querySelector("p").textContent = `${c.by || TEAM[c.team] + " şef"}, ${clueNum(c)} kart. ` + (c.guesses.length ? "Açılanlar: " + c.guesses.map(g => g.word).join(", ") : "Kart açılmadı.");
  $("saveOne").onclick = () => saveImage(d.querySelector("canvas"), "cizim");
  d.showModal();
}
$("manage").onclick = e => { if (e.target === $("manage")) $("manage").close(); };
$("help").onclick = e => { if (e.target === $("help")) $("help").close(); };
$("zoom").onclick = e => { if (e.target === $("zoom")) $("zoom").close(); };

/* ---- çizimleri resim olarak kaydet ---- */
function saveImage(canvas, name) {
  canvas.toBlob(async blob => {
    const file = new File([blob], `${name}.png`, { type: "image/png" });
    // Telefonda paylaşma menüsü (WhatsApp, galeri), bilgisayarda indirme
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = el("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, "image/png");
}
async function saveAlbum() {
  await document.fonts.ready;
  const list = S.clues, cols = Math.min(3, list.length), W = 560, H = 350, cap = 104, gap = 28, top = 150;
  const rows = Math.ceil(list.length / cols), width = Math.max(cols * (W + gap) + gap, 2 * (W + gap) + gap);
  const c = document.createElement("canvas"); c.width = width; c.height = top + rows * (H + cap + gap) + gap / 2;
  const g = c.getContext("2d"), css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue("--" + n).trim();
  const font = (w, s) => { g.font = `${w} ${s}px "Sofia Sans Condensed", sans-serif`; };
  g.fillStyle = "#3b2a55"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fff"; font(800, 60); g.fillText(`${TEAM[S.winner]} takım kazandı`, gap, 72);
  font(500, 32); g.fillText(`Gartnames. ${scoreText()}`, gap, 118);
  list.forEach((q, i) => {
    const x = gap + i % cols * (W + gap), y = top + Math.floor(i / cols) * (H + cap + gap);
    g.fillStyle = col(q.team); g.fillRect(x, y, W, H + cap);
    g.imageSmoothingQuality = "high"; 
    if (q.word) {
      g.fillStyle = "#fff"; g.fillRect(x, y, W, H); g.fillStyle = "#1b1b2f"; g.textAlign = "center";
      font(800, 100); font(800, Math.min(100, 100 * (W - 50) / g.measureText(q.word.toLocaleUpperCase("tr")).width));
      g.fillText(q.word.toLocaleUpperCase("tr"), x + W / 2, y + H / 2 + 32); g.textAlign = "left";
    } else g.drawImage(thumbFull(q.id), x, y, W, H);
    g.fillStyle = "#fff"; font(800, 64); const n = clueNum(q); g.fillText(n, x + 14, y + H + 72);
    let tx = x + 30 + g.measureText(n).width, ty = y + H + 42; const x0 = tx;
    font(700, 27);
    for (const w of q.guesses) {
      const tw = g.measureText(w.word).width + 26;
      if (tx + tw > x + W - 8) { tx = x0; ty += 42; if (ty > y + H + 90) break; }
      g.fillStyle = "#fff"; g.fillRect(tx, ty - 28, tw, 37); g.fillStyle = col(w.color === "assassin" ? "ink" : w.color); g.fillRect(tx, ty - 28, 8, 37);
      g.fillStyle = "#1b1b2f"; g.fillText(w.word, tx + 17, ty); tx += tw + 8;
    }
  });
  saveImage(c, "gartnames");
}

/* ---- çizim araçları ---- */
const ICON = {
  pen: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>', eraser: '<path d="M8 20h12M4 14l9-9 7 7-8 8H8z"/>',
  fill: '<path d="M5 12l7-7 7 7-7 7zM12 5L9 2M21 16v3"/>', undo: '<path d="M9 5L4 10l5 5M4 10h10a5 5 0 010 10h-3"/>', clear: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'
};
function iconBtn(name, label, fn) {
  const b = el("button", "tool"); b.type = "button"; b.title = label; b.setAttribute("aria-label", label);
  b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
  b.onclick = fn; return b;
}
const undo = () => { if (pad.enabled && !pad.busy) pad.emit({ k: "u" }); };
(function buildTools() {
  const colors = el("div", "colors"), sizes = el("div", "group"), kinds = el("div", "group"), nums = el("div", "nums");
  const names = ["siyah", "gri", "beyaz", "kırmızı", "turuncu", "sarı", "yeşil", "mavi", "açık mavi", "mor", "pembe", "kahverengi"];
  const press = () => {
    [...colors.children].forEach((b, i) => b.setAttribute("aria-pressed", pad.tool !== "eraser" && pad.color === i));
    [...sizes.children].forEach((b, i) => b.setAttribute("aria-pressed", pad.size === i));
    ["pen", "eraser", "fill"].forEach((t, i) => kinds.children[i].setAttribute("aria-pressed", pad.tool === t));
  };
  Ops.COLORS.forEach((c, i) => { const b = el("button", "swatch"); b.type = "button"; b.style.background = c; b.title = names[i]; b.setAttribute("aria-label", names[i]); b.onclick = () => { pad.color = i; if (pad.tool === "eraser") pad.tool = "pen"; press(); }; colors.append(b); });
  ["İnce", "Orta", "Kalın", "Çok kalın"].forEach((n, i) => { const b = el("button", "tool"); b.type = "button"; b.title = n; b.setAttribute("aria-label", n + " uç"); const d = el("span", "dot"); d.style.width = d.style.height = [4, 9, 15, 22][i] + "px"; b.append(d); b.onclick = () => { pad.size = i; press(); }; sizes.append(b); });
  for (const [t, n] of [["pen", "Kalem"], ["eraser", "Silgi"], ["fill", "Doldur"]]) kinds.append(iconBtn(t, n, () => { pad.tool = t; press(); }));
  kinds.append(iconBtn("undo", "Geri al", undo), iconBtn("clear", "Hepsini sil", () => pad.enabled && !pad.busy && pad.emit({ k: "c" })));
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, -1]) {
    const b = el("button", "num", numText(n)); b.type = "button"; b.dataset.n = n;
    b.title = n === -1 ? "Sınırsız tahmin" : n === 0 ? "Hiçbiri bizim değil, sınırsız tahmin" : `${n} kart`; b.setAttribute("aria-label", b.title);
    b.onclick = () => setNumber(n, plus); nums.append(b);
  }
  const send = el("button", "btn main", "İpucunu gönder"); send.id = "submitBtn"; send.type = "button";
  send.onclick = sendClue;
  const bar = el("div", "bar"), give = el("div", "give");
  colors.classList.add("draw-only"); bar.classList.add("draw-only");
  bar.append(kinds, sizes); give.append(el("span", "give-label", "Kaç kart?"), nums, send);
  // +N: önceki ipuçlarından kalan kartlar
  const more = el("div", "plus"), less = el("button", "num", "−"), up = el("button", "num", "+");
  more.id = "plusRow"; less.type = up.type = "button"; less.setAttribute("aria-label", "Kalan kart sayısını azalt"); up.setAttribute("aria-label", "Kalan kart sayısını artır");
  less.onclick = () => setNumber(number, plus - 1); up.onclick = () => setNumber(number, plus + 1);
  const val = el("output", "plus-val"); val.id = "plusVal"; const note = el("span"); note.id = "plusNote";
  more.append(note, less, val, up);
  $("tools").append(colors, bar, give, more); press();
})();
let typed = "";
let plus = 0;
function setNumber(n, p) {
  number = n; plus = (n === null || n > 0) && S.owed !== null ? Math.max(0, Math.min(9, S.left[S.turn], p)) : 0;
  if (n !== null) socket.emit("number", { n, plus });
  syncSubmit();
}
function sendClue() {
  if (sab.desk.has("kacan")) return dodge();
  if (number === null) return toast("Önce kaç kart olduğunu seç.");
  pad.up(); ask("submit", { n: number, plus, word: words() ? $("wordInput").value : undefined });
}
$("wordInput").oninput = e => {
  const count = t => (t.match(/[aeâAEÂ]/g) || []).length;
  if (sab.desk.has("tus") && count(e.target.value) > count(typed)) { e.target.value = typed; e.target.classList.remove("jam"); void e.target.offsetWidth; e.target.classList.add("jam"); }
  // "hayvan 3 +2" ya da "hayvan +2" diye de yazılabilir: sayılar düğmelere geçer
  const m = e.target.value.match(/^\s*(\S+?)(?:\s+(\d))?(?:\s*\+\s*(\d))?\s*$/);
  if (m && (m[2] || m[3])) {
    const n = m[2] ? +m[2] : number; e.target.value = m[1];
    if (m[3] && S.owed === null) toast("Önceki bir ipucunuz yokken +N verilmez.");
    setNumber(n, 0); if (m[3]) { plus = S.owed === null ? 0 : Math.min(9, S.left[S.turn], +m[3]); setNumber(n, plus); }
  }
  typed = e.target.value; syncSubmit();
};
$("wordInput").onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if ($("wordInput").value.trim()) sendClue(); } };
function syncSubmit() {
  const ink = words() ? !!$("wordInput").value.trim() : Ops.hasInk(drawings[S.clue?.id] || []);
  $("submitBtn").disabled = !ink || number === null || !isDrawer();
  $("plusRow").hidden = S.owed === null || S.owed === undefined;
  $("plusVal").textContent = `+${plus}`; $("plusVal").classList.toggle("on", plus > 0);
  $("plusNote").textContent = S.owed ? `Önceden ${S.owed} kartınız kaldı, ekle:` : "Önceden kalan kart ekle:";
  const [less, up] = $("plusRow").querySelectorAll("button"); less.disabled = !plus; up.disabled = !(number > 0) || plus >= Math.min(9, S.left[S.turn]);
  $("submitBtn").title = !ink ? (words() ? "Önce ipucunu yaz" : "Önce bir şey çiz") : number === null ? "Önce kaç kart olduğunu seç" : "";
  $("tools").querySelectorAll(".num").forEach(b => b.setAttribute("aria-pressed", +b.dataset.n === number));
  if (S.phase === "drawing" && !words()) $("paperHint").hidden = !!drawings[S.clue.id]?.length;
}
addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && pad.enabled) { e.preventDefault(); undo(); } });

/* ---- oyun sürerken telefon ekranı kapanmasın ---- */
let awake = null;
async function keepAwake() {
  const want = S && S.phase !== "lobby" && document.visibilityState === "visible";
  if (!want) { awake?.release().catch(() => {}); awake = null; return; }
  if (awake && !awake.released) return;
  try { awake = await navigator.wakeLock?.request("screen"); } catch { awake = null; }
}
document.addEventListener("visibilitychange", keepAwake);

/* ---- süre ---- */
let tickAt = null, autoSent = null;
setInterval(() => {
  const t = $("timer");
  const text = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  if (S?.paused && S.remaining !== null) { t.textContent = text(Math.ceil(S.remaining / 1000)); return; }
  if (!S || deadline === null) { t.textContent = ""; return; }
  // Yazılmış ama gönderilmemiş kelime süre bitince boşa gitmesin
  if (deadline - Date.now() < 500 && words() && isDrawer() && autoSent !== S.clue.id && $("wordInput").value.trim()) {
    autoSent = S.clue.id; ask("submit", { n: number ?? 1, plus: number ? plus : 0, word: $("wordInput").value });
  }
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  t.textContent = text(s);
  t.classList.toggle("low", s <= 15);
  if (s !== tickAt) { tickAt = s; if (s > 0 && s <= 5 && me().team === S.turn && S.phase !== "over") Fx.play("tick"); }
}, 200);

/* ---- giriş ekranındaki örnek: bir çizim, iki kart ---- */
(function demo() {
  const p = new Painter($("demo")), strokes = [];
  const line = (c, s, f, n) => { const pts = []; for (let i = 0; i <= n; i++) { const [x, y] = f(i / n); pts.push(Math.round(x), Math.round(y)); } strokes.push({ k: "s", c, s, p: pts }); };
  const wob = t => 3 * Math.sin(t * 17);
  line(4, 1, t => [400 + (92 + wob(t)) * Math.cos(t * 6.4 - 1.5), 190 + (92 + wob(t)) * Math.sin(t * 6.4 - 1.5)], 50);
  strokes.push({ k: "f", c: 5, p: [400, 190] });
  for (let i = 0; i < 9; i++) { const a = Math.PI + i * Math.PI / 8, w = i % 2 * 12; line(4, 1, t => [400 + (118 + t * (42 + w)) * Math.cos(a), 190 + (118 + t * (42 + w)) * Math.sin(a) + wob(t)], 6); }
  for (let r = 0; r < 3; r++) line(r === 1 ? 8 : 7, 2, t => [90 + r * 25 + t * 600, 335 + r * 48 + 15 * Math.sin(t * 25 + r)], 70);
  const done = () => document.querySelector(".demo").classList.add("solved");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { p.replay(strokes); return done(); }
  let i = 0, n = 0;
  (function step() {
    if ($("welcome").hidden) return;
    const o = strokes[i];
    if (!o) return done();
    if (o.k === "f") { p.op(o); i++; }
    else { const to = Math.min(o.p.length, n + 4); p.op({ ...o, p: o.p.slice(0, to) }, n); n = to; if (n >= o.p.length) { i++; n = 0; } }
    setTimeout(step, n ? 16 : 90);
  })();
})();
