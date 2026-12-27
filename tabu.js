/* Yasak modu. Kelimeli: şefler sırayla, sesli anlatır; yasakları şef ve rakip görür, rakip Yasak düğmesine basar.
   Çizimli: iki şef aynı kelimeyi aynı anda çizer, ilk doğru yazan takım puanı alır.
   Metotlar yalnızca oda Yasak modundayken Room'dakilerin yerine geçer (game.js sonundaki install). */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const Ops = require("./public/ops.js");
const Sabotage = require("./public/sabotage.js");

const GOALS = [10, 15, 20, 30], TIMES = [45, 60, 90];
const PASSES = 3;            // turda pas hakkı
const READY = 30, COUNT = 3; // şefin başlaması için bekleme; çizimlide geri sayım (sn)
const SHOW = { word: 12, draw: 9 };
const HITS = { tell: 3, draw: 2 }; // bir turda takımın atabileceği sabotaj
const KEEP = 24;             // saklanan çizim
const TEAMS = ["red", "blue"], NAME = { red: "Kırmızı", blue: "Mavi" };
const other = t => (t === "red" ? "blue" : "red");

function loadCards(file = path.join(__dirname, "data", "tabu", "kartlar.txt")) {
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#") && l.includes(":")).map(l => {
    const i = l.indexOf(":"); return { word: l.slice(0, i).trim(), ban: l.slice(i + 1).split(",").map(x => x.trim()).filter(Boolean).slice(0, 5) };
  });
}
/* Yazım farkları sayılmasın: harf boyu, Türkçe harfler, boşluk ve işaretler */
const plain = s => String(s).toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "");
/* Tek harf farkı: eksik, fazla, yanlış ya da yer değiştirmiş */
function near(a, b) {
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0; while (a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

module.exports = ({ need, shuffle }) => {
  const base = {}, CARDS = loadCards();
  const crew = (r, t, all) => [...r.players.values()].filter(p => p.team === t && (all || p.connected));
  const chef = (r, t) => { const p = r.players.get(r.tb.chef[t]); return p?.team === t ? p : null; };
  const stage = r => (r.words ? "tell" : "draw");
  const live = r => r.phase === "telling" || r.phase === "drawing";
  const eff = (r, t) => (r.tb.eff[t]?.until > r.now() ? r.tb.eff[t] : null);
  const paper = (r, t) => r.clues.find(c => c.id === r.tb.paper[t]);
  const inkOf = (r, c) => Ops.inkLeft(c.ops, r.inkLimit, c.lost || 0);
  /* Anlatmayı en az yapmış kişi sıradaki şeftir */
  function nextChef(r, t) {
    const list = crew(r, t); if (!list.length) return null;
    const known = list.map(p => r.tb.told[p.id]).filter(x => x !== undefined), low = known.length ? Math.min(...known) : 0;
    const n = p => r.tb.told[p.id] ?? low; // sonradan gelen üst üste anlatmasın
    const min = Math.min(...list.map(n)), p = shuffle(list.filter(x => n(x) === min))[0];
    const last = r.tb.chef[t]; const q = p.id === last && list.length > 1 ? list.filter(x => x.id !== last).sort((a, b) => n(a) - n(b))[0] : p;
    r.tb.told[q.id] = n(q) + 1; r.tb.chef[t] = q.id;
    for (const x of crew(r, t, true)) x.role = x === q ? "spy" : "agent";
    return q;
  }
  function home(r) { for (const p of r.players.values()) if (p.home) { p.role = p.home.role; p.home = null; p.lockedTeam = null; p.sawKey = false; } }
  function take(r, keys) {
    let fresh = keys.filter(k => !r.used.has(k));
    if (!fresh.length) { keys.forEach(k => r.used.delete(k)); fresh = keys; }
    const k = fresh[crypto.randomInt(fresh.length)]; r.used.add(k); return k;
  }
  function draw1(r) {
    if (r.words) { const w = take(r, CARDS.map(c => "tabu:" + c.word)); return CARDS.find(c => "tabu:" + c.word === w); }
    const pool = r.pool(); return { word: pool.get(take(r, [...pool.keys()])), ban: [] };
  }
  const newClue = (r, team) => ({ id: ++r.clueSeq, team, by: chef(r, team)?.name || "", word: null, ops: [], number: null, plus: 0, draft: null, draftPlus: 0, guesses: [], sab: [], fakes: [], lost: 0, shield: null, endless: null });
  /* Yeni tur: kelimelide sıradaki takımın şefi "Başla"ya basar, çizimlide 3 saniye sayılır */
  function round(r) {
    const tb = r.tb; tb.n++; tb.list = []; tb.pass = PASSES; tb.guesses = { red: [], blue: [] }; tb.eff = { red: null, blue: null }; tb.end = { red: null, blue: null }; tb.hits = []; tb.result = null; tb.last = {};
    r.noises.clear(); r.paused = null; r.phase = "ready";
    if (r.words) {
      r.turn = tb.n === 1 ? r.starting : other(r.turn);
      for (const p of r.players.values()) if (p.team) p.role = "agent";
      nextChef(r, r.turn); r.clue = newClue(r, r.turn); tb.card = null; r.setDeadline(READY);
    } else {
      for (const t of TEAMS) nextChef(r, t);
      tb.card = draw1(r); r.turn = null;
      for (const t of TEAMS) { const c = newClue(r, t); r.clues.push(c); tb.paper[t] = c.id; }
      r.clue = paper(r, "red");
      if (r.clues.length > KEEP) r.clues = r.clues.slice(-KEEP);
      r.setDeadline(COUNT);
    }
  }
  function go(r) {
    r.phase = r.words ? "telling" : "drawing"; r.last = null;
    if (r.words) card(r);
    r.sabotageFrom = r.now() + Sabotage.WARMUP; r.setDeadline(r.settings.tabuTime);
  }
  function card(r) { const c = draw1(r); r.tb.card = { ...c, id: ++r.tb.seq }; }
  /* how: iyi, pas, tabu */
  function mark(r, how, by) {
    const tb = r.tb, t = r.turn, c = chef(r, t), pts = how === "iyi" ? 1 : how === "tabu" ? -1 : 0;
    tb.list.push({ word: tb.card.word, how, by: by?.name, id: c?.id, who: by?.id }); tb.pts[t] += pts;
    if (c) { const s = r.rec(c); if (how === "iyi") s.good++; if (how === "tabu") s.wrong++; }
    if (how === "tabu") { r.rec(by).caught++; r.earn(other(t)); }
    card(r);
  }
  function reveal(r, won, by) {
    const tb = r.tb; r.phase = "reveal"; tb.eff = { red: null, blue: null }; tb.end = { red: null, blue: null };
    if (r.words) for (const t of TEAMS) r.earn(t);
    else {
      if (won) { tb.pts[won]++; r.rec(by).good++; const c = chef(r, won); if (c) r.rec(c).told++; r.earn(other(won)); } else for (const t of TEAMS) r.earn(t);
      for (const t of TEAMS) { const c = paper(r, t); if (c) { c.word = tb.card.word; c.number = 1; c.guesses = won === t ? [{ word: tb.card.word, color: t }] : []; } }
    }
    tb.result = { won: won || null, by: by?.name || null, word: r.words ? null : tb.card.word, ms: r.now() - tb.t0 };
    r.setDeadline(SHOW[r.words ? "word" : "draw"]);
  }
  /* Kelimelide iki takım eşit sayıda anlatmadan bitmez; eşitlikte sürer */
  function after(r) {
    const { pts, n } = r.tb, g = r.settings.tabuGoal, top = pts.red > pts.blue ? "red" : "blue";
    if (pts[top] >= g && pts.red !== pts.blue && (!r.words || n % 2 === 0)) return over(r, top);
    round(r);
  }
  function over(r, t, why = "points") { r.tb.result = null; r.finish(t, why, `${NAME[t]} takım ${r.tb.pts[t]}-${r.tb.pts[other(t)]} kazandı.`); }
  function check(r) {
    if (!r.tb || !r.playing) return;
    const empty = TEAMS.find(t => crew(r, t, true).length < 2);
    if (empty) return over(r, other(empty), "few");
    if (r.words && ["ready", "telling"].includes(r.phase) && !chef(r, r.turn)) { r.last = "Anlatan çıktı, sıra geçti."; round(r); }
    else if (!r.words) for (const t of TEAMS) if (["ready", "drawing"].includes(r.phase) && !chef(r, t)) nextChef(r, t);
  }

  const methods = {
    begin() {
      for (const t of TEAMS) need(crew(this, t).length >= 2, `${NAME[t]} takımda en az 2 kişi olmalı.`);
      if (!this.words) need(this.pool().size >= 25, "En az 25 kelime gerekiyor. Daha çok kategori seç ya da zorluğu değiştir.");
      if (this.champion) this.clearSeries();
      home(this); this.reset();
      this.starting = this.lastStart ? other(this.lastStart) : TEAMS[crypto.randomInt(2)]; this.lastStart = this.starting;
      for (const p of this.players.values()) { p.home = { team: p.team, role: p.role }; p.lockedTeam = p.team; p.sawKey = false; p.perk = p.perkState = p.peek = null; }
      this.tb = { pts: { red: 0, blue: 0 }, n: 0, seq: 0, told: {}, chef: { red: null, blue: null }, paper: { red: null, blue: null }, card: null };
      for (const p of this.players.values()) if (p.team) { this.rec(p); this.tb.told[p.id] = 0; }
      round(this);
    },
    start(id) { this.host(id); need(!this.playing, "Oyun zaten sürüyor."); this.begin(); },
    toLobby(id) { this.host(id); home(this); this.tb = null; base.toLobby.call(this, id); },
    shuffleTeams(id) { base.shuffleTeams.call(this, id); },
    seat(id, team, role, byHost) {
      if (this.playing) need(role !== "spy" || team === null, "Yasak modunda şef sırayla değişir.");
      else if (this.phase === "lobby" && team) role = "agent";
      base.seat.call(this, id, team, role, byHost); check(this);
    },
    removePlayer(id) { base.removePlayer.call(this, id); check(this); },
    skip(id) {
      this.host(id); need(this.playing, "Oyun sürmüyor."); this.paused = null;
      if (this.phase === "reveal") return after(this);
      if (this.phase === "ready" && !this.words) return go(this);
      this.tb.t0 ||= this.now(); reveal(this);
    },
    /* Hazır olan şef süreyi başlatır */
    ready(id) { need(this.phase === "ready" && this.words && !this.paused && this.tb.chef[this.turn] === id, "Süreyi sıradaki şef başlatır."); this.tb.t0 = this.now(); go(this); },
    /* Kart numarası eskiyse iki kişi aynı anda basmıştır; ikincisi sessizce boşa gider */
    tell(id, how, n) {
      const p = this.players.get(id); need(this.phase === "telling" && !this.paused && p?.team, "Şu anda yapılamaz.");
      const mine = this.tb.chef[this.turn] === id;
      if (how === "tabu") need(p.team === other(this.turn), "Yasak düğmesine rakip takım basar."); else need(mine, "Bunu anlatan şef yapar.");
      need(["iyi", "pas", "tabu"].includes(how), "Geçersiz seçim.");
      if (n !== this.tb.card.id) return;
      if (how !== "tabu") need(!["dondur"].includes(eff(this, this.turn)?.type), "Donduruldun, çözülmeyi bekle.");
      if (how === "pas") { need(this.tb.end[this.turn]?.type !== "paskilit", "Pas kilitli, bu turda pas geçemezsin."); need(this.tb.pass > 0, "Pas hakkın bitti."); this.tb.pass--; }
      mark(this, how, p);
    },
    /* Oda sahibi yanlış basılan son kelimeyi düzeltir */
    undoTell(id) {
      this.host(id); need(this.words && ["telling", "reveal"].includes(this.phase) && this.tb.list.length, "Geri alınacak kelime yok.");
      const x = this.tb.list.pop(); this.tb.pts[this.turn] -= x.how === "iyi" ? 1 : x.how === "tabu" ? -1 : 0;
      const s = this.stats.get(x.id), c = this.stats.get(x.who);
      if (x.how === "iyi" && s) s.good--; if (x.how === "tabu") { if (s) s.wrong--; if (c) c.caught--; }
      if (x.how === "pas") this.tb.pass++;
      this.last = `“${x.word}” geri alındı.`;
    },
    guess(id, text) {
      const p = this.players.get(id); need(this.phase === "drawing" && !this.paused && p?.team && this.tb.chef[p.team] !== id, "Şu anda tahmin yazamazsın.");
      const t = String(typeof text === "string" ? text : "").replace(/\s+/g, " ").trim().slice(0, 40), a = plain(t), b = plain(this.tb.card.word);
      need(a, "Bir tahmin yaz."); need(this.now() - (this.tb.last[id] ?? -Infinity) >= 300, "Biraz yavaş."); this.tb.last[id] = this.now();
      const g = this.tb.guesses[p.team], ok = a === b, close = !ok && near(a, b);
      g.push({ name: p.name, text: t, near: close, ok }); if (g.length > 30) g.shift();
      if (ok) reveal(this, p.team, p); else this.rec(p).wrong++;
      return { near: close, right: ok };
    },
    canObject() { return false; }, setDraft() {}, submit() { need(false, "Yasak modunda ipucu gönderilmez."); }, mark() { need(false, "Yasak modunda kart yok."); }, reveal() { need(false, "Yasak modunda kart yok."); }, pass() { need(false, "Yasak modunda kart yok."); },
    timeout() {
      if (!this.playing || !this.deadline || this.now() < this.deadline) return false;
      if (this.phase === "reveal") after(this);
      else if (this.phase === "ready") { this.tb.t0 = this.now(); go(this); }
      else reveal(this);
      return true;
    },
    pause(id) {
      this.host(id);
      if (this.paused) return this.resume();
      need(live(this), "Şu anda durdurulamaz.");
      const t = this.now(), left = {};
      for (const k of TEAMS) left[k] = eff(this, k) ? eff(this, k).until - t : 0;
      this.paused = { remaining: this.deadline ? Math.max(0, this.deadline - t) : null, left, at: t, open: Math.max(0, this.sabotageFrom - t) }; this.deadline = null;
    },
    resume() {
      const { remaining, left, at, open } = this.paused, t = this.now(); this.paused = null;
      this.deadline = remaining === null ? null : t + remaining; this.sabotageFrom = t + open; this.tb.t0 += t - at;
      for (const k of TEAMS) if (left[k] && this.tb.eff[k]) this.tb.eff[k].until = t + left[k];
    },

    /* ---- çizim ---- her takımın kendi kâğıdı var */
    draw(id, clueId, m) {
      const p = this.players.get(id), c = p?.team && this.phase === "drawing" && !this.paused && paper(this, p.team);
      if (!m || typeof m !== "object" || !c || c.id !== clueId || this.tb.chef[p.team] !== id || eff(this, p.team)?.type === "dondur") return null;
      delete m.r; const last = c.ops.at(-1);
      if (m.k === "m" && last?.r) return false;
      if (["b", "m", "f"].includes(m.k) && (m.k === "m" ? last?.c : m.c) !== 2 && this.inkLimit && inkOf(this, c) <= 0) return false;
      return Ops.apply(c.ops, m);
    },
    paperOf(id) { const p = this.players.get(id); return this.tb && p?.team ? paper(this, p.team) : null; },
    /* Rakibin kâğıdı tur bitmeden gönderilmez; izleyiciler ikisini de görür */
    maySee(id, clueId) {
      if (!this.tb || !["ready", "drawing"].includes(this.phase) || !Object.values(this.tb.paper).includes(clueId)) return true;
      const p = this.players.get(id); return !p?.team || this.tb.paper[p.team] === clueId;
    },

    /* ---- sabotaj ---- çizimlide iki takım birbirine, kelimelide bekleyen takım anlatana */
    saboteur(id, _phase, clueId) {
      const p = this.players.get(id); need(this.settings.tabuSab, "Bu oyunda sabotaj kapalı.");
      need(live(this) && !this.paused && p?.team && clueId === (this.words ? this.clue.id : this.tb.paper[p.team]), "Şu anda sabotaj yapılamaz.");
      need(this.words ? p.team === other(this.turn) : this.tb.chef[p.team] !== id, this.words ? "Yalnızca rakip takımı sabote edebilirsin." : "Çizerken sabotaj atamazsın.");
      return p;
    },
    usable(where, type) { return where === "tell" ? true : !["kalem", "sure"].includes(type) && (!Sabotage.draw[type].ink || !!this.inkLimit); },
    hand(p) {
      const where = stage(this), list = Sabotage[where], lot = t => crypto.createHash("md5").update(`${this.seed}:${this.tb.n}:${where}:${p.id}:${t}`).digest("hex");
      return Object.keys(list).filter(t => list[t].cost < Sabotage.HEAVY && this.usable(where, t)).sort((a, b) => (lot(a) < lot(b) ? -1 : 1)).slice(0, Sabotage.HAND).sort((a, b) => list[a].cost - list[b].cost);
    },
    sabotage(id, type, clueId) {
      const p = this.saboteur(id, null, clueId), where = stage(this), list = Sabotage[where], foe = other(p.team), tb = this.tb, c = this.words ? null : paper(this, foe);
      need(Object.hasOwn(list, type) && this.usable(where, type), "Böyle bir sabotaj yok."); const d = list[type];
      need(d.cost >= Sabotage.HEAVY || this.hand(p).includes(type), "Bu sabotaj elinde yok.");
      need(this.now() >= this.sabotageFrom, "Biraz başlasın, sonra sabote et.");
      const used = tb.hits.filter(x => x.team === p.team);
      need(!used.some(x => x.id === id), "Bu turda sabotajını attın."); need(used.length < HITS[where], `Bu turda takımın ${HITS[where]} sabotajını attı.`); need(!used.some(x => x.type === type), "Bu sabotaj bu turda kullanıldı.");
      need(d.endless ? !tb.end[foe] : !eff(this, foe), "Bir sabotaj zaten sürüyor.");
      if (type === "sure") need(this.deadline - this.now() > Sabotage.WIPE, "Süresi zaten bitiyor.");
      if (type === "dok") need(inkOf(this, c) > 0, "Mürekkebi zaten bitti.");
      need(this.purse[p.team] >= d.cost, "Kasada yeterli puan yok."); this.purse[p.team] -= d.cost;
      tb.hits.push({ id, type, team: p.team }); this.rec(p).sab++;
      if (d.endless) { tb.end[foe] = { where, type, by: p.name }; return; }
      const until = this.now() + (type === "dondur" ? 10_000 : d.ms || Sabotage.DURATION); tb.eff[foe] = { where, type, by: p.name, until };
      if (type === "sure") this.deadline = until;
      if (type === "dok") c.lost = (c.lost || 0) + inkOf(this, c) / 2;
      if (type === "leke") for (const o of Ops.splat(crypto.randomInt(250, Ops.W - 250), crypto.randomInt(200, Ops.H - 200))) if (c.ops.length < Ops.LIMITS.ops) c.ops.push(o);
    },
    sabotageView(me) {
      if (!this.settings.tabuSab || !this.playing) return null;
      const where = stage(this), on = live(this), seen = this.words ? this.turn : me?.team, e = on && seen ? eff(this, seen) : null, end = on && seen ? this.tb.end[seen] : null;
      const can = on && me?.team && (this.words ? me.team !== this.turn : this.tb.chef[me.team] !== me.id), foe = can && other(me.team), used = can ? this.tb.hits.filter(x => x.team === me.team) : [];
      return {
        effect: e && { where, type: e.type, by: e.by, remaining: e.until - this.now() }, endless: end || null, openIn: on ? Math.max(0, this.sabotageFrom - this.now()) : 0,
        purse: { ...this.purse }, stage: where, used: used.map(x => x.type), teamLeft: HITS[where] - used.length, blocked: null,
        busy: can ? [eff(this, foe) ? eff(this, foe).until - this.now() : 0, !!this.tb.end[foe]] : null,
        mine: can ? { hand: this.hand(me), heavy: Object.keys(Sabotage[where]).filter(t => Sabotage[where][t].cost >= Sabotage.HEAVY && this.usable(where, t)), draw: used.some(x => x.id === me.id) ? 0 : 1, sound: this.words ? Sabotage.SOUNDS - (this.noises.get(me.id)?.count || 0) : 0 } : null
      };
    },
    noise(id, type, clueId) { need(this.words, "Çizimli Yasak'ta ses atılmaz."); return base.noise.call(this, id, type, clueId); },

    view(id) {
      const tb = this.tb, v = base.view.call(this, id); v.deck = CARDS.length; if (!tb) return v;
      const me = this.players.get(id), team = me?.team || null, w = this.words, open = this.phase === "reveal" || this.phase === "over", isChef = team && tb.chef[team] === id;
      const mine = !w && team ? paper(this, team) : null, sees = w ? (this.phase === "telling" && (isChef || team !== this.turn)) : isChef || !team;
      v.cards = []; v.turn = this.phase === "over" ? null : w ? this.turn : team; v.next = undefined; v.guessesLeft = null; v.canPass = false; v.owed = null; v.locked = me ? { team: me.lockedTeam, sawKey: true } : null;
      v.clue = this.phase === "over" ? null : w ? { id: this.clue.id, number: null } : { id: mine ? mine.id : tb.paper.red, number: null };
      v.ink = mine && this.inkLimit && ["ready", "drawing"].includes(this.phase) ? { limit: this.inkLimit, lost: mine.lost || 0 } : null;
      v.clues = this.clues.filter(c => c.number !== null).map(c => ({ id: c.id, team: c.team, by: c.by, word: null, said: c.word, number: 1, plus: 0, guesses: c.guesses, invalid: false }));
      v.tabu = {
        pts: tb.pts, n: tb.n, chef: tb.chef, pass: tb.pass, list: w ? tb.list.map(({ word, how, by }) => ({ word, how, by })) : [], paper: !team || open ? tb.paper : null,
        card: tb.card && (w ? sees : sees || open) && !(this.paused && w) ? { id: tb.card.id, word: tb.card.word, ban: tb.card.ban } : w && tb.card && this.phase === "telling" ? { id: tb.card.id } : null,
        guesses: !w && team ? tb.guesses[team] : [], result: open ? tb.result : null, total: tb.pts
      };
      return v;
    },
    drawings(id) {
      const out = base.drawings.call(this); if (id === undefined) return out;
      for (const k of Object.keys(out)) if (!this.maySee(id, +k)) delete out[k];
      return out;
    },
    save() { const s = base.save.call(this), t = this.now(); return { ...s, tb: this.tb && { ...this.tb, eff: { red: null, blue: null }, last: {}, t0: this.tb.t0 ? t - this.tb.t0 : 0 } }; },
    load(d) {
      base.load.call(this, d); this.tb = d.tb || null;
      if (this.tb) { this.tb.t0 = this.now() - (this.tb.t0 || 0); if (!this.words && this.playing) this.clue = paper(this, "red") || this.clue; if (this.paused) this.paused.at = this.now(); if (this.phase === "ready" && !this.words) this.setDeadline(COUNT); }
    }
  };
  function install(proto) {
    for (const [k, fn] of Object.entries(methods)) {
      base[k] = proto[k];
      proto[k] = k === "load" ? function (d) { return (d.settings?.tabu ? fn : base.load).call(this, d); }
        : function (...a) { return this.tabu ? fn.apply(this, a) : base[k] ? base[k].apply(this, a) : k === "maySee" ? true : k === "paperOf" ? this.clue : need(false, "Bu yalnızca Yasak modunda var."); };
    }
  }
  return { install, GOALS, TIMES, CARDS };
};
Object.assign(module.exports, { loadCards, plain, near });
