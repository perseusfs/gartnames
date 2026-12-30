/* Harf modunun ekranı. app.js'in yardımcılarını kullanır. */
const LT = { draft: "", order: null, sig: "", prey: null, seen: "", miss: 0, mixT: 0, sabT: 0, live: "" };
const up = t => String(t).toLocaleUpperCase("tr");
const secs = ms => (ms / 1000).toFixed(1).replace(".", ",");
const holding = () => S.letters.kind === "bomba" && S.letters.turn === S.me;
const nameOf = id => S.players.find(p => p.id === id)?.name || "Oyuncu";
const ltRank = () => { const L = S.letters; return L.kind === "bomba" ? [...L.order] : [...L.order].sort((a, b) => L.scores[b] - L.scores[a]); };
const canWrite = () => { const L = S.letters; return S.phase === "letters" && !S.paused && L.inn && (L.kind !== "bomba" || (L.lives[S.me] > 0)); };
const hitNow = () => (S?.letters?.eff && LT.effUntil > Date.now() ? S.letters.eff.type : null);

function renderLetters() {
  const L = S.letters, on = S.phase === "letters", over = S.phase === "over", bomb = L.kind === "bomba", key = `${L.n}:${S.phase}`;
  if (LT.from !== S) { LT.from = S; LT.effUntil = Date.now() + (L.eff?.remaining || 0); LT.openAt = Date.now() + (L.openIn || 0); }
  if (LT.seen !== key) { // yeni tur
    LT.seen = key; LT.order = null; LT.draft = ""; $("ltInput").value = ""; miss("");
    if (on && matchMedia("(pointer: fine)").matches && canWrite()) setTimeout(() => $("ltInput").focus(), 30);
  }
  const main = $("letters"); main.dataset.kind = L.kind; main.dataset.phase = S.phase; main.classList.toggle("mine", on && holding());
  $("pauseBtn").hidden = !isHost() || !on; $("pauseBtn").replaceChildren(icon(S.paused ? "play" : "pause", 20)); $("pauseBtn").setAttribute("aria-label", S.paused ? "Oyunu sürdür" : "Oyunu durdur");
  document.title = on && holding() ? "● Bomba sende" : "Uydur";
  ltTitle(L, on, over, bomb); ltPlayers(L, on); ltTiles(); ltBomb(L, on, bomb);
  $("ltForm").hidden = !canWrite(); $("ltMix").hidden = bomb; $("ltInput").placeholder = bomb ? (holding() ? (hitNow() === "sis" ? "Hatırlıyorsan yaz" : askFor(L)) : "Sıra sana gelince yaz") : L.kind === "ayni" ? "Bir kelime yaz" : "Kelimeyi yaz";
  ltList(L, on); ltResult(L, over); ltActions(L, over); ltSab(L, on); ltEffect();
}
function ltTitle(L, on, over, bomb) {
  const last = $("ltLast"), goal = L.kind === "karisik" ? `${S.settings.letterGoal} puana ulaşan kazanır` : bomb ? "Son kalan kazanır" : `Tur ${L.n}, toplam ${S.settings.rounds} tur`;
  $("ltStatus").textContent = over ? `${L.winner?.name || "Kimse"} kazandı` : S.paused ? "Oyun durduruldu" : S.phase === "ready" ? (bomb ? Harf.BOMBS[L.sub] : Harf.KINDS[L.kind])
    : S.phase === "reveal" ? (bomb ? "Bomba patladı" : L.kind === "ayni" ? "Kelimeler açıldı" : L.result?.id ? `${L.result.id === S.me ? "Bildin" : `${L.result.name} bildi`}` : "Kimse bilemedi")
    : bomb ? (holding() ? "Bomba sende" : `Bomba: ${nameOf(L.turn)}`) : L.kind === "ayni" ? "Kelime türet" : "Hangi kelime?";
  last.textContent = over ? scoreText() + "." : S.phase === "ready" ? goal : L.kind === "karisik" && on ? `Şimdi bilen ${L.worth} puan alır` : goal;
}
/* Oyuncular: puan ya da can, sabotaj hedefi buradan seçilir */
function preyOk(L) { return id => id !== S.me && !L.full.includes(id); }
function ltPlayers(L, on) {
  const list = ltRank(), aim = on && !S.paused && L.kind !== "bomba" && L.purse !== null && !L.used, ok = list.filter(preyOk(L));
  if (!ok.includes(LT.prey)) LT.prey = ok[0] || null; const box = $("ltPlayers"); box.classList.toggle("many", list.length > 6);
  box.replaceChildren(...list.map(id => {
    const p = byId(id), dead = L.kind === "bomba" && !L.lives[id], turn = L.kind === "bomba" && L.turn === id && on, li = el("li", [id === S.me ? "me" : "", dead ? "gone" : "", turn ? "turn" : "", p.connected ? "" : "away"].join(" "));
    const b = el(aim && ok.includes(id) ? "button" : "div", "lt-p"); if (b.tagName === "BUTTON") { b.type = "button"; b.setAttribute("aria-pressed", LT.prey === id); b.title = "Sabotaj hedefi yap"; b.onclick = () => { LT.prey = id; ltPlayers(L, on); ltSab(L, on); }; }
    b.append(el("span", "name", p.name)); if (id === S.me) b.append(el("em", "tag-me", "sen")); if (b.getAttribute("aria-pressed") === "true") b.append(el("em", "tag-prey", "hedef")); if (L.hits[id]) { const i = icon(Harf.SAB[L.hits[id]].icon, 18); i.classList.add("hit"); b.append(i); }
    if (L.counts && on) b.append(el("small", "", `${L.counts[id]} kelime`));
    if (L.kind === "bomba") { const h = el("span", "hearts"); h.setAttribute("aria-label", dead ? "elendi" : `${L.lives[id]} can`); if (dead) h.append("elendi"); else for (let i = 0; i < Math.max(S.settings.lives, L.lives[id]); i++) { const x = icon("heart", 17); if (i >= L.lives[id]) x.classList.add("off"); h.append(x); } b.append(h); }
    else { const g = S.phase === "reveal" ? (L.kind === "ayni" ? L.result?.rows.find(r => r.id === id)?.gain : L.result?.id === id ? L.result.pts : 0) : 0; if (g) b.append(el("em", "", `+${g}`)); b.append(el("b", "", L.scores[id])); }
    li.append(b); return li;
  }));
}
/* ---- harfler ---- dokununca kutuya yazılır, kullanılan söner */
function shuffled(n) { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function ltTiles() {
  const L = S.letters, box = $("ltTiles"), solved = S.phase === "reveal" && L.kind === "karisik" ? L.result.word : null, txt = solved || L.letters; box.hidden = !txt; if (!txt) { LT.sig = ""; return; }
  if (!LT.order || LT.order.length !== txt.length) LT.order = [...Array(txt.length).keys()];
  const order = solved ? [...Array(txt.length).keys()] : LT.order, sig = `${txt}:${order}:${!!solved}`; box.classList.toggle("solved", !!solved); box.style.setProperty("--n", txt.length);
  if (sig !== LT.sig) { LT.sig = sig; box.replaceChildren(...order.map(i => { const b = el("button", "tile"), s = el("span", "", up(txt[i])); b.type = "button"; b.dataset.c = txt[i]; b.disabled = !!solved; b.tabIndex = -1; b.append(s); b.onclick = () => tapTile(b); return b; })); }
  dimTiles();
}
function tapTile(b) { if (!canWrite() || hitNow() === "dondur") return; const i = $("ltInput"); i.value += b.classList.contains("used") ? "" : b.dataset.c; onType(); }
function dimTiles() {
  let left = $("ltInput").value.toLocaleLowerCase("tr");
  for (const b of $("ltTiles").children) { const i = left.indexOf(b.dataset.c), used = i >= 0 && !b.disabled; b.classList.toggle("used", used); if (used) left = left.slice(0, i) + left.slice(i + 1); }
}
$("ltMix").onclick = () => { if (LT.order) { LT.order = shuffled(LT.order.length); ltTiles(); } if (matchMedia("(pointer: fine)").matches) $("ltInput").focus(); };
/* ---- bomba ---- */
const askFor = L => ({ iki: `İçinde ${up(L.prompt || "")} geçen bir kelime`, zincir: `${up(L.prompt || "")} ile başlayan bir kelime`, yasak: "Yasak harf geçmeyen bir kelime", kategori: "Bir cevap yaz" }[L.sub]);
const GUIDE = { iki: "İki harfi yan yana içeren bir kelime yaz, bombayı geçir.", zincir: "Önceki kelimenin son iki harfiyle başlayan bir kelime yaz, bombayı geçir.", yasak: "Yasak harfleri kullanmadan bir kelime yaz. Her elde bir harf daha yasaklanır.", kategori: "Konuya uyan, söylenmemiş bir cevap yaz, bombayı geçir." };
/* Listede olmayan cevap: bombayı tutmayanlar onaylar */
function ltClaim(L, on) {
  const box = $("ltClaim"), c = on && !S.paused && L.kind === "bomba" ? L.claim : null; box.hidden = !c; box.replaceChildren(); if (!c) return;
  const p = el("p", "", holding() ? `${up(c.text)} listede yok, onay bekleniyor` : `${nameOf(L.turn)}: ${up(c.text)} sayılır mı?`);
  p.append(el("small", "", holding() ? "Başka bir cevap da yazabilirsin." : c.left > 1 || c.mine ? `Listede yok, ${c.left} onay gerek` : "Listede yok, bir onay yeter")); box.append(p);
  if (!holding() && L.inn) { const b = btn(c.mine ? "Onayladın" : "Sayılır", "vouch", {}, "main"); b.disabled = c.mine; box.append(b); }
}
acts.vouch = () => { const c = S?.letters?.claim; if (c) ask("vouch", { id: c.id }); };
function ltBomb(L, on, bomb) {
  const show = bomb && (on || S.phase === "reveal") && !S.paused; $("ltBomb").hidden = !show; $("ltBomb").classList.toggle("blown", S.phase === "reveal"); if (show) { const p = $("ltPrompt"), t = (on ? L.prompt : L.result.prompt) || ""; p.textContent = L.sub === "kategori" ? t : up(t); p.className = L.sub === "kategori" ? (t.length > 14 ? "topic long" : "topic") : L.sub === "yasak" ? "banned" : ""; } ltClaim(L, on);
  const live = $("ltLive"); live.hidden = !bomb || !on || !!S.paused; if (!live.hidden) { if (LT.liveOf !== `${L.turn}:${L.passes}:${L.n}`) { LT.liveOf = `${L.turn}:${L.passes}:${L.n}`; LT.live = ""; } drawLive(); }
  const top = $("ltTop"); top.replaceChildren(); if (S.paused) return top.append(el("b", "", "Oyun durdu"), el("span", "", "Harfler, oyun sürünce geri gelir."));
  if (S.phase === "ready") return top.append(el("b", "", "Hazırlan"), el("span", "", { karisik: "Karışık harflerden kelimeyi ilk sen yaz.", bomba: GUIDE[L.sub], ayni: "Aynı 8 harften olabildiğince kelime çıkar." }[L.kind]));
  if (L.kind === "karisik" && on) { if (L.cat) top.append(chip("Kategori", L.cat)); if (L.first) top.append(chip("İlk harf", up(L.first))); if (!L.cat) top.append(el("span", "", `${L.letters?.length || ""} harfli bir kelime`)); }
  if (bomb && L.sub === "yasak" && (on ? L.ban : L.result?.ban)?.length) { const d = el("div", "bans"); d.setAttribute("aria-label", "Yasak harfler"); for (const c of on ? L.ban : L.result.ban) d.append(el("i", "", up(c))); top.append(d); }
  if (bomb && on && L.saved && ["yasak", "kategori"].includes(L.sub)) { const c = el("span", "saved"); c.append(`${nameOf(L.saved.who)}: `, up(L.saved.w)); top.append(c); }
  else if (bomb && on && L.saved) { const c = el("span", "saved"), w = up(L.saved.w), p = up(L.saved.p), i = L.sub === "zincir" ? w.length - Math.max(1, up(L.prompt || "").length) : w.indexOf(p); if (L.sub === "zincir") { c.append(`${nameOf(L.saved.who)}: `, w.slice(0, i), el("b", "", w.slice(i))); return top.append(c); } c.append(`${nameOf(L.saved.who)}: `, w.slice(0, i), el("b", "", p), w.slice(i + p.length)); top.append(c); }
}
const chip = (a, b) => { const c = el("span", "lt-chip"); c.append(el("small", "", a), el("b", "", b)); return c; };
function drawLive() { const L = S.letters, me = holding(), t = me ? $("ltInput").value : LT.live; $("ltLive").textContent = t ? "" : me ? "Yaz ve gönder" : `${nameOf(L.turn)} düşünüyor`; if (t) for (const c of up(t)) $("ltLive").append(L.sub === "yasak" && (L.ban || []).some(b => up(b) === c) ? el("s", "", c) : c); $("ltLive").classList.toggle("empty", !t); }
socket.on("typing", ({ id, text }) => { if (S?.letters?.turn === id && id !== S.me) { LT.live = text; if (!$("ltLive").hidden) drawLive(); } });
/* ---- yazma ---- */
function onType() { if (!S?.letters) return; dimTiles(); if ($("ltInput").value) miss(""); if (holding()) { socket.emit("typing", { text: $("ltInput").value }); drawLive(); } }
$("ltInput").oninput = onType;
function miss(t, good) { const m = $("ltMiss"); m.textContent = t; m.classList.toggle("good", !!good); }
$("ltForm").onsubmit = async e => {
  e.preventDefault(); const i = $("ltInput"), text = i.value.trim(); if (!text || !S?.letters) return;
  if (S.letters.kind === "bomba" && !holding()) { i.value = ""; return miss("Bomba sende değil."); }
  if (hitNow() === "dondur") return miss("Dondun, çözülmeyi bekle.");
  i.value = ""; onType(); const r = await ask("word", { text }); if (!r.ok || !S?.letters) return;
  if (r.miss) { miss(`${up(text)}: ${r.miss}`); Fx.play("neutral"); i.classList.remove("jam"); void i.offsetWidth; i.classList.add("jam"); }
  else if (r.pts) { miss(`${up(text)} +${r.pts}`, true); Fx.play("good"); }
};
function ltList(L, on) {
  const ul = $("ltList"); ul.replaceChildren();
  if (L.kind === "ayni" && on && !S.paused) for (const w of [...L.mine].reverse()) { const li = el("li", "", up(w)); li.append(el("b", "", Harf.points(w.length))); ul.append(li); }
  if (L.kind === "karisik" && on) for (const f of [...L.feed].reverse()) { const li = el("li", "try"); li.append(el("small", "", f.who), up(f.w)); ul.append(li); }
}
/* ---- sonuç ---- */
function ltResult(L, over) {
  const box = $("ltResult"), r = L.result; box.hidden = !over && !r; box.replaceChildren(); if (box.hidden) return;
  if (over) {
    const list = el("ol", "standings"), ids = L.kind === "bomba" ? [L.winner?.id, ...L.fell].filter(byId) : ltRank(); box.append(el("h2", "", "Oyun sonucu"));
    ids.forEach((id, i) => { const t = L.tally[id], li = el("li", id === S.me ? "me" : ""), n = el("span", "name"), info = [t.n && `${t.n} kelime`, t.best && `en uzunu ${up(t.best)}`, t.sab && `${t.sab} sabotaj`].filter(Boolean).join(", "); n.append(el("span", "", byId(id).name)); if (info) n.append(el("small", "", info)); li.append(el("i", "", `${i + 1}`), n); if (L.kind !== "bomba") li.append(el("b", "", L.scores[id])); list.append(li); });
    return box.append(list);
  }
  if (L.kind === "karisik") { box.append(el("p", "big", r.id ? `${r.name} ${secs(r.ms)} saniyede bildi, +${r.pts}` : "Süre doldu, puan yok"), el("p", "", r.said ? `${up(r.said)} yazdı, o da oluyor. Aranan: ${up(r.word)} (${r.cat}).` : `Kategori: ${r.cat}`)); return; }
  if (L.kind === "bomba") { box.append(el("p", "big", r.left ? `${r.name} bir can kaybetti` : `${r.name} elendi`)); if (r.ex.length) box.append(el("p", "", `Şunlar olurdu: ${r.ex.map(up).join(", ")}`)); return; }
  box.append(el("p", "", `Bu harflerden ${r.can} kelime çıkıyordu. En uzunu: ${up(r.long)}`));
  for (const x of r.rows) {
    const d = el("div", "lt-row" + (x.id === S.me ? " me" : "")), h = el("h3", "", x.name), ul = el("ul", "lt-words"); h.append(el("b", "", `+${x.gain}`));
    if (!x.list.length) ul.append(el("li", "none", "Kelime yazmadı"));
    for (const w of x.list) { const li = el("li", w.p ? "" : "dup", up(w.w)); li.append(el("b", "", w.p)); if (!w.p) li.title = "Başkası da buldu"; ul.append(li); } d.append(h, ul); box.append(d);
  }
}
function ltActions(L, over) {
  const a = $("ltActions"); a.replaceChildren();
  if (over && isHost()) a.append(btn("Tekrar oyna", "start", {}, "main"), btn("Lobiye dön", "lobby")); else if (over) a.append(el("p", "", "Oda sahibi yeni oyunu başlatabilir."));
  else if (S.paused && isHost()) a.append(btn("Devam et", "pause", {}, "main")); else if (S.phase === "reveal" && isHost()) a.append(btn("Devam", "skip"));
  if (!over && !L.inn) a.prepend(el("p", "", "İzliyorsun, sıradaki oyunda katılabilirsin.")); else if (S.phase === "letters" && L.kind === "bomba" && L.inn && !L.lives[S.me]) a.prepend(el("p", "", "Elendin ama sabotaj sende."));
}
/* ---- sabotaj ---- */
function ltSab(L, on) {
  const box = $("ltSab"), bomb = L.kind === "bomba"; clearTimeout(LT.sabT); box.hidden = L.purse === null || !on || !!S.paused || !L.inn; if (box.hidden) return;
  const wait = LT.openAt - Date.now(), who = bomb ? (holding() ? null : L.turn) : LT.prey, head = el("div", "lt-sabhead"); if (wait > 0) LT.sabT = setTimeout(() => S?.letters && ltSab(S.letters, S.phase === "letters"), wait + 40);
  head.append(el("h2", "", "Sabotaj"), el("b", "", `${L.purse} puanın var`));
  const say = L.used ? "Bu turda sabotajını attın." : bomb ? (who ? L.full.includes(who) ? "Bu turda sabotajını yedi." : `Hedef: ${nameOf(who)}` : "Bomba sende, önce onu geçir.") : who ? `Hedef: ${nameOf(who)}. Değiştirmek için oyuncuya dokun.` : "Herkes sabotajını yedi.";
  const row = el("div", "lt-powers");
  for (const [type, d] of Object.entries(Harf.SAB)) { const b = el("button", "lt-power"); b.type = "button"; b.append(icon(d.icon, 26), el("span", "", bomb && type === "karistir" ? Harf.TWIST[S.letters.sub] : d.name), el("b", "", d.cost)); b.disabled = wait > 0 || L.used || !who || L.full.includes(who) || L.purse < d.cost; b.onclick = () => ask("hit", { type, who }); row.append(b); }
  box.replaceChildren(head, el("p", "", say), row);
}
function ltEffect() {
  clearInterval(LT.mixT); clearTimeout(LT.effT); const e = hitNow(), stage = $("ltStage"); stage.dataset.fx = e || ""; $("ltInput").readOnly = e === "dondur";
  if (!e) return; LT.effT = setTimeout(() => S?.letters && ltEffect(), LT.effUntil - Date.now() + 40);
  if (e === "karistir") LT.mixT = setInterval(() => { if (!S?.letters || !LT.order) return; LT.order = shuffled(LT.order.length); ltTiles(); }, 850);
  if (LT.effOf !== LT.effUntil) { LT.effOf = LT.effUntil; miss(`${S.letters.eff.by} ${Harf.SAB[e].said}.`); }
}
function announceLetters(was) {
  const L = S.letters, W = was.letters; if (!W) return;
  if (S.phase === "over") { if (was.phase !== "over") { banner("race", `${L.winner?.name || "Kimse"} kazandı`); Fx.play("win", 150); } return; }
  if (L.notice && L.notice.id !== W.notice?.id) { const n = L.notice, d = Harf.SAB[n.type]; sticker(d.icon, `${n.by}: ${L.kind === "bomba" && n.type === "karistir" ? Harf.TWIST[L.sub] : d.name}. Hedef ${n.to}`); Fx.play(n.who === S.me ? (n.type === "dondur" ? "freeze" : "zap") : "flip"); }
  if (S.phase === "reveal" && was.phase === "letters") {
    if (L.kind === "bomba") { Fx.play("patlama"); if (!calm.matches) { $("ltStage").classList.remove("boom"); void $("ltStage").offsetWidth; $("ltStage").classList.add("boom"); } }
    else Fx.play(L.kind === "ayni" ? "clue" : L.result.id === S.me ? "good" : L.result.id ? "clue" : "bad"); return;
  }
  if (S.phase === "letters" && was.phase === "letters" && L.kind === "karisik" && L.step > W.step) return Fx.play("flip");
  if (S.phase === "letters" && L.kind === "bomba" && (L.turn !== W.turn || was.phase !== "letters")) { if (holding()) { $("ltInput").value = ""; miss(""); if (matchMedia("(pointer: fine)").matches) $("ltInput").focus(); Fx.play("mine"); drawLive(); } else Fx.play("flip"); }
}
