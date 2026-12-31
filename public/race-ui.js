/* Yarış modunun ekranları. app.js'in yardımcılarını kullanır. */
const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const byId = id => S.players.find(p => p.id === id);
const isGhost = () => !!S.race?.out.includes(S.me);
const chefName = () => byId(S.race.chef)?.name || "Şef";
const ranked = () => [...S.race.order].filter(byId).sort((a, b) => S.race.out.includes(a) - S.race.out.includes(b) || S.race.scores[b] - S.race.scores[a]);

/* ---- lobi ---- */
function renderRaceLobby(box) {
  const inn = S.players.filter(p => !p.watch), out = S.players.filter(p => p.watch), sec = el("section", "lobby-team racers-box");
  const top = el("header"); top.append(el("h2", "", S.settings.race ? "Yarışanlar" : "Oynayanlar"), el("span", "", `${inn.length} kişi`)); sec.append(top);
  const d = el("div", "role"), ul = el("ul"); inn.forEach(p => ul.append(person(p))); d.append(ul);
  const mine = !!me().watch; d.append(btn(mine ? (S.settings.race ? "Yarışa katıl" : "Oyuna katıl") : "Sadece izle", "raceWatch", { on: mine ? "" : "1" }));
  sec.append(d); box.append(sec);
  $("lobbyIdle").replaceChildren(...(out.length ? ["İzleyenler:", ...out.map(p => el("b", p.connected ? "" : "away", p.name))] : []));
  const harf = S.settings.letters, min = harf ? 2 : 3, n = inn.filter(p => p.connected).length, ready = n >= min;
  $("lobbyHint").textContent = !ready ? `${harf ? ({ bomb: "Bomba", tombala: "Tombala" }[modeNow()] || "Harf") : "Yarış"} için en az ${min} kişi gerekiyor, ${min - n} kişi daha çağır.` : isHost() ? "Herkes hazır, başlatabilirsin." : "Oda sahibinin başlatması bekleniyor.";
  $("startBtn").hidden = !isHost(); $("startBtn").disabled = !ready || (harf ? S.settings.letterKind === "karisik" && S.solo < 30 : S.poolSize < 25); $("startBtn").textContent = harf ? "Oyunu başlat" : "Yarışı başlat";
  $("shuffleBtn").hidden = true;
  $("lobbyScore").hidden = !S.wins?.length; $("lobbyScore").firstChild.textContent = scoreText(); $("lobbyScore").lastElementChild.hidden = !isHost();
}
acts.raceWatch = d => ask("watch", { on: !!d.on });
acts.lock = () => ask("lock", { clue: S.clue.id });

/* ---- üst satır ---- */
function raceStatus(drawing, guessing) {
  const r = S.race, m = me(), over = S.phase === "over";
  $("status").textContent = over ? `${r.winner?.name || "Kimse"} kazandı` : S.paused ? "Oyun durduruldu"
    : S.phase === "reveal" ? "Cevaplar açıldı" : drawing ? "Şef sensin"
    : S.phase === "drawing" ? `${chefName()} ${words() ? "ipucu düşünüyor" : "çiziyor"}`
    : guessing ? "Seç ve kilitle" : r.locked.includes(S.me) ? "Kilitledin" : "Tahmin sürüyor";
  $("last").textContent = S.last || (over || S.phase === "reveal" ? "" : isGhost() ? "Hayaletsin, sabotaj sende." : drawing ? (words() ? "Tahtadaki kelimeler yasak." : "Harf ve rakam çizmek yasak.") : `Hedef ${S.settings.goal} puan`);
}
function renderRacers() {
  const box = $("racers"), r = S.race; box.hidden = !r; if (!r) return;
  box.classList.toggle("many", r.order.length > 6);
  box.replaceChildren(...ranked().map(id => {
    const p = byId(id), ghost = r.out.includes(id), chef = r.chef === id && S.phase !== "over", li = el("li", [id === S.me ? "me" : "", ghost ? "gone" : "", chef ? "chef" : "", p.connected ? "" : "away"].join(" "));
    li.style.setProperty("--p", Math.max(0, Math.min(1, r.scores[id] / S.settings.goal)));
    const say = ghost ? "hayalet" : chef ? "şef" : r.locked.includes(id) ? "kilitledi" : "", mark = ghost ? "ghost" : chef ? "crown" : r.locked.includes(id) ? "lock" : "";
    if (mark) { const i = icon(mark, 17); i.title = say; li.append(i); }
    li.append(el("span", "name", p.name), el("b", "", ghost ? "" : String(r.scores[id]).replace("-", "−")));
    li.setAttribute("aria-label", `${p.name}, ${r.scores[id]} puan${say ? ", " + say : ""}`); return li;
  }));
}

/* ---- kartlar ---- hedefler ve sonuçta kimin neyi seçtiği */
function raceCard(b, i) {
  const r = S.race, target = r.targets?.includes(i), res = S.phase === "reveal" ? r.result : null;
  b.classList.toggle("target", !!target);
  if (S.phase === "drawing" && r.targets) b.setAttribute("aria-pressed", !!target);
  if (!res) return;
  const who = res.rows.filter(x => x.picks.includes(i));
  b.children[1].textContent = who.length > 3 ? `${who.length} kişi` : who.map(x => x.name).join(", "); b.classList.toggle("wrong", who.length > 0 && !target); b.classList.toggle("dull", !who.length && !target && i !== res.black);
  b.classList.toggle("mine", who.some(x => x.id === S.me));
}

/* ---- alt satır ---- */
function raceActions(a, drawing, guessing) {
  const r = S.race, say = (t, ...b) => a.append(el("p", "", t), ...b), racers = r.order.filter(id => id !== r.chef && !r.out.includes(id) && byId(id)), n = S.marks.length;
  if (S.phase === "over") {
    say(scoreText() + "."); if (S.clues.length) a.append(btn(words() ? "İpuçlarını indir" : "Çizimleri indir", "album"));
    if (isHost()) a.append(btn("Tekrar yarış", "start", {}, "main"), btn("Lobiye dön", "lobby"));
  } else if (S.paused) say("Oda sahibi devam ettirince kaldığı yerden sürer.");
  else if (S.phase === "reveal") say("Birazdan yeni şef ve yeni kartlar gelecek.", ...(isHost() ? [btn("Sonraki tur", "skip", {}, "main")] : []));
  else if (drawing) say(r.targets.length ? `${r.targets.length} hedef seçtin. İpucun bunların hepsini anlatsın.` : "Renkli kartlardan 1-3 hedef seç, hepsini tek ipucuyla anlat.");
  else if (guessing) { const b = btn(n ? `Kilitle (${n}/${r.max})` : "Boş geç", "lock", {}, n ? "main" : "outline"); b.id = "lockBtn"; say(n ? "Kilitleyince değiştiremezsin. Eşitlikte önce kilitleyen kazanır." : `En çok ${r.max} kart seç. Yanlış −1, siyah −3.`, b); }
  else if (S.phase === "guessing") say(`${r.locked.length}/${racers.length} kişi kilitledi. Seçimler süre bitince açılır.`);
  else say(isGhost() ? "Şef çizerken ya da herkes düşünürken bir sabotaj atabilirsin." : `${chefName()} ipucunu verince seçmeye başlarsın.`);
}

/* ---- tur sonucu ve bitiş ---- */
function renderRace(drawing) {
  renderRacers();
  const r = S.race, res = S.phase === "reveal" && r?.result, box = $("round"); box.hidden = !res; box.replaceChildren();
  $("game").classList.toggle("reveal", !!res);
  const tabs = drawing && !words() && !S.tabu; $("chefTabs").hidden = !tabs; $("game").classList.toggle("chef-tabbed", tabs);
  if (tabs) { if (chefClue !== S.clue.id) { chefClue = S.clue.id; setChefTab("pick"); } $("chefTabs").firstElementChild.textContent = !r ? "Kartlar" : r.targets.length ? `Hedefler (${r.targets.length})` : "Hedef seç"; }
  if (!res) return;
  const t = el("table"), head = el("tr"); for (const h of ["", "Seçim", "Süre", "Puan"]) head.append(el("th", "", h)); t.append(head);
  const c = el("tr", "chef" + (res.chef.id === S.me ? " me" : "")), cn = el("td"); cn.append(icon("crown", 18), el("span", "", res.chef.name));
  c.append(cn, el("td", "", res.found.map(f => `${S.cards[f.card].word} ${f.n}/${res.rows.length}`).join(", ")), el("td"), el("td", "gain", signed(res.chef.gain))); c.children[1].colSpan = 2; c.children[2].remove(); t.append(c);
  for (const x of res.rows) {
    const tr = el("tr", x.id === S.me ? "me" : ""), nm = el("td"); nm.append(el("span", "", x.name)); if (x.best) nm.append(el("small", "best", "turun en iyisi +2"));
    const what = [x.good && `${x.good} doğru`, x.bad && `${x.bad} yanlış`, x.black && "siyah"].filter(Boolean).join(", ") || "seçmedi";
    tr.append(nm, el("td", "", what), el("td", "", x.locked ? `${(x.ms / 1000).toFixed(1).replace(".", ",")} sn` : "süre doldu"), el("td", "gain " + (x.gain < 0 ? "minus" : ""), signed(x.gain))); t.append(tr);
  }
  box.append(t);
}
function raceResults(box) {
  const r = S.race, list = el("ol", "standings"); box.replaceChildren(el("h2", "", "Yarış sonucu"));
  ranked().forEach((id, i) => {
    const st = S.stats?.find(x => x.id === id), li = el("li", id === S.me ? "me" : ""), info = [st?.good && `${st.good} doğru`, st?.wrong && `${st.wrong} yanlış`, st?.sab && `${st.sab} sabotaj`].filter(Boolean).join(", ");
    const n = el("span", "name"); n.append(el("span", "", byId(id).name)); if (info) n.append(el("small", "", info));
    li.append(el("i", "", r.out.includes(id) ? "" : `${i + 1}`), n); if (r.out.includes(id)) { li.classList.add("gone"); li.firstChild.append(icon("ghost", 20)); } li.append(el("b", "", String(r.scores[id]).replace("-", "−"))); list.append(li);
  });
  box.append(list);
}
/* Telefonda çizen şef: kartlar ve kâğıt ayrı sekmede */
let chefClue = null;
function setChefTab(t) { $("game").classList.toggle("pick-tab", t === "pick"); for (const b of $("chefTabs").children) b.setAttribute("aria-pressed", b.dataset.tab === t); }
$("chefTabs").onclick = e => { const b = e.target.closest("button"); if (b) setChefTab(b.dataset.tab); };

/* ---- hayaletin hedefi ---- baştan lider seçili gelir */
let prey = null;
function preyNow(list) { if (!list.includes(prey)) prey = ranked().find(id => list.includes(id)) || null; return prey; }
function preyRow(list) {
  const row = el("div", "prey"), now = preyNow(list); row.setAttribute("role", "group"); row.setAttribute("aria-label", "Kime");
  row.append(el("span", "", list.length ? "Kime:" : "Herkes kilitledi ya da sabotajını aldı."));
  for (const id of ranked().filter(x => list.includes(x))) { const b = el("button", "", byId(id).name); b.type = "button"; b.setAttribute("aria-pressed", id === now); b.onclick = () => { prey = id; renderPanel(); }; row.append(b); }
  return row;
}

function announceRace(was) {
  const r = S.race, over = S.phase === "over";
  if (over) { if (was.phase !== "over") { banner("race", `${r.winner?.name || "Kimse"} kazandı`); Fx.play("win", 150); } return; }
  if (S.clue.id !== was.clue?.id) { const mine = r.chef === S.me; banner("race", mine ? "Şef sensin" : `Şef: ${chefName()}`); if (mine) Fx.play("mine", 200); return; }
  if (S.phase === "guessing" && was.phase === "drawing") return Fx.play(isGuesser() ? "mine" : "clue");
  if (S.phase === "reveal" && was.phase !== "reveal") {
    const x = r.result.rows.find(q => q.id === S.me), gain = x ? x.gain : r.result.chef.id === S.me ? r.result.chef.gain : 0;
    if (!calm.matches) S.cards.forEach((c, i) => { if (c.revealed) { cards[i].classList.add("turning"); setTimeout(() => cards[i].classList.remove("turning"), 900); } });
    Fx.play("flip"); Fx.play(x?.black ? "assassin" : gain > 0 ? "good" : gain < 0 ? "bad" : "neutral", 280);
  }
}
