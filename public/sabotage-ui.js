/* Sabotaj paneli, kalkan ve efektlerin ekrana yansıması. app.js'in yardımcılarını kullanır. */
const sab = { timed: null, endless: null, desk: new Set(), openAt: 0, coolUntil: 0, timer: null, frame: null };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const isGuesser = () => S.phase === "guessing" && !S.held && !S.paused && !S.objection && me().team === S.turn && me().role === "agent" && !S.race?.locked.includes(S.me);
const isVictim = e => (e.where === "agent" ? isGuesser() : isSpyTurn());
const isFrozen = () => ["dondur", "kalem"].includes(sab.timed?.type) && sab.until > Date.now();
/* Rakip kalemi: atan kişi birkaç saniye rakibin kâğıdına çizer */
const isRivalPen = () => S.phase === "drawing" && !S.held && !S.paused && !S.objection && sab.timed?.type === "kalem" && sab.timed.who === S.me && sab.until > Date.now();
function syncPen() {
  const rival = isRivalPen(), on = rival || (isDrawer() && !words());
  if (!on || rival !== pad.rival) pad.stop();
  pad.enabled = on; pad.rival = rival; $("game").classList.toggle("rivalpen", rival);
}

/* Rakipte panel, herkeste kâğıttaki etiket ve kedi, yalnızca hedefte kalem/tahta etkisi */
function renderSabotage() {
  if (S !== sab.state) {
    sab.state = S; clearTimeout(sab.openTimer);
    const wait = S.sab?.openIn || 0; sab.openAt = Date.now() + wait;
    if (wait) sab.openTimer = setTimeout(() => { if (S) renderPanel(); }, wait + 60);
    const left = S.sab?.busy?.[0] || 0; sab.busyUntil = Date.now() + left; clearTimeout(sab.busyTimer); if (left) sab.busyTimer = setTimeout(() => { if (S) renderPanel(); }, left + 60);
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
    for (const e of fresh) if (e.type === "sure") Fx.play("wipe"); else if (e.type === "dok") Fx.play("spill"); else if (e.type === "dondur") Fx.play("freeze"); else if (isVictim(e)) Fx.play("zap");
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
  const list = running(), mine = list.filter(e => S && isVictim(e)), cv = $("canvas"), tag = $("sabTag"), mineTimed = sab.timed && S && isVictim(sab.timed) ? sab.timed : null;
  const pen = mine.filter(e => e.where === "draw").map(e => e.type), desk = mine.filter(e => e.where !== "draw").map(e => e.type);
  sab.now = mine.map(e => e.type).join(); sab.desk = new Set(desk);
  pad.setFx(pen);
  $("boardWrap").dataset.fx = $("tcard").dataset.fx = desk.join(" "); if (S?.tabu) renderCard();
  $("paper").classList.toggle("covered", sab.desk.has("ortu"));
  $("wordInput").classList.toggle("mirror", sab.desk.has("tersyaz"));
  if (!sab.desk.has("kacan")) $("submitBtn").style.transform = "";
  tag.hidden = !list.length;
  tag.replaceChildren(...list.map(e => {
    const d = Sabotage[e.where][e.type], t = el("span"); t.append(icon(d.icon, 20), `${e.by} ${d.said}`);
    if (e === sab.timed) { const bar = el("i"); bar.style.animationDuration = sab.total + "ms"; bar.style.animationDelay = sab.until - sab.total - Date.now() + "ms"; t.append(bar); }
    return t;
  }));
  cv.classList.toggle("ghost", pen.includes("gorme"));
  cv.classList.toggle("shiver", pen.includes("titrek"));
  const cat = sab.timed?.type === "kedi" ? sab.timed : null;
  if (cat) document.body.style.setProperty("--walk", sab.total + "ms");
  const sheet = e => ["draw", "tell"].includes(e?.where);
  $("cat").classList.toggle("walk", sheet(cat));
  $("catBoard").classList.toggle("walk", !!cat && !sheet(cat));
  const many = sab.timed?.type === "kediler" ? sab.timed : null;
  herd($("herdPaper"), sheet(many)); herd($("herdBoard"), !!many && !sheet(many));
  pad.half = S?.clue?.id % 2 ? "left" : "right";
  $("half").hidden = !pen.includes("yarim"); $("half").className = "half " + pad.half;
  pad.only = S?.clue?.id % 2 ? 5 : 8;
  $("game").classList.toggle("onecolor", pen.includes("tekrenk")); $("game").style.setProperty("--only", Ops.COLORS[pad.only]);
  mixCards(sab.desk.has("karisik"));
  if (!sab.desk.has("kacankart") && !sab.mixed) cells().forEach(c => { c.style.order = ""; });
  const noted = new Set(mineTimed?.type === "not" ? mineTimed.cards : []);
  cells().forEach((c, i) => c.classList.toggle("noted", noted.has(i)));
  mosaic(sab.desk.has("piksel"));
  cards.forEach((b, i) => { if (S?.cards[i]) writeWord(b.firstChild, S.cards[i].word, +b.dataset.br || 0); });
  // Dondurma: kalem, yazı ve gönderme kapanır, çözülünce kendiliğinden açılır
  $("game").classList.toggle("frozen", sab.timed?.type === "dondur" && (!S?.tabu || isVictim(sab.timed))); $("game").classList.toggle("penless", sab.timed?.type === "kalem");
  if (S && isSpyTurn()) {
    $("wordInput").disabled = !isDrawer(); syncSubmit();
  }
  if (S) syncPen();
  cancelAnimationFrame(sab.frame);
  if (!pen.includes("don") && !pen.includes("kayan")) { cv.style.transform = ""; pad.angle = pad.slide = 0; return; }
  (function spin() {
    const t = Math.min(1, Math.max(0, 1 - (sab.until - Date.now()) / sab.total));
    // Az hareket isteyenlerde kâğıt dönmez, ters durur
    if (pen.includes("don")) { pad.angle = calm.matches ? Math.PI : t * Math.PI * 2; cv.style.transform = `rotate(${pad.angle}rad)`; }
    else { pad.slide = calm.matches ? .25 : .32 * Math.sin(t * Math.PI * 6); cv.style.transform = `translateX(${pad.slide * 100}%)`; }
    if (pad.fx.has("don") || pad.fx.has("kayan")) sab.frame = requestAnimationFrame(spin);
  })();
}
/* Eksik harfler: kartın kendisi değişmez, yalnızca ekrandaki yazı */
/* Ters harfler: her harf kendi yerinde baş aşağı durur */
/* m: hangi boşluklardan satır atlanacağı (fitBoard hesaplar) */
function writeWord(node, word, m = 0) {
  const w = broken(wordText(word), m);
  if (!sab.desk.has("harf")) { node.textContent = w; return; }
  node.replaceChildren(...w.split(/(?=[ \n])/).flatMap((raw, i) => { const part = raw.trim();
    const whole = el("span", "whole"); whole.append(...[...part].map(c => el("i", "flip", c)));
    return i ? [raw[0], whole] : [whole];
  }));
}
/* Kedi sürüsü: her kedi ayrı boyda, ayrı hızda, iki yöne de gider */
function herd(box, on) {
  if (on === !!box.firstChild) return;
  if (!on) return box.replaceChildren();
  for (let i = 0; i < 9; i++) {
    const c = $("cat").cloneNode(true), back = i % 2;
    c.removeAttribute("id"); c.setAttribute("class", "herd-cat" + (back ? " back" : ""));
    c.style.width = 24 + Math.random() * 22 + "%"; c.style.top = (i % 5) * 17 - 4 + Math.random() * 8 + "%";
    c.style.animationDuration = 3.2 + Math.random() * 2.6 + "s"; c.style.animationDelay = i * .22 + "s";
    box.append(c);
  }
}
function wordText(w) { return sab.desk.has("sesli") ? w.replace(/[aeıioöuüâîûAEIİOÖUÜ]/g, "·") : w; }
/* Pikselli ipucu: iri karelerden başlar, yavaş yavaş netleşir */
function mosaic(on) {
  const m = $("mosaic"); clearInterval(sab.pixels); m.hidden = !on; if (!on) return;
  const draw = () => {
    const t = Math.min(1, Math.max(0, 1 - (sab.until - Date.now()) / sab.total)), n = Math.round(9 + 55 * t * t);
    m.width = n; m.height = Math.round(n * .625); m.getContext("2d").drawImage($("canvas"), 0, 0, m.width, m.height);
  };
  draw(); sab.pixels = setInterval(draw, 500);
}
/* Kaçan kart: üstüne gelince ya da dokununca başka bir kartla yer değiştirir */
const cells = () => cards.slice(0, S?.cards.length || 0).map(b => b.parentElement);
let leapt = 0;
const jumped = () => Date.now() - leapt < 450;
function runAway(i, chance) {
  if (!S || !sab.desk.has("kacankart") || jumped() || S.cards[i].revealed || Math.random() > chance) return;
  const all = cells(), j = Math.floor(Math.random() * all.length); if (i === j) return;
  leapt = Date.now();
  all.forEach((c, k) => { if (c.style.order === "") c.style.order = k; });
  slideCells(all, () => { [all[i].style.order, all[j].style.order] = [all[j].style.order, all[i].style.order]; }, 220);
}
function slideCells(all, change, ms) {
  const at = all.map(b => b.getBoundingClientRect()); change(); if (calm.matches) return;
  all.forEach((b, i) => {
    const r = b.getBoundingClientRect(); if (at[i].left === r.left && at[i].top === r.top) return;
    b.animate([{ transform: `translate(${at[i].left - r.left}px,${at[i].top - r.top}px)` }, { transform: "none" }], { duration: ms, easing: "ease-in-out" });
  });
}
/* Karışan kartlar: kartlar yer değiştirir, numaraları değişmez; dokunduğun kart yine doğru karttır */
function mixCards(on) {
  if (on === !!sab.mixed) return;
  sab.mixed = on;
  const all = cells(), order = all.map((_, i) => i).sort(() => Math.random() - .5);
  slideCells(all, () => all.forEach((b, i) => { b.style.order = on ? order[i] : ""; }), 550);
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
  const make = !idle && (s.mine ? attackPanel(s) : s.shield && !isSpyTurn() && shieldPanel(s));
  if (!make) $("game").classList.remove("guard");
  box.hidden = !make; const tabs = !!make && !!s.mine; $("tabs").hidden = !tabs; $("game").classList.toggle("has-tabs", tabs);
  if (!make) { box.dataset.sig = ""; box.replaceChildren(); return; }
  // Aynı görünümü yeniden kurma: parmak basılıyken düğme kaybolmasın
  if (box.dataset.sig === make.sig) return;
  box.dataset.sig = make.sig; box.replaceChildren(...make.build());
}
/* Telefonda sabotaj ve tahta ayrı sekmede */
function setTab(t) { $("game").classList.toggle("tab-board", t === "board"); for (const b of $("tabs").children) b.setAttribute("aria-pressed", b.dataset.tab === t); }
$("tabs").onclick = e => { const b = e.target.closest("button"); if (b) setTab(b.dataset.tab); };
setTab("sab");
function headline(title, text) {
  const head = el("p"); head.append(el("strong", "", title), document.createTextNode(" " + text)); return head;
}
/* Bir güç düğmesi: simge, ad, bedel */
function powerBtn(d, { name = d.name, cost = d.cost, note = "", off = false, cls = "", on }) {
  const b = el("button", "sab-btn " + cls), c = el("span", "cost", cost === null ? "" : cost === 0 ? "bedava" : String(cost)); b.type = "button"; b.disabled = off;
  const label = el("small", "", name); if (note) label.append(el("em", "", note));
  b.append(icon(d.icon, 26), c, label); b.setAttribute("aria-label", `${name}${note ? ", " + note : ""}, ${!cost ? "bedava" : cost + " puan"}`); b.onclick = on; return b;
}
function shieldPanel(s) {
  const purse = s.purse[me().team], up = s.shield.kind, vest = S.chaos?.vests[me().team], sell = S.chaos && vest === null;
  if (!up && !sell && purse < 2) return null;
  return { sig: JSON.stringify(["kalkan", up, s.shield.by, purse, !!s.blocked, vest]), build() {
    const row = el("div", "sab-row"), out = [headline("Takımını koru", up ? `${Sabotage.SHIELD[up].name} ${s.blocked ? "işini yaptı." : `hazır, ${s.shield.by} kurdu. Rakip görmüyor.`}` : "Rakip aldığını görmez, sabotaj gelmezse puan yanar.")];
    if (!up) for (const [kind, d] of Object.entries(Sabotage.SHIELD)) {
      const b = powerBtn(d, { note: kind === "ayna" ? "ilk sabotaj rakibe döner" : "ilk sabotaj boşa gider", off: d.cost > purse, on: () => ask("shield", { kind, clue: S.clue.id }) }); b.dataset.shield = kind; row.append(b);
    }
    if (sell) { const b = powerBtn({ icon: "vest", name: "Can yeleği", cost: Sabotage.VEST }, { note: "siyah kart sizi yakmaz", off: purse < Sabotage.VEST, on: () => acts.vest() }); b.id = "vestBtn"; row.append(b); }
    if (row.children.length) { row.style.setProperty("--n", row.children.length); out.push(row); }
    return out;
  } };
}
function attackPanel(s) {
  const guess = s.stage === "agent", list = Sabotage[s.stage], purse = s.free ? 99 : s.purse[me().team], free = !!s.free || me().perk === "korsan" && me().perkState === "armed";
  const left = Math.min(s.mine.draw, s.teamLeft), ready = s.stage === "draw" && !S.tabu ? Ops.hasInk(drawings[S.clue.id] || []) : Date.now() >= sab.openAt;
  const why = !left ? (s.mine.draw ? s.free ? "Bu turun üç sabotajı da atıldı." : "Takımın bu ipucundaki hakkı bitti." : s.free ? "Sabotajını attın, sonraki turda yenisi gelir." : "Sabotajını attın, sıra takım arkadaşlarında.") : !purse && !free ? S.tabu ? "Kasa boş. Tur bitince dolar." : "Kasa boş. Doğru kart açınca dolar."
    : !ready ? (s.stage === "draw" && !S.tabu ? "Çizmeye başlayınca atabilirsin." : "Birazdan atabilirsin.") : "Birini seç. Kalıcı olanlar " + (guess || S.tabu ? "tur bitene" : "ipucu gelene") + " kadar sürer.";
  const off = !ready, busy = s.busy ? [sab.busyUntil > Date.now(), s.busy[1]] : [!!sab.timed, !!sab.endless], cooling = sab.coolUntil > Date.now(), boss = S.chaos && me().role === "spy", mine = S.chaos?.mine;
  return { sig: JSON.stringify([s.stage, S.clue.id, why, off, busy, purse, free, s.used, s.mine.hand, s.mine.sound, cooling, boss, mine, s.mine.prey, prey]), build() {
    const out = [headline(guess ? (s.free ? "Birini şaşırt" : "Ajanları şaşırt") : s.stage === "tell" ? "Anlatanı sabote et" : s.stage === "word" ? "Şefi sabote et" : "Çizimi sabote et", why)];
    if (s.free && guess && left) out.push(preyRow(s.mine.prey));
    const item = (type, cls = "") => {
      const d = list[type], spent = s.used.includes(type), heavy = d.cost >= Sabotage.HEAVY, cost = s.free ? null : free && !heavy ? 0 : d.cost;
      const b = powerBtn(d, { cost, note: type === "sure" ? "5 saniyesi kalır" : type === "dondur" ? (S.tabu ? "10 saniye" : "20 saniye") : type === "dok" ? "yarısı gider" : d.endless ? "kalıcı" : "", cls: cls + (spent ? " spent" : ""), off: off || spent || cost > purse || busy[d.endless ? 1 : 0], on: () => throwSab(type) });
      b.dataset.sab = type; return b;
    };
    // Hak ya da puan kalmadıysa düğmeler yer kaplamasın
    if (left && (purse || free)) {
      const grid = el("div", "sab-grid"), row = el("div", "sab-row"); s.mine.hand.forEach(t => grid.append(item(t))); out.push(grid);
      if (s.mine.heavy.length) { s.mine.heavy.forEach(t => row.append(item(t, "flat"))); row.style.setProperty("--n", s.mine.heavy.length); out.push(row); }
    }
    if (boss) {
      if (mine !== null) out.push(headline("Bomban kurulu:", `${S.cards[mine].word} kartında. Kendi takımın da açabilir.`));
      else { const b = powerBtn({ icon: "bomb", name: "Bomba koy", cost: Sabotage.BOMB }, { note: "tarafsız karta, açan sıra kaybeder", off: purse < Sabotage.BOMB, cls: "flat wide", on: () => acts.bomb() }); b.id = "bombBtn"; out.push(b); }
    }
    if (guess || s.stage === "tell") {
      const wrap = el("div", "sound-row"), row = el("div", "sounds"); wrap.append(el("small", "", s.mine.sound ? `Ses at, bedava. ${s.mine.sound} hakkın var.` : "Ses hakkın bitti."));
      if (s.mine.sound) for (const [type, d] of Object.entries(Sabotage.sound)) {
        const b = el("button", "sound-btn"); b.append(icon(d.icon, 22), el("span", "", type === "bebek" ? "Bebek" : d.name)); b.type = "button"; b.dataset.sab = type; b.title = d.name; b.setAttribute("aria-label", d.name); b.disabled = cooling;
        b.onclick = () => throwSound(type); row.append(b);
      }
      wrap.append(row); out.push(wrap);
    }
    return out;
  } };
}
/* ---- hedef seçme ---- kart ya da kâğıtta yer isteyen güçler önce seçtirir */
let aim = null;
const aimKey = () => `${S.clue?.id}:${S.phase}:${S.paused}:${!!S.objection}`;
function setAim(a) { aim = a && { n: 1, got: [], ok: () => true, key: aimKey(), ...a }; if (aim) setTab(aim.paper ? "sab" : "board"); else setTab("sab"); if (S.phase === "drawing" && !S.race) setChefTab(aim ? "pick" : "draw"); renderGame(); if (aim) (aim.paper ? $("paper") : $("boardWrap")).scrollIntoView({ block: "nearest" }); }
function aimCard(i) {
  if (S.cards[i].revealed || aim.got.includes(i) || !aim.ok(i, aim.got)) return;
  aim.got.push(i);
  if (aim.got.length < aim.n) return renderGame();
  const { go, got } = aim; setAim(null); go(got);
}
$("paper").addEventListener("pointerdown", e => {
  if (!aim?.paper) return;
  e.preventDefault(); const r = $("paper").getBoundingClientRect(), f = (v, m) => Math.max(0, Math.min(m, Math.round(v * m))), { go } = aim;
  setAim(null); go([f((e.clientX - r.left) / r.width, Ops.W), f((e.clientY - r.top) / r.height, Ops.H)]);
});
function throwSab(type) {
  const d = Sabotage[S.sab.stage][type], clue = S.clue.id, who = S.race && S.sab.stage === "agent" ? preyNow(S.sab.mine.prey) : undefined;
  if (who === null) return toast("Sabotaj atabileceğin kimse kalmadı.");
  const go = async at => { const r = await ask("sabotage", { type, clue, at, who }); if (r.ok && who) toast(`${d.name}, ${S.players.find(p => p.id === who)?.name} adlı oyuncuya gitti.`); };
  if (S.tabu) return ask("sabotage", { type, clue }).then(r => { if (r.ok) toast(`${d.name} rakibe gitti.`); });
  if (!d.pick) return go();
  setAim(d.pick === "paper" ? { paper: true, text: "Kâğıtta lekeyi atacağın yere dokun.", go }
    : { n: d.pick === "card" ? 1 : 3, text: d.pick === "card" ? "Sahte işaret koyacağın kartı seç." : ["Kapatacağın üç kartı seç.", "İki kart daha seç.", "Bir kart daha seç."], go });
}
/* ---- roller ---- */
const ownTurn = () => me().team === S.turn;
function perkReady() {
  const k = me().perk;
  return !S.held && !S.paused && !S.objection && !me().perkState && Roles[k].kind !== "auto" && (["saatci", "temizlikci", "muhafiz"].includes(k) ? ownTurn() : k === "ressam" ? isSpyTurn() : true);
}
const perkSay = () => { const st = me().perkState, k = Roles[me().perk].kind; return st === "used" ? "Kullanıldı" : st === "armed" ? "Hazır" : k === "auto" ? "Otomatik" : k === "arm" ? "Hazırla" : "Kullan"; };
function usePerk() {
  const d = Roles[me().perk], clue = S.clue.id;
  if (d.kind !== "card") return ask("perk", { clue });
  setAim({ text: me().perk === "casus" ? "Rengine bakacağın kartı seç." : "Yoklayacağın kartı seç.", go: ([card]) => ask("perk", { clue, card }) });
}
function renderPerk() {
  const box = $("perk"), k = me().perk, on = !!S.chaos && !!k && !S.held; box.hidden = !on; box.replaceChildren(); if (!on) return;
  const d = Roles[k], t = el("div", "perk-text"), b = btn(perkSay(), "perk", {}, "outline"); b.id = "perkBtn"; b.disabled = !perkReady();
  t.append(el("b", "", d.sen), el("span", "", S.peek ? `${S.cards[S.peek.card].word}: ${{ red: "kırmızı", blue: "mavi", neutral: "tarafsız", assassin: "siyah" }[S.peek.color]}` : d.text));
  const f = el("div", "perk-ic"); f.append(icon(d.icon, 32)); box.append(f, t, b); box.classList.toggle("spent", me().perkState === "used");
}
/* Telefonda alttaki çubukta duran küçük düğme */
function miniPowers() {
  const out = [];
  if (S.chaos && me().perk && perkReady()) { const b = btn("", "perk", {}, "outline mini"); b.append(icon(Roles[me().perk].icon, 20), Roles[me().perk].name); out.push(b); }
  if (S.sab?.shield && shieldPanel(S.sab)) { const b = btn("", "guard", {}, "outline mini guard-btn"); b.append(icon("shield", 20), "Koru"); out.push(b); }
  return out;
}
/* Çizen şefin güçleri */
function renderPowers() {
  const box = $("power"), on = S.chaos && isSpyTurn() && !S.chaos.swaps[me().team]; box.hidden = !on; box.replaceChildren(); if (!on) return;
  const b = powerBtn({ icon: "trade", name: "Takas", cost: Sabotage.SWAP }, { note: "bir kartını tarafsızla değiştir", cls: "flat wide", off: S.sab.purse[me().team] < Sabotage.SWAP || isFrozen(), on: () => acts.swap() }); b.id = "swapBtn"; box.append(b);
}
/* Kaos başında rol kartı: herkes okuyana kadar süre başlamaz */
function renderIntro() {
  const box = $("intro"), k = S?.chaos && me().perk, on = !!S?.intro && S.phase !== "lobby", sig = on ? `${k}:${S.intro.wait}:${S.intro.n}` : ""; box.hidden = !on; if (box.dataset.sig === sig) return; box.dataset.sig = sig; if (!on) return box.replaceChildren();
  const n = S.intro.n, say = el("p", "", S.intro.wait ? "Süre henüz başlamadı." : `${n} kişi daha bekleniyor. Süre henüz başlamadı.`);
  if (!k) return box.replaceChildren(el("h2", "", "Roller okunuyor"), say);
  const d = Roles[k], c = el("div", "perk-card still"); c.append(icon(d.icon, 76), el("strong", "", d.sen), el("p", "", d.text), el("small", "", d.kind === "auto" ? "Kendiliğinden çalışır" : "Oyunda bir kez kullanılır"));
  const b = btn(S.intro.wait ? "Anladım" : "Hazırsın", "roleSeen", {}, "main"); b.disabled = !S.intro.wait; box.replaceChildren(c, b, say); if (S.intro.wait) b.focus({ preventScroll: true });
}
acts.roleSeen = () => ask("roleSeen");
/* Haberler ve oyun başındaki rol kartı */
function news(was) {
  const n = S.notice;
  if (n && was?.phase !== "lobby" && was && n.id !== was.notice?.id && !S.held) {
    sticker(n.icon, n.text); Fx.play(n.kind === "boom" ? "patlama" : n.kind === "shield" ? "shield" : n.kind === "bomb" ? "objection" : "clue");
    if (n.kind === "boom" && !calm.matches) { $("boardWrap").classList.remove("boom"); void $("boardWrap").offsetWidth; $("boardWrap").classList.add("boom"); }
  }
  const k = S.chaos && me().perk;
  if (!k) { news.shown = null; $("perkCard").hidden = true; return; }
  const key = S.cards[0].word + S.cards[1].word + k;
  if (S.intro) { news.shown = key; $("perkCard").hidden = true; return; }
  if (news.shown === key) return;
  const first = news.shown === undefined && S.clues.length; news.shown = key; if (first) return; // sayfa yenilendiyse yeniden gösterme
  const d = Roles[k], c = $("perkCard"); c.replaceChildren(icon(d.icon, 76), el("strong", "", d.sen), el("p", "", d.text), el("small", "", d.kind === "auto" ? "Kendiliğinden çalışır" : "Oyunda bir kez kullanılır"));
  c.hidden = false; c.onclick = () => { c.hidden = true; }; clearTimeout(news.t); news.t = setTimeout(() => { c.hidden = true; }, 6000);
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
function sticker(name, text) {
  const n = el("div", "noise"); n.append(icon(name, 64), el("b", "", text));
  n.style.left = 8 + Math.random() * 34 + "%"; n.style.top = 10 + Math.random() * 55 + "%";
  $("noises").append(n); setTimeout(() => n.remove(), 2200);
}
/* Sesi kapalı olan da görsün diye tahtada bir çıkartma belirir */
socket.on("noise", ({ type, by }) => {
  const d = Sabotage.sound[type];
  if (!d || !S || !["guessing", "telling"].includes(S.phase)) return;
  Fx.play(type); sticker(d.icon, by);
});
