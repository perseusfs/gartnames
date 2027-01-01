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

let sent = 0, unseen = []; // sunucunun gördüğünü henüz bilmediğimiz çizgiler
const painter = new Painter($("canvas"), true);
const pad = new Pad($("canvas"), m => {
  const id = S?.clue?.id, ops = drawings[id];
  if (!ops) return;
  if (pad.rival) m.r = 1;
  else if (["b", "m", "f"].includes(m.k) && (m.k === "m" ? ops.at(-1)?.c : m.c) !== 2 && inkLeft() <= 0) return inkOut();
  if (m.k === "m" && !!ops.at(-1)?.r !== !!m.r) { pad.split = pad.busy; return; } // araya rakibin çizgisi girdi
  if (!Ops.apply(ops, m)) return;
  painter.live(ops, m); renderInk();
  unseen.push({ n: ++sent, id, m }); if (unseen.length > 400) unseen.shift();
  socket.emit("draw", { id, m, n: sent });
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
  $("offline").hidden = true; sent = 0; unseen = [];
  const seat = JSON.parse(store(tab, "seat") || "null");
  if (!seat || (invite && invite !== seat.code)) return;
  const r = await enter("room:join", { code: seat.code, token: seat.token, resume: true, name: store(disk, "name"), save: store(tab, "save") });
  if (!r.ok && !r.error.startsWith("Sunucu")) { const had = S; goHome(); if (had) toast("Oda kapanmış. Yeni bir oda kurabilirsin."); }
});
socket.on("disconnect", why => { pad.stop(); pad.enabled = false; if (S && why !== "io server disconnect") $("offline").hidden = false; });
socket.on("bye", text => { goHome(); toast(text); setTimeout(() => socket.connect(), 300); });
socket.on("drawings", (d, seen) => {
  const now = S?.clue?.id;
  if (d[now]) { // yoldaki çizgiler kaybolmasın: gelen kopyanın üstüne yeniden eklenir
    unseen = seen === undefined ? [] : unseen.filter(x => x.n > seen && x.id === now);
    for (const { m } of unseen) if (m.k !== "m" || !!d[now].at(-1)?.r === !!m.r) Ops.apply(d[now], m);
  }
  Object.assign(drawings, d); for (const id in d) thumbs.delete(+id); shown = null; if (S) { paintPaper(); syncObject(); renderInk(); } });
socket.on("draw", ({ id, m }) => {
  const ops = drawings[id];
  if (ops && Ops.apply(ops, m) && shown === id) painter.live(ops, m);
});
let latest = null, hold = null;
socket.on("state", (s, save) => {
  code = s.code; latest = s;
  if (save) store(tab, "save", save);
  for (const id of [s.clue?.id, ...Object.values(s.tabu?.paper || {})]) if (id && !drawings[id]) drawings[id] = [];
  if (hold) return; // kart dönüyor, bitince en son durum gösterilecek
  const i = S && !s.race && S.cards.length && s.cards.length && S.cards[0].word === s.cards[0].word ? s.cards.findIndex((c, k) => c.revealed && !S.cards[k].revealed) : -1;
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
  render(); announce(was); news(was); keepAwake();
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
  if (S.tombala) return announceTombala(was);
  if (S.letters) return announceLetters(was);
  if (S.race) return announceRace(was);
  const m = me(), my = m.team === S.turn;
  if (S.phase === "over") { if (was.phase !== "over" && was.phase !== "lobby") { banner(S.winner, `${TEAM[S.winner]} takım kazandı`); Fx.play("win", 150); } return; }
  if (S.tabu) return announceTabu(was);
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
  document.body.dataset.table = "none"; document.title = "Uydur";
  $("lobby").hidden = $("game").hidden = $("letters").hidden = $("tombala").hidden = $("perkCard").hidden = $("intro").hidden = true; $("intro").dataset.sig = ""; $("welcome").hidden = false;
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
  $("hideBtn").textContent = on ? "Kodu göster" : "Kodu gizle";
  showUrl(); showReturn(); showCode(); if (S) { if (S.phase === "lobby") renderLobby(); else renderMenu(); }
}
$("hideCode").onchange = e => setHide(e.target.checked);
$("name").value = store(disk, "name") || "";
/* Kod tek alana yazılır, dört kutuda görünür: yapıştırmak ve silmek bildiğin gibi çalışır */
function showCode() {
  const v = $("code").value.toUpperCase(), on = document.activeElement === $("code");
  document.querySelectorAll(".code-field span").forEach((b, i) => { b.textContent = v[i] ? (hideOn() ? "•" : v[i]) : ""; b.classList.toggle("at", on && i === Math.min(v.length, 3)); });
}
$("code").oninput = () => { const v = $("code").value.replace(/[^a-z]/gi, ""); if (v !== $("code").value) $("code").value = v; showCode(); };
$("code").onfocus = $("code").onblur = showCode;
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
/* Telefonda davet, telefonun kendi paylaşma ekranıyla gider */
const canShare = !!navigator.share && matchMedia("(pointer: coarse)").matches;
if (canShare) $("inviteText").textContent = "Davet et";
/* Geri dönüşü olmayan işlerden önce sor */
let sureGo = null;
function sure(title, text, yes, go) {
  const d = $("sure"); d.querySelector("h2").textContent = title; d.querySelector("p").textContent = text; d.querySelector(".danger").textContent = yes;
  sureGo = go; d.returnValue = ""; if (!d.open) d.showModal(); d.querySelector("[value=no]").focus();
}
$("sure").onclose = () => { const go = sureGo; sureGo = null; if ($("sure").returnValue === "yes" && S) go?.(); };
const inPlay = () => S && !["lobby", "over"].includes(S.phase);
async function leaveRoom() { await ask("room:leave"); store(disk, "seat:" + code, null); goHome(); }
const acts = {
  home() { if (history.state?.room) history.back(); },
  async invite() {
    const url = `${location.origin}/?oda=${code}`;
    if (canShare) { try { await navigator.share({ title: "Uydur", text: "Uydur oynuyoruz, gel:", url }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); toast("Davet bağlantısı kopyalandı."); }
    catch { if (hideOn()) toast("Tarayıcı kopyalamaya izin vermedi. Kodu göster, elle kopyala."); else prompt("Bağlantıyı kopyala:", url); }
  },
  leave() { if (inPlay() && (me().team || (alone() && !me().watch))) sure("Odadan çıkalım mı?", "Oyun sürüyor. Çıkarsan yerin saklanmaz.", "Odadan çık", leaveRoom); else leaveRoom(); },
  start: () => ask("start"), lobby: () => { if (inPlay()) sure("Oyunu bitirelim mi?", "Herkes lobiye döner, bu oyunun skoru sayılmaz.", "Oyunu bitir", () => ask("lobby")); else ask("lobby"); }, skip: () => ask("skip"), pass: () => ask("pass"),
  help: () => { helpTab(S ? modeNow() : "sab"); $("help").showModal(); $("help").scrollTop = 0; },
  guard: () => { $("game").classList.toggle("guard"); if ($("game").classList.contains("guard")) $("sabPanel").scrollIntoView({ block: "nearest" }); },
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
  reveal: d => { if (!jumped()) ask("reveal", { card: +d.card, clue: S.clue.id }); },
  vest: () => ask("vest", { clue: S.clue.id }), perk: () => usePerk(), unaim: () => setAim(null),
  bomb: () => setAim({ text: "Bombayı koyacağın tarafsız kartı seç.", ok: i => S.cards[i].color === "neutral", go: ([card]) => ask("bomb", { card, clue: S.clue.id }) }),
  swap: () => setAim({ text: ["Vermek istediğin kendi kartını seç.", "Yerine alacağın tarafsız kartı seç."], n: 2, ok: (i, got) => S.cards[i].color === (got.length ? "neutral" : S.turn), go: ([mine, neutral]) => ask("swap", { mine, neutral, clue: S.clue.id }) })
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]");
  if (b) { acts[b.dataset.act](b.dataset); if (b.closest(".menu")) $("menu").open = false; }
  else if (!e.target.closest(".menu")) $("menu").open = false;
});
function btn(text, act, data, cls = "") {
  const b = el("button", "btn " + cls, text); b.type = "button"; b.dataset.act = act; Object.assign(b.dataset, data); return b;
}

/* ---- yardım sekmeleri ---- */
const modeNow = () => { const s = S.settings; return s.race ? "race" : s.tabu ? "tabu" : s.letters ? ({ bomba: "bomb", tombala: "tombala" }[s.letterKind] || "letters") : s.chaos ? "chaos" : s.sabotage ? "sab" : "plain"; };
function helpTab(m) {
  for (const b of $("helpTabs").children) b.setAttribute("aria-pressed", b.dataset.m === m);
  for (const x of $("help").querySelectorAll("section[data-m]")) x.hidden = !x.dataset.m.split(" ").includes(m);
}
$("helpTabs").onclick = e => { const b = e.target.closest("button"); if (b) helpTab(b.dataset.m); };

/* ---- çizim ekranı: genel ---- */
const me = () => S.players.find(p => p.id === S.me) || {};
const words = () => S.settings.clue === "word";
const isHeld = p => p.connected || (p.hold || 0) > Date.now() - S.at; // koltuğu dolu sayılır
const isHost = () => S.hostId === S.me;
const alone = () => S.settings.race || S.settings.letters; // takımsız modlar
function render() {
  const lobby = S.phase === "lobby";
  $("welcome").hidden = true; $("lobby").hidden = !lobby; $("game").hidden = lobby;
  document.body.dataset.table = lobby ? "none" : S.phase === "over" ? S.winner : S.turn;
  if (aim && (lobby || aim.key !== aimKey())) aim = null;
  const harf = !!S.letters && !lobby; $("letters").hidden = !harf; if (harf) $("game").hidden = true;
  const tom = !!S.tombala && !lobby; $("tombala").hidden = !tom; if (tom) $("game").hidden = true;
  const slot = harf ? $("ltSlot") : tom ? $("tmSlot") : null; if (slot && !slot.children.length) slot.append(document.querySelector(".clock"), $("menu")); // süre ve menü açık ekrana taşınır
  if (!slot && document.querySelector(".lt-slot > *")) { $("teamBlue").before(document.querySelector(".clock")); $("teamBlue").after($("menu")); }
  if (lobby) { document.title = "Uydur lobi"; shown = null; renderLobby(); } else if (harf) { renderMenu(); renderLetters(); } else if (tom) { renderMenu(); renderTombala(); } else renderGame();
  renderSlips(); sleepStat();
  renderIntro();
  // Ekran değişince ya da çizim sırası gelince sayfanın başına dön (telefonda kaydırılmış olabilir)
  if (lobby !== prev.lobby || (isDrawer() && S.clue?.id !== prev.clue)) scrollTo(0, 0);
  prev = { lobby, clue: S.clue?.id };
}

/* ---- lobi ---- */
const timeLabel = n => (n ? (n % 60 ? `${n} saniye` : `${n / 60} dakika`) : "Sınırsız");
for (const n of [60, 90, 120, 180, 0]) $("guessTime").append(new Option(timeLabel(n), n));
$("guessTime").onchange = e => ask("settings", { guessTime: +e.target.value });
document.querySelectorAll("[data-set]").forEach(g => { g.onchange = e => ask("settings", { [g.dataset.set]: g.dataset.set === "ink" ? e.target.value : ["elim", "tabuSab", "letterSab"].includes(g.dataset.set) ? e.target.value === "1" : +e.target.value }); });
$("clueSeg").onchange = e => ask("settings", { clue: e.target.value });
$("letterSeg").onchange = e => ask("settings", { letterKind: e.target.value });
$("bombSeg").onchange = e => ask("settings", { bombKind: e.target.value });
$("tiers").onchange = e => ask("settings", e.target.value === "bomb" ? { letters: true, letterKind: "bomba" } : e.target.value === "tombala" ? { letters: true, letterKind: "tombala" } : e.target.value === "letters" ? { letters: true, ...(["bomba", "tombala"].includes(S.settings.letterKind) ? { letterKind: "karisik" } : {}) } : ["race", "tabu", "letters"].includes(e.target.value) ? { [e.target.value]: true } : { race: false, tabu: false, letters: false, sabotage: e.target.value !== "plain", chaos: e.target.value === "chaos" });
const pickRadio = (name, value) => document.querySelectorAll(`#settings input[name=${name}]`).forEach(x => { x.checked = x.value === String(value); });
const roleLine = d => { const li = el("li"); li.append(icon(d.icon, 26)); const t = el("span"); t.append(el("b", "", d.name), el("span", "", d.text)); li.append(t); return li; };
$("roleList").append(...Object.values(Roles).map(roleLine));
$("helpRoles").append(...Object.values(Roles).map(roleLine));
for (const [title, where] of [["Çizen şefe", "draw"], ["Yazan şefe", "word"], ["Ajanlara", "agent"]]) {
  const d = el("details"), ul = el("ul"); d.append(el("summary", "", `${title} atılanlar`), ul); $("helpSab").append(d);
  for (const x of Object.values(Sabotage[where]).sort((a, b) => a.cost - b.cost)) ul.append(roleLine({ icon: x.icon, name: x.name, text: `${x.cost} puan${x.endless ? ", kalıcı" : ""}` }));
}
for (const n of [0, 10, 15, 30]) $("bonus").append(new Option(n ? `+${n} saniye` : "Yok", n));
$("bonus").onchange = e => ask("settings", { bonus: +e.target.value });
$("rotate").onchange = e => ask("settings", { rotate: e.target.value === "1" });
$("level").onchange = e => ask("settings", { level: e.target.value });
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
  if (isHost() && !(alone() && p.id === S.me)) li.append(manage(p));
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
  if (alone()) { d.querySelector("div").replaceChildren(btn("Odadan çıkar", "kick", { id }, "out")); if (!d.open) d.showModal(); return; }
  const give = (team, role, text) => {
    const b = btn(text, "assign", { id, role, ...(team ? { team } : {}) }, team || "none");
    b.disabled = (p.team || "") === (team || "") && (!team || p.role === role); return b;
  };
  const out = [...ROLES.filter(r => !S.settings.tabu || r[1] === "agent").map(([t, r, text]) => give(t, r, S.settings.tabu ? `${TEAM[t]} takım` : text)), give(null, "agent", "Takımsız bırak")];
  if (id !== S.me) out.push(btn("Odadan çıkar", "kick", { id }, "out"));
  d.querySelector("div").replaceChildren(...out);
  if (!d.open) d.showModal();
}
function renderLobby() {
  renderSleeper();
  $("lobbyCode").textContent = hideOn() ? "••••" : S.code;
  const m = me(), box = $("lobbyTeams"); box.replaceChildren();
  const race = S.settings.race; const harf = S.settings.letters; $("lobby").dataset.mode = race ? "race" : S.settings.tabu ? "tabu" : harf ? modeNow() : "team"; const bomb = modeNow() === "bomb", tomb = modeNow() === "tombala"; $("tombalaNote").hidden = !tomb; $("lobby").dataset.kind = S.settings.letterKind; $("lobby").dataset.bomb = S.settings.bombKind; $("letterNote").hidden = !harf || bomb || tomb; $("bombNote").hidden = !bomb; $("clueSeg").hidden = harf; $("letterSeg").hidden = !harf || bomb || tomb; $("bombSeg").hidden = !bomb; $("tabuNote").hidden = !S.settings.tabu; $("lobby").classList.toggle("race", alone()); $("lobby").classList.toggle("wordy", words()); $("raceNote").hidden = !race; $("elimNote").hidden = !S.settings.elim;
  renderSettings();
  if (alone()) return renderRaceLobby(box);
  if (S.settings.tabu) return renderTabuLobby(box);
  for (const t of ["red", "blue"]) {
    const sec = el("section", "lobby-team " + t);
    const top = el("header"); top.append(el("h2", "", TEAM[t] + " takım"), el("span", "", `${S.players.filter(p => p.team === t).length} kişi`)); sec.append(top);
    for (const [role, title, hint] of [["spy", "Şef", "renkleri görür, ipucu verir"], ["agent", "Ajanlar", "kartları açar"]]) {
      const people = S.players.filter(p => p.team === t && p.role === role), d = el("div", "role");
      const h = el("h3", "", title); h.append(el("small", "", hint)); d.append(h);
      const ul = el("ul"); people.forEach(p => ul.append(person(p, t))); d.append(ul);
      const mine = m.team === t && m.role === role, full = role === "spy" && people.some(isHeld);
      if (!mine && !full) d.append(btn(role === "spy" ? "Şef ol" : "Ajan ol", "seat", { team: t, role }, people.some(p => p.connected) ? "" : "need"));
      sec.append(d);
    }
    box.append(sec);
  }
  const idle = S.players.filter(p => !p.team);
  $("lobbyIdle").replaceChildren(...(idle.length ? ["Takım seçmeyenler:", ...idle.map(p => { const b = el("b", p.connected ? "" : "away", p.name); if (isHost()) b.append(manage(p)); return b; })] : []));
  const ready = ["red", "blue"].every(t => ["spy", "agent"].every(r => S.players.some(p => p.team === t && p.role === r && p.connected)));
  $("lobbyHint").textContent = !m.team ? "Takımını ve rolünü seç." : !ready ? lacking() : isHost() ? "Herkes hazır, başlatabilirsin." : "Oda sahibinin başlatması bekleniyor.";
  $("settings").disabled = !isHost();
  $("startBtn").hidden = !isHost(); $("startBtn").disabled = !ready || S.poolSize < S.size;
  const sc = S.score; $("startBtn").textContent = "Oyunu başlat";
  $("lobbyScore").hidden = !(sc.red + sc.blue); $("lobbyScore").firstChild.textContent = scoreText();
  $("lobbyScore").lastElementChild.hidden = !isHost();
  $("shuffleBtn").hidden = !isHost(); $("shuffleBtn").disabled = S.players.filter(p => p.connected).length < 4;
}
/* "Mavi takıma şef, kırmızı takıma ajan lazım." */
function lacking() {
  const out = [];
  for (const t of ["red", "blue"]) {
    const on = r => S.players.some(p => p.team === t && p.role === r && p.connected), cut = r => S.players.find(p => p.team === t && p.role === r && !p.connected);
    const none = ["spy", "agent"].filter(r => !on(r)), gone = none.map(cut).find(Boolean);
    if (gone) return `${gone.name} bağlantısı koptu, bekleniyor.`;
    if (none.length) out.push(`${TEAM[t].toLocaleLowerCase("tr")} takıma ${none.map(r => (r === "spy" ? "şef" : "ajan")).join(" ve ")}`);
  }
  const s = out.join(", ") + " lazım."; return s[0].toLocaleUpperCase("tr") + s.slice(1);
}
/* Telefonda oda sahibi olmayanlar ayarların kısa özetini görür */
function renderBrief() {
  const box = $("brief"), s = S.settings, m = $("lobby").dataset.mode, k = "k-" + s.letterKind; box.hidden = isHost(); $("lobby").classList.toggle("guest", !isHost()); if (isHost()) return;
  const mode = document.querySelector("input[name=tier]:checked")?.nextSibling.querySelector("b").textContent || "", kind = document.querySelector(`input[name=${m === "bomb" ? "bombKind" : s.letters ? "letterKind" : "clue"}]:checked`)?.nextSibling.textContent.trim() || "";
  box.replaceChildren(el("h2", "", m === "tombala" ? mode : m === "bomb" || m === "letters" ? `${mode}: ${kind}` : `${mode}, ${kind.toLocaleLowerCase("tr")}`));
  for (const row of document.querySelectorAll("#settings .rows > .set")) {
    const c = row.classList; if (row.hidden || (c.contains("only") && !c.contains("m-" + m)) || ([...c].some(x => x.startsWith("k-")) && !c.contains(k))) continue;
    const i = row.querySelector("input:checked"); if (!i) continue;
    const t = i.nextSibling.textContent.trim(), v = t === "∞" ? "Sınırsız" : /Time$/.test(i.name) ? `${t} saniye` : i.name === "series" ? (t === "1" ? "Tek oyun" : `${t} oyunluk`) : t;
    const p = el("p"); p.append(el("span", "", row.firstElementChild.firstChild.textContent.trim()), el("b", "", v)); box.append(p);
  }
  const host = S.players.find(p => p.id === S.hostId)?.name; if (host) box.append(el("small", "", `Ayarları oda sahibi ${host} değiştirir.`));
}
function renderSettings() {
  $("settings").disabled = !isHost();
  $("rotate").value = S.settings.rotate ? "1" : "0";
  $("bonus").value = S.settings.bonus; $("level").value = S.settings.level;
  const set = S.settings;
  pickRadio("clue", set.clue); pickRadio("tier", modeNow());
  for (const k of ["drawTime", "ink", "series", "goal", "raceTime", "tabuGoal", "tabuTime", "letterKind", "bombKind", "letterGoal", "lives", "rounds", "tomRounds"]) pickRadio(k, set[k]); pickRadio("elim", set.elim ? 1 : 0); pickRadio("tabuSab", set.tabuSab ? 1 : 0); pickRadio("letterSab", set.letterSab ? 1 : 0);
  $("inkRow").hidden = set.clue === "word" || set.letters; $("chaosNote").hidden = !set.chaos || set.race || set.tabu || set.letters;
  $("guessTime").value = S.settings.guessTime;
  catInputs().forEach(i => { i.checked = S.settings.categories.includes(i.value); });
  if (document.activeElement !== $("custom")) $("custom").value = S.settings.custom.join(", ");
  const deck = (set.tabu && set.clue === "word") || (set.letters && set.letterKind !== "karisik"); document.querySelectorAll(".needs-words").forEach(x => { x.hidden = deck; }); $("more").hidden = deck;
  $("poolSize").textContent = set.letters ? (modeNow() === "tombala" ? "" : deck ? (modeNow() === "bomb" && set.bombKind === "kategori" ? "16 konu, 3 binden fazla cevap" : "53 bin kelimelik sözlükle oynanır") : S.solo < 30 ? `${S.solo} uygun kelime var, en az 30 gerekiyor` : `${S.solo} tek kelimelik kelime seçili`) : deck ? `${S.deck} yasak kelimeli kart hazır` : S.poolSize < S.size ? `${S.poolSize} kelime seçili, en az ${S.size} gerekiyor` : `${S.poolSize} kelime seçili`;
  renderBrief();
}

/* ---- oyun ---- */
const cards = Array.from({ length: 36 }, (_, i) => {
  const cell = el("div", "cell"), b = el("button", "card"); b.type = "button";
  b.append(el("span", "word"), el("span", "who"), el("span", "cover")); b.lastChild.append(el("span"));
  b.onclick = () => (aim ? aimCard(i) : jumped() || (S.race && isSpyTurn() ? ask("target", { card: i }) : ask("mark", { card: i })));
  cell.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") runAway(i, .6); }); cell.addEventListener("pointerdown", () => runAway(i, .55), true);
  const open = el("button", "confirm", "✓"); open.type = "button"; open.dataset.act = "reveal"; open.dataset.card = i; open.title = "Kesinleştir, kartı aç";
  cell.append(b, open); $("board").append(cell);
  return b;
});
const isSpyTurn = () => ["drawing", "telling"].includes(S.phase) && !S.held && !S.paused && !S.objection && me().team === S.turn && me().role === "spy";
const isDrawer = () => isSpyTurn() && !isFrozen();
/* Kart yazısı sığdığı kadar büyük olsun: kelimenin gerçek eni ölçülür (em), boyu CSS hesaplar */
const ruler = document.createElement("canvas").getContext("2d"), widths = new Map();
const wide = t => {
  if (!widths.has(t)) { ruler.font = `600 100px ${getComputedStyle(document.documentElement).getPropertyValue("--tight")}`; widths.set(t, ruler.measureText(t.toLocaleUpperCase("tr")).width / 100 + .03); }
  return widths.get(t);
};
/* Tahtadaki bütün yazılar aynı boyda: her kart için en iyi satır bölünüşü bulunur, boyu en dar kart belirler.
   Uzun kelime herkesi küçültmesin diye kendisi yatayda en çok SQUEEZE kadar daralır. */
const SQUEEZE = .76, LINE = .98, splits = new Map();
function linesOf(word) {
  const key = word; if (splits.has(key)) return splits.get(key);
  const p = word.split(" "), out = [];
  for (let m = 0; m < 1 << (p.length - 1); m++) {
    const lines = [p[0]]; p.slice(1).forEach((x, i) => { if (m >> i & 1) lines.push(x); else lines[lines.length - 1] += " " + x; });
    out.push({ m, n: lines.length, w: Math.max(...lines.map(wide)) });
  }
  splits.set(key, out); return out;
}
function fitBoard() {
  if (!S?.cards || S.phase === "lobby") return;
  const cell = cards[0].parentElement, W0 = cell.clientWidth, H0 = cell.clientHeight; if (!W0) return;
  const css = getComputedStyle($("board")), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), px = v => parseFloat(css.getPropertyValue(v)) * rem;
  const W = W0 - 8 - (S.cards.some(c => c.color && !c.revealed) ? W0 * .1 : 0), H = H0 - 3 - px($("board").querySelector(".confirm:not([hidden])") ? "--tick-h" : "--who");
  const size = (o, q) => Math.min(H / (o.n * LINE), W / (o.w * q));
  const pick = S.cards.map(c => linesOf(c.word).reduce((a, o) => size(o, SQUEEZE) > size(a, SQUEEZE) + .01 ? o : a));
  // En çok üç dört kart daralsın: gerisi olduğu gibi sığmalı
  const free = S.cards.map(c => Math.max(...linesOf(c.word).map(o => size(o, 1)))).sort((a, b) => a - b);
  const fs = Math.min(W * .32, free[Math.floor(free.length / 8)], ...pick.map(o => size(o, SQUEEZE)));
  $("board").style.setProperty("--fs", fs.toFixed(2) + "px");
  S.cards.forEach((c, i) => {
    // Aynı boya sığan bölünüşlerden en az daraltanı, eşitse en az satırlısı
    const ok = linesOf(c.word).filter(o => o.n * LINE * fs <= H + .5), o = (ok.length ? ok : [pick[i]]).reduce((a, x) => { const d = Math.max(1, x.w * fs / W) - Math.max(1, a.w * fs / W); return d < -.01 || (Math.abs(d) <= .01 && x.n < a.n) ? x : a; });
    const b = cards[i]; b.dataset.br = o.m; b.style.setProperty("--sx", Math.min(1, W / (o.w * fs)).toFixed(3));
    writeWord(b.firstChild, c.word, o.m); b.lastChild.firstChild.textContent = broken(c.word, o.m);
  });
}
const broken = (word, m) => word.split(" ").reduce((a, x, i) => a + (m >> (i - 1) & 1 ? "\n" : " ") + x);
document.fonts?.addEventListener("loadingdone", () => { widths.clear(); splits.clear(); fitBoard(); });
new ResizeObserver(() => fitBoard()).observe($("board"));
/* Bilgisayarda kâğıt, yanındaki panellerden kalan yerin tamamını alır. Yer dardaysa önce geçmiş gizlenir, sonra paneller sıkışır. */
const roomy = matchMedia("(min-width:901px) and (min-height:501px)");
function fitPaper() {
  const g = $("game"), p = $("paper"), side = p.parentElement; g.classList.remove("snug", "nohist"); p.style.maxWidth = "";
  if (!S || g.hidden || !roomy.matches || words() || !p.offsetParent) return;
  const H = side.clientHeight - 8, gap = parseFloat(getComputedStyle(side).rowGap) || 0;
  const free = () => [...side.children].reduce((h, c) => (c === p || !c.offsetParent ? h : h - gap - (c.id === "round" ? Math.min(c.scrollHeight, H * .5) : c.offsetHeight)), H);
  let h = free();
  for (const c of ["nohist", "snug"]) if (h < H * .5) { g.classList.add(c); h = free(); }
  p.style.maxWidth = Math.round(Math.max(h, H * .36) * 1.6) + "px";
}
{ const o = new ResizeObserver(() => fitPaper()); o.observe($("paper").parentElement); for (const id of ["tools", "sabPanel", "perk", "history", "round", "secret"]) o.observe($(id)); }
function renderGame() {
  const m = me(), over = S.phase === "over";
  const free = !S.held && !S.paused && !S.objection;
  const drawing = S.phase === "drawing" && !S.held && m.team === S.turn && m.role === "spy";
  const guessing = S.phase === "guessing" && free && m.team === S.turn && m.role === "agent" && !S.race?.locked.includes(m.id);
  $("game").classList.toggle("race", !!S.race); $("game").classList.toggle("tabu", !!S.tabu); $("game").classList.toggle("over", over); $("game").classList.toggle("drawing", drawing); $("game").classList.toggle("words", words()); $("game").classList.toggle("k36", S.cards.length === 36);

  $("teamRed").hidden = $("teamBlue").hidden = !!S.race; if (!S.race) { renderTeam($("teamRed"), "red"); renderTeam($("teamBlue"), "blue"); } renderMenu();

  const spyName = S.players.find(p => p.team === S.turn && p.role === "spy")?.name;
  $("status").textContent = over ? `${TEAM[S.winner]} takım kazandı`
    : S.paused ? "Oyun durduruldu"
    : S.objection ? "İtiraz var, oyun durdu"
    : drawing ? (words() ? "İpucu sırası sende" : "Çizim sırası sende")
    : guessing ? "Tahmin sırası sizde"
    : S.phase === "drawing" ? (spyName ? `${spyName} ${words() ? "ipucu düşünüyor" : "çiziyor"}` : `${TEAM[S.turn]} takımın şefi yok`)
    : `${TEAM[S.turn]} takım tahmin ediyor`;
  $("last").textContent = over ? (S.reason === "assassin" ? `${TEAM[other(S.winner)]} takım siyah kartı açtı. ` : "") + (S.last || "")
    : S.last || (drawing ? (words() ? (m.perk === "sair" && m.perkState !== "used" ? "Şairsin, bir kez iki kelime yazabilirsin." : "Tahtadaki kelimeler yasak.") : "Harf ve rakam çizmek yasak.") : "");
  const tight = S.phase === "guessing" && !S.race && !S.tabu && !S.objection && !aim?.paper; $("game").classList.toggle("tight", tight);
  $("hint").textContent = !tight ? "" : S.chaos?.risky && guessing ? "Riskli tahmin: doğruysa +2, yanlışsa rakibe 2." : [guessing && !S.last && !S.marks.length ? "Kartı işaretle, ✓ ile aç." : "", S.guessesLeft === -1 ? "Tahmin hakkı sınırsız." : `${S.guessesLeft} tahmin hakkı kaldı.`].filter(Boolean).join(" ");
  if (S.race) raceStatus(drawing, guessing);
  if (S.tabu && !over) tabuStatus();
  document.title = drawing || guessing ? "● Sıra sende" : "Uydur";

  cards.forEach((b, i) => { b.parentElement.hidden = i >= S.cards.length; });
  S.cards.forEach((c, i) => {
    const b = cards[i], marks = S.marks.filter(x => x.card === i), mine = marks.some(x => x.id === S.me);
    const spin = ["turning", "killer"].filter(x => b.classList.contains(x)).join(" ");
    b.className = ["card", spin, c.color || "", c.revealed ? "open" : "", !c.revealed && c.color ? "key" : "", mine ? "mine" : ""].join(" ");
    const aimed = aim && !aim.paper && free;
    if (S.peek?.card === i) b.classList.add("peek", "p-" + S.peek.color);
    if (S.chaos?.mine === i) b.classList.add("bombed");
    if (aim?.got.includes(i)) b.classList.add("mine");
    b.disabled = c.revealed || (S.race && drawing && !aim ? c.color !== "red" || isFrozen() : aimed ? !aim.ok(i, aim.got) || aim.got.includes(i) : !guessing);
    b.setAttribute("aria-pressed", mine);
    const go = b.nextSibling; go.hidden = !guessing || c.revealed || !!aim || !!S.race; go.setAttribute("aria-label", `${c.word} kartını aç`);
    b.children[1].textContent = marks.map(x => x.name).join(", ");
    const cn = c.color && { red: "kırmızı", blue: "mavi", neutral: "tarafsız", assassin: "siyah" }[c.color];
    b.setAttribute("aria-label", c.word + (cn ? `, ${cn}` : "") + (c.revealed ? ", açık" : ""));
    if (S.race) raceCard(b, i);
  });
  fitBoard();

  const a = $("actions"); a.replaceChildren(); $("game").classList.toggle("aiming", !!aim); $("game").classList.toggle("aim-paper", !!aim?.paper);
  if (aim) {
    a.append(el("p", "aim-text", Array.isArray(aim.text) ? aim.text[aim.got.length] : aim.text), btn("Vazgeç", "unaim"));
  } else if (S.tabu && !over) {
    tabuActions(a);
  } else if (S.race) {
    raceActions(a, drawing, guessing);
  } else if (over) {
    a.append(el("p", "", (S.champion ? "Seri bitti. " : "") + scoreText() + "." + (S.next?.length ? ` Sıradaki şefler: ${S.next.join(" ve ")}.` : "")));
    if (S.clues.length) a.append(btn(words() ? "İpuçlarını indir" : "Çizimleri indir", "album"));
    if (isHost()) a.append(btn(S.champion ? "Yeni seri" : S.settings.series > 1 ? "Sıradaki oyun" : "Tekrar oyna", "start", {}, "main"), btn("Lobiye dön", "lobby"));
  } else if (S.held || S.paused || S.objection) {
    a.append(el("p", "", S.paused ? "Oda sahibi devam ettirince kaldığı yerden sürer." : S.objection ? "İtiraz yanıtlanınca devam edilecek." : ""));
  } else if (guessing) {
    a.append(el("p", "", S.chaos?.risky ? "Riskli tahmin: doğruysa size 2 puan, yanlışsa rakibe 2 puan." : `Kartlara dokunup işaretle, köşedeki ✓ ile aç. ${S.guessesLeft === -1 ? "Tahmin hakkınız sınırsız." : `${S.guessesLeft} tahmin hakkınız var.`}`));
    a.append(...miniPowers()); if (S.canPass) a.append(btn("Tahmini bitir", "pass", {}, "main"));
  } else if (S.phase === "guessing") {
    a.append(el("p", "", S.guessesLeft === -1 ? "Sınırsız tahmin hakları var." : `Kalan tahmin hakkı: ${S.guessesLeft}.`)); a.append(...miniPowers());
  } else {
    a.append(el("p", "", drawing ? "Renkli kartları yalnızca şefler görür." : m.role === "spy" && m.team ? "Sıradaki ipucunu şimdiden düşün." : "İpucu gönderilince tahmin başlar."));
    if (!drawing) a.append(...miniPowers());
  }

  if (S.canObject) { const b = btn(words() ? "İtiraz et: kurala aykırı" : "İtiraz et: harf ya da rakam var", "object"); b.id = "objectBtn"; a.append(b); syncObject(); }
  renderObjection();
  $("pauseBtn").hidden = !isHost() || over || ["reveal", "ready"].includes(S.phase) || !!S.objection; $("pauseBtn").replaceChildren(icon(S.paused ? "play" : "pause", 20));
  $("pauseBtn").setAttribute("aria-label", S.paused ? "Oyunu sürdür" : "Oyunu durdur"); $("pauseBtn").title = $("pauseBtn").getAttribute("aria-label");
  $("pauseCover").hidden = !S.paused || !!S.intro; $("pauseGo").hidden = !isHost();

  if (drawing && prev.clue !== S.clue.id) { number = S.clue.draft; plus = S.clue.draftPlus; $("wordInput").value = typed = ""; }
  syncPen();
  $("tools").hidden = !drawing; if (drawing) syncSubmit();
  paintPaper(); renderHistory(); renderSabotage(); renderPerk(); renderPowers(); renderInk(); renderResults(); renderRace(drawing); renderTabu(); maybeCup();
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
  box.classList.toggle("active", t === (S.phase === "over" ? S.winner : S.turn) || (!!S.tabu && !words() && S.phase !== "over"));
  const n = el("strong", "", S.tabu ? String(S.tabu.pts[t]).replace("-", "−") : S.left[t]); n.setAttribute("aria-label", S.tabu ? `${TEAM[t]} takım ${S.tabu.pts[t]} puan` : `${TEAM[t]} takımın ${S.left[t]} kartı kaldı`);
  const ppl = el("div", "people"), spy = S.players.find(p => p.team === t && p.role === "spy"), title = el("div", "tname", TEAM[t]); title.append(el("span", "tk", "takım")); if (m.team === t) title.append(el("small", "you-tag", "sen"));
  if (S.chaos?.vests[t] === "on") { const v = icon("vest", 18); v.title = "Can yeleği var"; title.append(v); }
  if (S.chaos?.skips[t]) title.append(el("small", "skip", "sıra kaybetti"));
  ppl.append(title);
  const who = p => { const x = el("span", "who-name" + (p.connected ? "" : " away"), p.name); if (p.perk) { const k = icon(Roles[p.perk].icon, 16); k.title = Roles[p.perk].name; if (p.perkState === "used") k.classList.add("spent"); x.append(k); } return x; };
  const list = S.players.filter(p => p.team === t && p.role === "agent"), line = el("div", "crew");
  if (!S.tabu || spy) line.append(el("span", "spy" + (spy && !spy.connected ? " away" : ""), "Şef "), spy ? who(spy) : "yok");
  if (list.length) { if (!S.tabu || spy) line.append(el("span", "", ", ajan ")); list.forEach((p, i) => line.append(who(p), i < list.length - 1 ? ", " : "")); }
  ppl.append(line);
  if (S.locked && (!S.locked.team || S.locked.team === t)) {
    if (S.tabu) { if (!m.team) ppl.append(btn("Katıl", "seat", { team: t, role: "agent" }, "tiny")); }
    else if ((!spy || !isHeld(spy)) && !(m.team === t && m.role === "spy")) ppl.append(btn("Şef ol", "seat", { team: t, role: "spy" }, "tiny"));
    if (!m.team && !S.locked.sawKey) ppl.append(btn("Ajan ol", "seat", { team: t, role: "agent" }, "tiny"));
  }
  const side = el("div", "side");
  if (S.sab) {
    const z = S.sab.purse[t], c = el("div", "purse"); c.append(el("b", "", `Kasa ${z}`), coins(z)); c.title = `Sabotaj kasası: ${z} puan`;
    if (purses[t] !== undefined && z > purses[t]) c.classList.add("gain");
    purses[t] = z; side.append(c);
  } else delete purses[t];
  const pip = pips(t); if (pip) side.append(pip);
  box.append(n, ppl, side);
}
function coins(n) { const c = el("span", "coins"); c.setAttribute("aria-hidden", "true"); for (let i = 0; i < Math.min(12, Sabotage.CAP); i++) c.append(el("i", i < n ? "on" : "")); return c; }
function renderMenu() {
  const b = $("menuBody"), group = (title, ...list) => { const g = el("div", "menu-group"); g.append(...list.filter(Boolean)); b.append(el("h3", "", title), g); }, on = S.phase !== "over";
  b.replaceChildren();
  group(hideOn() ? "Oda" : `Oda ${S.code}`, btn("Davet et", "invite"), btn(hideOn() ? "Kodu göster" : "Kodu gizle", "hide"), btn("Nasıl oynanır?", "help"), me().team && on && !alone() ? btn("İzleyici ol", "watch") : null);
  if (isHost() && on) group("Oyun", btn("Sırayı geç", "skip"), btn("Oyunu bitir", "lobby", {}, "risky"));
  b.append(el("h3", "", "Oyuncular"), el("p", "", scoreText()));
  const ul = el("ul"); S.players.filter(p => p.team).sort((a, b) => a.team.localeCompare(b.team) * -1 || (a.role === "spy" ? -1 : 1)).forEach(p => {
    const li = person(p); if (!alone()) li.classList.add(p.team);
    if (!alone()) li.firstChild.append(el("small", "", ` ${p.role === "spy" ? "şef" : "ajan"}${p.perk ? ", " + Roles[p.perk].name : ""}`)); ul.append(li);
  });
  S.players.filter(p => !p.team).forEach(p => { const li = person(p); if (!alone()) li.firstChild.append(el("small", "", " izliyor")); ul.append(li); });
  b.append(ul, btn("Odadan çık", "leave", {}, "risky"));
}

/* ---- kâğıt ve ipucu geçmişi ---- */
let paperId = null;
function paintPaper() {
  if (S.phase === "lobby") return;
  if (S.tabu && words()) { for (const k of ["canvas", "wordInput", "wordClue", "paperHint", "number"]) $(k).hidden = true; return; }
  const id = S.clue?.id ?? S.clues.at(-1)?.id;
  if (id !== undefined && shown !== id) { painter.replay(drawings[id] || []); shown = id; if (paperId !== id) pad.stop(); paperId = id; } // aynı kâğıdın tazelenmesi süren çizgiyi kesmez
  const n = S.clue ? S.clue.number : S.clues.at(-1)?.number;
  $("number").hidden = n == null; if (n != null) $("number").textContent = clueNum(S.clue || S.clues.at(-1));
  if (words()) {
    const w = S.clue ? S.clue.word : S.clues.at(-1)?.word, giving = S.phase === "drawing" && $("game").classList.contains("drawing");
    $("canvas").hidden = true; $("wordInput").hidden = !giving; $("wordInput").disabled = !isDrawer(); $("wordInput").placeholder = me().perk === "sair" && me().perkState !== "used" ? "Bir ya da iki kelime yaz" : "Tek kelime yaz"; $("wordInput").maxLength = me().perk === "sair" ? 48 : 24;
    $("wordClue").hidden = !w; $("wordClue").textContent = w || ""; $("wordClue").style.setProperty("--len", Math.max(6, (w || "").length));
    $("paperHint").hidden = giving || !!w; $("paperHint").textContent = "İpucu burada görünecek";
    return;
  }
  $("canvas").hidden = false; $("wordInput").hidden = $("wordClue").hidden = true;
  const mine = S.phase === "drawing" && pad.enabled;
  $("paperHint").textContent = mine ? "Buraya çiz" : S.phase === "drawing" ? "Çizim burada canlı görünecek" : "";
  $("paperHint").hidden = !!(drawings[id]?.length) || S.phase !== "drawing";
  if (S.tabu && S.phase === "ready") { $("paperHint").hidden = false; $("paperHint").textContent = "Hazırlan"; }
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
  const past = S.clues.filter(c => S.phase === "over" || (S.tabu ? !Object.values(S.tabu.paper || {}).includes(c.id) : c.id !== S.clue?.id));
  for (const c of [...past].reverse()) {
    const b = el("button", "past " + c.team); b.type = "button";
    b.setAttribute("aria-label", `${S.race ? c.by : TEAM[c.team] + " takım"}, ipucu, ${clueNum(c)} kart. Büyüt`);
    const cap = el("span", "cap"); cap.append(el("strong", "", clueNum(c)));
    if (c.word) { b.disabled = true; b.classList.add("said"); b.setAttribute("aria-label", `${c.word}, ${clueNum(c)}`); cap.prepend(el("em", "", c.word)); }
    if (c.said) { if (!c.guesses.length) cap.append(el("i", "", c.said)); cap.firstChild.remove(); b.setAttribute("aria-label", `${TEAM[c.team]} takım, ${c.said}. Büyüt`); }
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
  d.querySelector("p").textContent = c.said ? `${c.by}: ${c.said}. ${c.guesses.length ? "Takımı ilk bildi." : "Takımı bilemedi."}` : `${c.by || TEAM[c.team] + " şef"}, ${clueNum(c)} kart. ` + (c.guesses.length ? "Açılanlar: " + c.guesses.map(g => g.word).join(", ") : "Kart açılmadı.");
  $("saveOne").onclick = () => saveImage(d.querySelector("canvas"), "cizim");
  d.showModal();
}
/* Telefonda tahmin ederken küçük duran çizime dokununca büyür. Sabotaj varken büyümez, yoksa etkisi kalmazdı. */
$("paper").addEventListener("click", e => { const g = $("game").classList; if (S && !roomy.matches && g.contains("tight") && !g.contains("has-tabs") && !words() && !S.paused && !e.target.closest("button")) sab.desk.size ? toast("Sabotaj sürerken büyütülemez.") : zoom(S.clues.find(c => c.id === S.clue.id) || { by: "", team: S.turn, guesses: [], ...S.clue }); });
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
  const font = (w, s) => { g.font = `${w} ${s}px "Barlow Condensed", sans-serif`; };
  g.fillStyle = "#12382f"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fff"; font(700, 60); g.fillText(S.race ? `${S.race.winner?.name || ""} kazandı` : `${TEAM[S.winner]} takım kazandı`, gap, 72);
  font(500, 32); g.fillText(`Uydur. ${scoreText()}`, gap, 118);
  list.forEach((q, i) => {
    const x = gap + i % cols * (W + gap), y = top + Math.floor(i / cols) * (H + cap + gap);
    g.fillStyle = col(S.race ? "lift" : q.team); g.fillRect(x, y, W, H + cap);
    g.imageSmoothingQuality = "high"; 
    if (q.word) {
      g.fillStyle = "#fff"; g.fillRect(x, y, W, H); g.fillStyle = "#1b1b2f"; g.textAlign = "center";
      font(700, 100); font(700, Math.min(100, 100 * (W - 50) / g.measureText(q.word.toLocaleUpperCase("tr")).width));
      g.fillText(q.word.toLocaleUpperCase("tr"), x + W / 2, y + H / 2 + 32); g.textAlign = "left";
    } else g.drawImage(thumbFull(q.id), x, y, W, H);
    g.fillStyle = "#fff"; font(700, 64); const n = q.said ? "" : clueNum(q); g.fillText(n, x + 14, y + H + 72);
    let tx = x + 30 + g.measureText(n).width, ty = y + H + 42; const x0 = tx;
    font(700, 27);
    for (const w of q.said ? [{ word: q.said, color: q.guesses.length ? q.team : "ink" }] : q.guesses) {
      const tw = g.measureText(w.word).width + 26;
      if (tx + tw > x + W - 8) { tx = x0; ty += 42; if (ty > y + H + 90) break; }
      g.fillStyle = "#fff"; g.fillRect(tx, ty - 28, tw, 37); g.fillStyle = col(S.race ? "brass" : w.color === "assassin" ? "ink" : w.color); g.fillRect(tx, ty - 28, 8, 37);
      g.fillStyle = "#1b1b2f"; g.fillText(w.word, tx + 17, ty); tx += tw + 8;
    }
  });
  saveImage(c, "uydur");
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
  const ink = el("div", "ink"); ink.id = "ink"; ink.append(el("span", "", "Mürekkep"), el("div", "ink-bar")); ink.lastChild.append(el("i")); ink.classList.add("draw-only");
  const power = el("div", "power"); power.id = "power";
  $("tools").append(ink, colors, bar, give, more, power); press();
})();
/* ---- mürekkep ---- */
const inkLeft = () => (S?.ink ? Ops.inkLeft(drawings[S.clue.id] || [], S.ink.limit, S.ink.lost) : Infinity);
function renderInk() {
  const box = $("ink"); box.hidden = !S?.ink; if (!S?.ink) return $("game").classList.remove("dry");
  const v = inkLeft() / S.ink.limit, i = box.querySelector("i");
  i.style.width = Math.round(v * 1000) / 10 + "%"; box.classList.toggle("low", v < .2);
  $("game").classList.toggle("dry", !!S.ink.dry);
  box.lastChild.setAttribute("aria-label", `Mürekkebin yüzde ${Math.round(v * 100)} dolu`);
}
let dryAt = 0;
function inkOut() { pad.stop(); if (Date.now() - dryAt > 2500) { dryAt = Date.now(); toast(S.tabu ? "Mürekkebin bitti. Geri alırsan bir kısmı geri gelir." : S.ink?.dry ? (S.race ? "Mürekkebin bitti, hedefini seç." : "Mürekkebin bitti, kaç kart olduğunu seç.") : "Mürekkebin bitti. Ressam'ı kullanabilir ya da ipucunu gönderebilirsin."); } }
let typed = "";
let plus = 0;
function setNumber(n, p) {
  number = n; plus = (n === null || n > 0) && S.owed !== null ? Math.max(0, Math.min(9, S.left[S.turn], p)) : 0;
  if (n !== null) socket.emit("number", { n, plus });
  syncSubmit();
}
function sendClue() {
  if (sab.desk.has("kacan")) return dodge();
  if (S.race) { if (!S.race.targets?.length) return toast("Önce renkli kartlardan hedefini seç."); number = S.race.targets.length; plus = 0; }
  if (number === null) return toast("Önce kaç kart olduğunu seç.");
  pad.up(); ask("submit", { n: number, plus, word: words() ? $("wordInput").value : undefined });
}
$("wordInput").oninput = e => {
  const count = t => (t.match(/[aeâAEÂ]/g) || []).length;
  if (sab.desk.has("tus") && count(e.target.value) > count(typed)) { e.target.value = typed; e.target.classList.remove("jam"); void e.target.offsetWidth; e.target.classList.add("jam"); }
  // "hayvan 3 +2" ya da "hayvan +2" diye de yazılabilir: sayılar düğmelere geçer
  const m = e.target.value.match(/^\s*(\S+?(?:\s+[^\s\d+]+)?)(?:\s+(\d))?(?:\s*\+\s*(\d))?\s*$/);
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
  const goals = S.race?.targets?.length; $("tools").querySelector(".give-label").textContent = S.race ? (goals ? `${goals} hedef seçildi` : "Renkli kartlardan 1-3 hedef seç") : "Kaç kart?";
  $("submitBtn").disabled = !ink || (S.race ? !goals : number === null) || !isDrawer();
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
  if (deadline - Date.now() < 500 && words() && isDrawer() && autoSent !== S.clue.id && (!S.race || S.race.targets?.length) && $("wordInput").value.trim()) {
    autoSent = S.clue.id; ask("submit", { n: number ?? 1, plus: number ? plus : 0, word: $("wordInput").value });
  }
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  t.textContent = text(s);
  t.classList.toggle("low", s <= 15);
  if (s !== tickAt) { tickAt = s; if (s > 0 && s <= 5 && (S.letters || S.tombala ? S.phase === "letters" || S.phase === "ready" : me().team === S.turn) && S.phase !== "over") Fx.play("tick"); }
}, 200);
