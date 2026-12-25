/* Oyun kuralları. Ağdan bağımsızdır; server.js yalnızca buradaki metotları çağırır. */
const crypto = require("crypto");
const Ops = require("./public/ops.js");
const Sabotage = require("./public/sabotage.js");
const { parseCustom, norm, loadHard } = require("./words.js");

const TEAMS = ["red", "blue"];
const TEAM_NAME = { red: "Kırmızı", blue: "Mavi" };
const COLOR_NAME = { red: "kırmızı", blue: "mavi", neutral: "tarafsız", assassin: "suikastçı" };
const UNLIMITED = -1;
const TIMES = { draw: [60, 90, 120, 180, 0], guess: [60, 90, 120, 180, 0] };
const BONUS = [0, 10, 15, 30];
const SERIES = [1, 3, 5, 7];
const LEVELS = ["easy", "mixed", "hard"];
const OBJECTION_TIME = 20;
const SEAT_HOLD = 300_000; // kopan şefin yeri bu süre başkasına verilmez
const HARD = loadHard();
const MAX_PLAYERS = 30;
const other = t => (t === "red" ? "blue" : "red");

class Rule extends Error {}
const need = (ok, msg) => { if (!ok) throw new Rule(msg); };

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class Room {
  constructor(code, categories, now = Date.now) {
    this.code = code;
    this.categories = categories;
    this.now = now;
    this.players = new Map();
    this.hostId = null;
    this.settings = { drawTime: 90, guessTime: 120, bonus: 15, level: "mixed", clue: "draw", sabotage: true, series: 1, rotate: true, categories: categories.map(c => c.id), custom: [] };
    this.phase = "lobby"; // lobby | drawing | guessing | over
    this.used = new Set();
    this.score = { red: 0, blue: 0 }; this.champion = null; // seriyi alan takım
    this.total = new Map(); // seri boyunca istatistikler
    this.games = 0; this.lastStart = null;
    this.rev = 0;            // her yayında artar; kayıtların hangisi yeni, buradan anlaşılır
    this.missing = new Set(); // yeniden başlatma sonrası çizimi henüz gelmemiş ipuçları
    this.clueSeq = 0;
    this.reset();
  }
  reset() {
    this.cards = []; this.turn = null; this.starting = null; this.clue = null; this.clues = [];
    this.deadline = null; this.winner = null; this.reason = null; this.marks = new Map(); this.last = null; this.objection = null; this.paused = null;
    this.effect = null; this.noises = new Map(); this.purse = { red: Sabotage.START, blue: Sabotage.START };
    this.pending = { red: [], blue: [] }; // aynadan dönen, sırasını bekleyen efektler
    this.stats = new Map();
  }

  /* ---- oyuncular ---- */
  addPlayer(name) {
    need(this.players.size < MAX_PLAYERS, "Oda dolu.");
    const base = String(name || "").replace(/\s+/g, " ").trim().slice(0, 16) || "Oyuncu";
    const taken = new Set([...this.players.values()].map(p => norm(p.name)));
    let final = base;
    for (let i = 2; taken.has(norm(final)); i++) final = `${base} ${i}`;
    const p = {
      id: crypto.randomBytes(4).toString("hex"), token: crypto.randomBytes(16).toString("hex"),
      name: final, team: null, role: "agent", connected: true, lockedTeam: null, sawKey: false, spied: 0, spiedAt: 0
    };
    this.players.set(p.id, p);
    if (!this.hostId) this.hostId = p.id;
    return p;
  }
  byToken(token) { return token ? [...this.players.values()].find(p => p.token === token) : undefined; }
  removePlayer(id) {
    this.players.delete(id); this.marks.delete(id);
    if (this.hostId === id) { this.hostId = null; this.passHost(); }
  }
  passHost() {
    const cur = this.players.get(this.hostId);
    if (cur && cur.connected) return;
    const next = [...this.players.values()].find(p => p.connected);
    if (next) this.hostId = next.id;
  }
  spy(team) { return [...this.players.values()].find(p => p.team === team && p.role === "spy"); }
  agents(team) { return [...this.players.values()].filter(p => p.team === team && p.role === "agent"); }
  get words() { return this.settings.clue === "word"; } // ipucu çizilmez, tek kelime yazılır
  get playing() { return this.phase === "drawing" || this.phase === "guessing"; }

  /* Oda sahibi başkasına rol verir. Saklanan şef koltuğunu da başkasına verebilir; lobide şefler yer değiştirir. */
  assign(hostId, id, team, role) {
    this.host(hostId);
    this.seat(id, team, role, true);
  }
  seat(id, team, role, byHost = false) {
    const p = this.players.get(id);
    need(p, "Oyuncu bulunamadı.");
    if (team === null) {
      p.team = null; p.role = "agent"; this.marks.delete(id);
      return;
    }
    need(TEAMS.includes(team) && ["spy", "agent"].includes(role), "Geçersiz seçim.");
    if (this.playing) {
      need(!p.lockedTeam || p.lockedTeam === team, "Oyun sürerken takım değiştiremezsin.");
      need(!(p.sawKey && role === "agent"), "Anahtarı gördüğün için bu oyunda ajan olamazsın.");
    }
    if (role === "spy") {
      const cur = this.spy(team);
      if (cur && cur.id !== id) {
        const swap = byHost && !this.playing;
        need(swap || !cur.connected, `${TEAM_NAME[team]} takımın şefi zaten ${cur.name}.`);
        need(byHost || !this.holdLeft(cur), `${cur.name} bağlantısını kaybetti, yeri 5 dakika saklanıyor. Oda sahibi başkasını şef yapabilir.`);
        if (swap) { cur.team = p.team || team; cur.role = p.role === "spy" && p.team ? "spy" : "agent"; } else { cur.team = null; cur.role = "agent"; }
      }
    }
    p.team = team; p.role = role; this.marks.delete(id);
    if (this.playing) { p.lockedTeam = team; if (role === "spy") p.sawKey = true; }
  }

  holdLeft(p) { return p.connected ? 0 : Math.max(0, (p.goneAt ?? -Infinity) + SEAT_HOLD - this.now()); }

  /* ---- oda sahibi ---- */
  host(id) { need(id === this.hostId, "Bunu yalnızca oda sahibi yapabilir."); }
  configure(id, s) {
    this.host(id);
    need(!this.playing, "Ayarlar oyun sürerken değişmez.");
    const n = { ...this.settings };
    if (TIMES.draw.includes(s.drawTime)) n.drawTime = s.drawTime;
    if (TIMES.guess.includes(s.guessTime)) n.guessTime = s.guessTime;
    if (BONUS.includes(s.bonus)) n.bonus = s.bonus;
    if (LEVELS.includes(s.level)) n.level = s.level;
    if (typeof s.rotate === "boolean") n.rotate = s.rotate;
    if (SERIES.includes(s.series) && s.series !== n.series) { n.series = s.series; this.clearSeries(); }
    if (["draw", "word"].includes(s.clue)) n.clue = s.clue;
    if (typeof s.sabotage === "boolean") n.sabotage = s.sabotage;
    if (Array.isArray(s.categories)) n.categories = this.categories.map(c => c.id).filter(c => s.categories.includes(c));
    if (typeof s.custom === "string") n.custom = parseCustom(s.custom);
    this.settings = n;
  }
  pool() {
    const m = new Map();
    for (const c of this.categories) if (this.settings.categories.includes(c.id)) for (const w of c.words) {
      if (this.settings.level === "mixed" || HARD.has(norm(w)) === (this.settings.level === "hard")) m.set(norm(w), w);
    }
    for (const w of this.settings.custom) m.set(norm(w), w);
    return m;
  }
  /* Rastgele, dengeli takımlar. Şefliği en az yapmış iki kişi şef olur. */
  shuffleTeams(id) {
    this.host(id);
    need(!this.playing, "Takımlar oyun sürerken karıştırılmaz.");
    const people = shuffle([...this.players.values()].filter(p => p.connected));
    need(people.length >= 4, "Karıştırmak için en az 4 kişi gerekiyor.");
    people.sort((a, b) => a.spied - b.spied); // kararlı sıralama: eşitler rastgele kalır
    const first = crypto.randomInt(2), rest = shuffle(people.slice(2));
    for (const p of this.players.values()) { p.team = null; p.role = "agent"; }
    [...people.slice(0, 2), ...rest].forEach((p, i) => { p.team = TEAMS[(i + first) % 2]; p.role = i < 2 ? "spy" : "agent"; });
    if (this.settings.series > 1) this.clearSeries(); // takımlar değişti, eski skor anlamsız
  }
  /* Sıradaki şef: takımda şefliği en az, eşitse en eski yapmış kişi */
  nextSpy(team) {
    const cur = this.spy(team);
    return this.agents(team).filter(p => p.connected).sort((a, b) => a.spied - b.spied || a.spiedAt - b.spiedAt)[0] || cur;
  }
  rotateSpies() {
    for (const t of TEAMS) {
      const cur = this.spy(t), next = this.nextSpy(t);
      if (!next || next === cur) continue;
      if (cur) cur.role = "agent";
      next.role = "spy";
    }
  }
  clearSeries() { this.score = { red: 0, blue: 0 }; this.champion = null; this.total = new Map(); this.games = 0; this.lastStart = null; }
  start(id) {
    this.host(id);
    need(!this.playing, "Oyun zaten sürüyor.");
    if (this.phase === "over" && this.settings.rotate) {
      const before = [...this.players.values()].map(p => [p, p.role]);
      this.rotateSpies();
      try { this.begin(); } catch (e) { for (const [p, r] of before) p.role = r; throw e; }
    } else this.begin();
  }
  begin() {
    for (const t of TEAMS) {
      need(this.spy(t)?.connected, `${TEAM_NAME[t]} takımın bir şefi olmalı.`);
      need(this.agents(t).some(p => p.connected), `${TEAM_NAME[t]} takımda en az bir ajan olmalı.`);
    }
    const pool = this.pool();
    need(pool.size >= 25, "En az 25 kelime gerekiyor. Daha çok kategori seç ya da zorluğu değiştir.");
    let fresh = [...pool.keys()].filter(k => !this.used.has(k));
    if (fresh.length < 25) { this.used.clear(); fresh = [...pool.keys()]; }
    const picked = shuffle(fresh).slice(0, 25);
    picked.forEach(k => this.used.add(k));
    if (this.champion) this.clearSeries(); // yeni seri
    this.reset();
    // Seride 9 kartla başlayan takım her oyunda değişir
    this.starting = this.settings.series > 1 && this.lastStart ? other(this.lastStart) : TEAMS[crypto.randomInt(2)];
    this.lastStart = this.starting;
    const key = shuffle([...Array(9).fill(this.starting), ...Array(8).fill(other(this.starting)), ...Array(7).fill("neutral"), "assassin"]);
    this.cards = picked.map((k, i) => ({ word: pool.get(k), color: key[i], revealed: false }));
    for (const p of this.players.values()) { p.lockedTeam = p.team; p.sawKey = p.role === "spy" && !!p.team; if (p.sawKey) { p.spied++; p.spiedAt = this.now(); } }
    this.beginTurn(this.starting);
  }
  toLobby(id) {
    this.host(id); this.phase = "lobby"; this.reset();
    for (const p of [...this.players.values()]) if (!p.connected && !this.holdLeft(p)) this.removePlayer(p.id); // sayfasını yenileyen silinmesin
  }
  skip(id) {
    this.host(id); need(this.playing, "Oyun sürmüyor.");
    this.endTurn("Oda sahibi sırayı geçti.");
  }

  resetScore(id) { this.host(id); this.clearSeries(); }

  /* ---- istatistik ---- */
  rec(p) {
    if (!this.stats.has(p.id)) this.stats.set(p.id, { id: p.id, name: p.name, team: p.team, good: 0, wrong: 0, streak: 0, best: 0, sab: 0 });
    return this.stats.get(p.id);
  }
  mergeStats() {
    for (const s of this.stats.values()) {
      const t = this.total.get(s.id);
      if (!t) { this.total.set(s.id, { ...s }); continue; }
      for (const k of Object.keys(s)) if (typeof s[k] === "number") t[k] = k === "best" ? Math.max(t[k], s[k]) : t[k] + s[k];
      t.name = s.name; t.team = s.team;
    }
  }

  /* ---- durdurma ---- süre, çizim, tahmin ve sabotaj birlikte donar */
  pause(id) {
    this.host(id);
    if (this.paused) return this.resume();
    need(this.playing && !this.objection, "Şu anda durdurulamaz.");
    const e = this.liveEffect;
    this.paused = {
      remaining: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      effect: e && { ...e, left: e.until - this.now() }, open: Math.max(0, this.sabotageFrom - this.now())
    };
    this.deadline = null; this.effect = null;
  }
  resume() {
    const { remaining, effect, open } = this.paused;
    this.paused = null;
    this.deadline = remaining === null ? null : this.now() + remaining;
    if (effect) this.effect = { where: effect.where, type: effect.type, by: effect.by, until: this.now() + effect.left };
    this.sabotageFrom = this.now() + open;
  }

  /* ---- itiraz ----
     Rakip şef, çizimde harf ya da rakam görürse ipucu başına bir kez itiraz eder. Süre durur.
     Çizen şef kabul ederse ya da süresinde yanıt vermezse sıra geçer; reddederse oyun sürer. */
  canObject(id) {
    const p = this.players.get(id);
    return this.playing && !this.paused && !this.objection && !this.clue.objected && !!p && p.role === "spy" && p.team === other(this.turn);
  }
  object(id) {
    need(this.canObject(id), "Şu anda itiraz edemezsin.");
    need(this.words ? this.phase === "guessing" : Ops.hasInk(this.clue.ops), "Henüz ipucu yok.");
    this.clue.objected = true;
    this.objection = { by: this.players.get(id).name, paused: this.deadline ? Math.max(0, this.deadline - this.now()) : null };
    this.marks.clear(); this.effect = null;
    this.setDeadline(OBJECTION_TIME);
  }
  answer(id, accept) {
    const p = this.players.get(id);
    need(this.objection && p && p.team === this.turn && p.role === "spy", "İtirazı yalnızca çizen şef yanıtlar.");
    if (accept === true) return this.uphold("İtiraz kabul edildi, sıra geçti.");
    const { paused } = this.objection;
    this.objection = null;
    this.deadline = paused === null ? null : this.now() + Math.max(paused, 5000);
    this.last = `${p.name} itirazı reddetti, oyun sürüyor.`;
  }
  uphold(text) { this.clue.invalid = true; this.endTurn(text); }

  /* ---- sabotaj ----
     Sırası olmayan takım, rakip çizerken kalemi bozar; rakip düşünürken ses atar.
     Efektler takımın ortak kasasından ödenir; kasa oynayarak dolar. Sesler bedavadır, hakkı kişiseldir. */
  earn(team, n = 1) { this.purse[team] = Math.min(Sabotage.CAP, this.purse[team] + n); }
  saboteur(id, phase, clueId) {
    const p = this.players.get(id);
    need(this.settings.sabotage, "Bu oyunda sabotaj kapalı.");
    need((phase ? this.phase === phase : this.playing) && !this.paused && !this.objection && clueId === this.clue.id, "Şu anda sabotaj yapılamaz.");
    need(p && p.team === other(this.turn), "Yalnızca rakip takımı sabote edebilirsin.");
    return p;
  }
  get endless() { const e = this.clue?.endless; return e && this.playing && e.where === this.stage ? e : null; }
  get frozen() { return this.liveEffect?.type === "dondur"; } // ipucu veren şef hiçbir şey yapamaz, süre işler
  get liveEffect() { return this.effect && this.effect.until > this.now() ? this.effect : null; }
  /* Şu anki aşamada geçerli efekt listesi */
  get stage() { return this.phase === "guessing" ? "agent" : this.words ? "word" : "draw"; }
  get stageSab() { return this.clue.sab.filter(x => x.where === this.stage); }
  get stageCap() { return this.stage === "agent" ? Sabotage.PER_GUESS : Sabotage.PER_CLUE; }
  drawShare(p) { return Sabotage.PER_PLAYER - this.stageSab.filter(x => x.id === p.id).length; }
  /* Efekti başlatır. extra: aynadan dönen efekt tur başında duyuruyla çakışmasın diye uzar. */
  launch(where, type, by, extra = 0) {
    if (Sabotage[where][type].endless) { this.clue.endless = { where, type, by }; return; }
    const wipe = type === "sure", until = this.now() + (wipe ? Sabotage.WIPE : type === "dondur" ? Sabotage.FREEZE : Sabotage.DURATION) + extra;
    this.effect = { where, type, by, until };
    if (wipe) this.deadline = Math.min(this.deadline ?? Infinity, until); // süre sınırsızsa da geçerli
  }
  /* Aynadan dönen efektin sırası geldiyse başlat */
  bounce(where, extra) {
    const list = this.pending[this.turn], i = list.findIndex(x => x.where === where);
    if (i < 0) return;
    const [x] = list.splice(i, 1);
    this.launch(where, x.type, x.by, extra);
  }
  /* ---- kalkan ----
     Sırası olan takım, bu ipucunda gelecek ilk efekte karşı önceden kurar. Rakip tetikleyene kadar
     görmez. Kalkan efekti yok eder, ayna rakibin sıradaki turuna geri yollar. Tetiklenmezse yanar. */
  raise(id, kind, clueId) {
    const p = this.players.get(id);
    need(this.settings.sabotage, "Bu oyunda sabotaj kapalı.");
    need(this.playing && !this.paused && !this.objection && clueId === this.clue.id && p && p.team === this.turn, "Kalkanı yalnızca sırası olan takım kurar.");
    need(Object.hasOwn(Sabotage.SHIELD, kind), "Böyle bir kalkan yok.");
    need(!this.clue.shield, "Bu ipucunda kalkanınızı kurdunuz.");
    const { cost } = Sabotage.SHIELD[kind];
    need(this.purse[p.team] >= cost, "Kasada yeterli puan yok.");
    this.purse[p.team] -= cost;
    this.clue.shield = { kind, by: p.name, cost, against: null };
  }
  sabotage(id, type, clueId) {
    const p = this.saboteur(id, null, clueId), where = this.stage, list = Sabotage[where];
    need(Object.hasOwn(list, type), "Böyle bir sabotaj yok.");
    if (where !== "draw") need(this.now() >= this.sabotageFrom, "Biraz düşünsün, sonra sabote et.");
    else need(Ops.hasInk(this.clue.ops), "Çizmeye başlasın, sonra sabote et.");
    if (list[type].endless) need(!this.endless, "Bu aşamada zaten bir süresiz sabotaj var.");
    else need(!this.liveEffect, "Bir sabotaj zaten sürüyor.");
    need(this.stageSab.length < this.stageCap, where === "agent" ? "Düşünürken en çok iki efekt atılır." : "Bu ipucuna en çok üç efekt atılır.");
    need(this.drawShare(p) > 0, "Bu ipucuna efektini attın.");
    need(!this.stageSab.some(x => x.type === type), "Bu sabotaj bu ipucunda kullanıldı.");
    if (type === "sure") need(!this.deadline || this.deadline - this.now() > Sabotage.WIPE, "Süresi zaten bitiyor.");
    need(this.purse[p.team] >= list[type].cost, "Kasada yeterli puan yok.");
    this.purse[p.team] -= list[type].cost;
    this.clue.sab.push({ id, type, where });
    this.rec(p).sab++;
    const sh = this.clue.shield;
    if (!sh || sh.against) return this.launch(where, type, p.name);
    sh.against = { by: p.name, type, where };
    if (sh.kind === "ayna") this.pending[p.team] = [...this.pending[p.team].filter(x => x.where !== where), { where, type, by: sh.by }];
  }
  noise(id, type, clueId) {
    const p = this.saboteur(id, "guessing", clueId), t = this.now();
    need(Object.hasOwn(Sabotage.sound, type), "Böyle bir ses yok.");
    const n = this.noises.get(id) || { count: 0, at: -Infinity };
    need(n.count < Sabotage.SOUNDS, "Ses hakkın bitti.");
    need(t - n.at >= Sabotage.SOUND_GAP - 200, "Biraz bekle.");
    need(![...this.noises].some(([pid, x]) => t - x.at < Sabotage.TEAM_GAP && this.players.get(pid)?.team === p.team), "Takım arkadaşın az önce ses attı, biraz bekle.");
    this.noises.set(id, { count: n.count + 1, at: t });
    return { type, by: p.name, left: Sabotage.SOUNDS - n.count - 1 };
  }
  sabotageView(me) {
    if (!this.settings.sabotage || !this.playing) return null;
    const e = this.liveEffect, sab = this.stageSab, sh = this.clue.shield, own = me?.team === this.turn;
    const purse = { ...this.purse }, end = this.endless;
    if (sh && !sh.against && !own) purse[this.turn] += sh.cost; // kurulu kalkan kasadan da belli olmasın
    return {
      effect: e && { where: e.where, type: e.type, by: e.by, remaining: e.until - this.now() },
      endless: end && { where: end.where, type: end.type, by: end.by },
      openIn: this.stage !== "draw" ? Math.max(0, this.sabotageFrom - this.now()) : 0,
      purse, stage: this.stage, used: sab.map(x => x.type), teamLeft: this.stageCap - sab.length,
      blocked: sh?.against ? { kind: sh.kind, by: sh.by, ...{ foe: sh.against.by, type: sh.against.type, where: sh.against.where } } : null,
      shield: own ? (sh ? { kind: sh.kind, by: sh.by } : { kind: null }) : undefined,
      mine: me?.team === other(this.turn) ? { draw: Math.max(0, this.drawShare(me)), sound: Sabotage.SOUNDS - (this.noises.get(me.id)?.count || 0) } : null
    };
  }

  /* ---- tur ---- */
  beginTurn(team) {
    this.turn = team; this.phase = "drawing"; this.marks.clear();
    this.clue = { id: ++this.clueSeq, team, by: this.spy(team)?.name || "", word: null, ops: [], number: null, plus: 0, draft: null, draftPlus: 0, guesses: [], sab: [], shield: null, endless: null };
    this.effect = null; this.noises.clear(); this.sabotageFrom = this.now() + Sabotage.WARMUP;
    if (this.left(team) - this.left(other(team)) >= Sabotage.BEHIND) this.earn(team); // geride kalana destek
    this.setDeadline(this.settings.drawTime);
    if (this.words) this.bounce("word", 4000);
  }
  setDeadline(sec) { this.deadline = sec ? this.now() + sec * 1000 : null; }
  endTurn(text) {
    if (this.clue.number === null) this.clues = this.clues.filter(c => c !== this.clue);
    this.last = text; this.objection = null; this.paused = null;
    this.beginTurn(other(this.turn));
  }
  drawer(id) {
    const p = this.players.get(id);
    return this.phase === "drawing" && !this.paused && !this.objection && p && p.team === this.turn && p.role === "spy" ? p : null;
  }
  draw(id, clueId, m) {
    if (this.frozen || this.words || !this.drawer(id) || clueId !== this.clue.id) return null; // geç kalmış çizgi: sessizce yok say
    const ok = Ops.apply(this.clue.ops, m);
    if (ok && Ops.hasInk(this.clue.ops)) this.bounce("draw", 0);
    return ok;
  }
  setDraft(id, n, plus = 0) {
    if (this.frozen || !this.drawer(id) || !validNumber(n)) return;
    this.clue.draft = n; this.clue.draftPlus = this.validPlus(n, plus) ? plus : 0;
  }
  /* +N: önceki ipuçlarından bilinememiş kartlar. Takımın daha önce ipucu vermiş olması gerekir. */
  get canPlus() { return this.clues.some(c => c !== this.clue && c.team === this.turn && !c.invalid); }
  validPlus(n, plus) { return plus === 0 || (Number.isInteger(plus) && plus > 0 && plus <= 9 && n > 0 && this.canPlus && plus <= this.left(this.turn)); }
  owed() {
    let o = 0;
    for (const c of this.clues) if (c !== this.clue && c.team === this.turn && !c.invalid && c.number > 0) o = Math.max(0, o + c.number - c.guesses.filter(g => g.color === c.team).length);
    return Math.min(o, this.left(this.turn));
  }
  /* Klasik kural: tek kelime, tahtadaki kapalı bir kelime ya da onun ekli hali olamaz */
  checkWord(text) {
    const w = String(typeof text === "string" ? text : "").trim();
    need(w, "Önce bir ipucu yaz.");
    need(w.length <= 24 && /^\p{L}[\p{L}\p{M}'’-]*$/u.test(w), "Tek kelime yaz: boşluk ve rakam olmaz.");
    const k = norm(w), hit = this.cards.find(c => !c.revealed && norm(c.word).split(/\s+/).concat(norm(c.word)).some(b =>
      b === k || (Math.min(b.length, k.length) >= 4 && (k.startsWith(b) || b.startsWith(k)))));
    need(!hit, `“${hit?.word}” tahtada duruyor, onu ya da ekli halini kullanamazsın.`);
    return w;
  }
  submit(id, n, text, plus = 0) {
    const p = this.drawer(id);
    need(p, "Şu anda ipucu veremezsin.");
    need(!this.frozen, "Donduruldun, çözülmeyi bekle.");
    need(validNumber(n), "Önce kaç kart olduğunu seç.");
    need(this.validPlus(n, plus), !this.canPlus ? "Önceki bir ipucunuz yokken +N verilmez." : "Bu +N verilemez.");
    if (this.words) this.clue.word = this.checkWord(text);
    else need(Ops.hasInk(this.clue.ops), "Önce bir şey çiz.");
    this.publish(n, plus);
  }
  publish(n, plus = 0) {
    this.clue.number = n; this.clue.plus = plus;
    this.clue.by = this.spy(this.turn)?.name || this.clue.by;
    this.clues.push(this.clue);
    this.phase = "guessing"; this.effect = null;
    this.sabotageFrom = this.now() + Sabotage.WARMUP;
    this.bounce("agent", 2000);
    this.last = null;
    this.setDeadline(this.settings.guessTime);
  }
  get clueSize() { return this.clue.number + (this.clue.plus || 0); }
  guessesLeft() {
    if (this.phase !== "guessing") return null;
    return this.clue.number > 0 ? this.clueSize + 1 - this.clue.guesses.length : UNLIMITED;
  }
  guesser(id) {
    const p = this.players.get(id);
    need(!this.paused, "Oyun durduruldu.");
    need(!this.objection, "İtiraz yanıtlanıyor, biraz bekle.");
    need(this.phase === "guessing" && p && p.team === this.turn && p.role === "agent", "Şu anda tahmin sırası sende değil.");
    return p;
  }
  mark(id, card) {
    this.guesser(id);
    need(Number.isInteger(card) && this.cards[card] && !this.cards[card].revealed, "Bu kart zaten açık.");
    const mine = this.marks.get(id) || new Set();
    if (!mine.delete(card)) mine.add(card);
    this.marks.set(id, mine);
  }
  reveal(id, index, clueId) {
    const p = this.guesser(id);
    need(clueId === this.clue.id, "Tur değişti.");
    const card = Number.isInteger(index) ? this.cards[index] : null;
    need(card && !card.revealed, "Bu kart zaten açık.");
    card.revealed = true;
    for (const set of this.marks.values()) set.delete(index);
    this.clue.guesses.push({ word: card.word, color: card.color });
    const s = this.rec(p);
    if (card.color === this.turn) { s.good++; s.best = Math.max(s.best, ++s.streak); }
    else { s.wrong++; s.streak = 0; }
    const said = `${p.name}, “${card.word}” kartını açtı: ${COLOR_NAME[card.color]}.`;
    if (card.color === "assassin") return this.finish(other(this.turn), "assassin", said);
    for (const t of [this.turn, other(this.turn)]) if (!this.left(t)) return this.finish(t, "words", said);
    if (card.color !== this.turn) { this.earn(other(this.turn)); return this.endTurn(said); }
    this.earn(this.turn);
    if (this.clue.number > 0 && this.clue.guesses.length === this.clueSize) this.earn(this.turn); // sayının tamamı bilindi
    if (this.guessesLeft() === 0) return this.endTurn(`${said} Tahmin hakkı bitti.`);
    if (this.deadline && this.settings.bonus) {
      this.deadline += this.settings.bonus * 1000;
      this.last = `${said} +${this.settings.bonus} saniye.`;
    } else this.last = said;
  }
  pass(id) {
    const p = this.guesser(id);
    need(this.clue.guesses.length > 0, "En az bir kart açmalısın.");
    this.endTurn(`${p.name} tahmini bitirdi.`);
  }
  /* Süre dolduğunda sunucu çağırır. */
  timeout() {
    if (!this.playing || !this.deadline || this.now() < this.deadline) return false;
    if (this.objection) this.uphold("İtiraz yanıtlanmadı, sıra geçti.");
    else if (this.phase === "guessing") this.endTurn("Tahmin süresi doldu.");
    else if (Ops.hasInk(this.clue.ops)) { this.publish(this.clue.draft ?? 1, this.clue.draftPlus); this.last = "Çizim süresi doldu, ipucu gönderildi."; }
    else this.endTurn(this.words ? "Süre doldu, ipucu verilmedi." : "Süre doldu, çizim yapılmadı.");
    return true;
  }
  finish(winner, reason, text) {
    this.phase = "over"; this.winner = winner; this.reason = reason; this.last = text; this.score[winner]++;
    this.games++; this.mergeStats();
    const n = this.settings.series;
    if (n > 1 && this.score[winner] > n / 2) this.champion = winner;
    this.deadline = null; this.marks.clear(); this.effect = null;
  }
  left(team) { return this.cards.filter(c => c.color === team && !c.revealed).length; }

  /* Bir oyuncunun görmeye hakkı olan her şey. Gizli renkler yalnızca şeflere gider. */
  view(id) {
    const me = this.players.get(id);
    const key = this.phase === "over" || (this.playing && me?.team && me.role === "spy");
    const drawing = this.phase === "drawing";
    return {
      code: this.code, me: id, hostId: this.hostId, phase: this.phase, turn: this.turn, starting: this.starting,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, role: p.role, connected: p.connected, hold: this.holdLeft(p) || undefined })),
      locked: me && this.playing ? { team: me.lockedTeam, sawKey: me.sawKey } : null,
      settings: this.settings, poolSize: this.phase === "lobby" ? this.pool().size : undefined,
      cards: this.cards.map(c => ({ word: c.word, revealed: c.revealed, color: c.revealed || key ? c.color : null })),
      left: { red: this.left("red"), blue: this.left("blue") },
      marks: [...this.marks].flatMap(([pid, set]) => [...set].map(card => ({ card, name: this.players.get(pid)?.name, id: pid }))),
      clue: this.clue && this.phase !== "over" ? { id: this.clue.id, number: this.clue.number, plus: this.clue.plus || 0, word: this.clue.word, draft: drawing && this.drawer(id) ? this.clue.draft : null, draftPlus: drawing && this.drawer(id) ? this.clue.draftPlus : 0 } : null,
      clues: this.clues.map(c => ({ id: c.id, team: c.team, by: c.by, word: c.word, number: c.number, plus: c.plus || 0, guesses: c.guesses, invalid: !!c.invalid })),
      score: this.score, champion: this.champion, games: this.games,
      stats: this.phase === "over" ? [...this.stats.values()] : undefined,
      total: this.phase === "over" && this.settings.series > 1 && this.games > 1 ? [...this.total.values()] : undefined,
      next: this.phase === "over" && this.settings.rotate ? TEAMS.map(t => this.nextSpy(t)?.name).filter(Boolean) : undefined,
      objection: this.objection ? { by: this.objection.by, mine: me?.team === this.turn && me.role === "spy" } : null,
      canObject: this.canObject(id), sab: this.sabotageView(me),
      guessesLeft: this.guessesLeft(), canPass: this.phase === "guessing" && this.clue.guesses.length > 0,
      owed: drawing && me?.role === "spy" && me.team === this.turn && this.canPlus ? this.owed() : null,
      paused: !!this.paused,
      remaining: this.paused ? this.paused.remaining : this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      winner: this.winner, reason: this.reason, last: this.last
    };
  }
  drawings() {
    const out = {};
    for (const c of [...this.clues, this.clue]) if (c && !this.missing.has(c.id)) out[c.id] = c.ops;
    return out;
  }

  /* ---- kayıt ----
     Sunucu yeniden başlarsa oda buradan kurulur. Çizimler büyük olduğu için kayda girmez,
     geri dönen oyuncuların tarayıcısından ayrıca istenir (restoreDrawing). */
  save() {
    const slim = c => c && { ...c, ops: undefined };
    return {
      v: 1, code: this.code, rev: this.rev, hostId: this.hostId, settings: this.settings, phase: this.phase, used: [...this.used],
      score: this.score, clueSeq: this.clueSeq, cards: this.cards, turn: this.turn, starting: this.starting, purse: this.purse, pending: this.pending, champion: this.champion, games: this.games, lastStart: this.lastStart,
      stats: [...this.stats.values()], total: [...this.total.values()],
      clue: slim(this.clue), clues: this.clues.map(slim), winner: this.winner, reason: this.reason, last: this.last, objection: this.objection, paused: this.paused,
      remaining: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      players: [...this.players.values()].map(({ id, token, name, team, role, lockedTeam, sawKey, spied, spiedAt }) => ({ id, token, name, team, role, lockedTeam, sawKey, spied, spiedAt }))
    };
  }
  load(d) {
    for (const k of ["rev", "hostId", "settings", "phase", "score", "clueSeq", "cards", "turn", "starting", "winner", "reason", "last", "objection"]) this[k] = d[k];
    this.settings = { clue: "draw", sabotage: true, series: 1, rotate: true, ...d.settings };
    this.champion = d.champion || null; this.games = d.games || 0; this.lastStart = d.lastStart || null;
    this.pending = d.pending || { red: [], blue: [] }; this.paused = d.paused || null;
    this.stats = new Map((d.stats || []).map(x => [x.id, x])); this.total = new Map((d.total || []).map(x => [x.id, x]));
    this.sabotageFrom = this.now() + Sabotage.WARMUP;
    this.purse = { red: Sabotage.START, blue: Sabotage.START, ...d.purse };
    this.used = new Set(d.used); this.marks = new Map(); this.effect = null; this.noises = new Map();
    this.deadline = d.remaining === null ? null : this.now() + Math.max(d.remaining, 15_000);
    const have = this.drawings();
    this.clues = d.clues.map(c => ({ ...c, ops: have[c.id] || [] }));
    this.clue = d.clue && (this.clues.find(c => c.id === d.clue.id) || { ...d.clue, ops: have[d.clue.id] || [] });
    if (this.clue) this.clue.sab ||= [];
    this.missing = new Set([...this.clues, this.clue].filter(c => c && !this.words && !have[c.id]).map(c => c.id));
    for (const p of d.players) this.players.set(p.id, { spied: 0, spiedAt: 0, ...p, connected: false, ...pick(this.players.get(p.id)) });
  }
  restoreDrawing(id, list) {
    if (!this.missing.has(id) || !Array.isArray(list) || list.length > Ops.LIMITS.ops) return false;
    const clue = [...this.clues, this.clue].find(c => c && c.id === id), ops = Ops.rebuild(list);
    if (!clue || !ops) return false;
    clue.ops = ops; this.missing.delete(id);
    return true;
  }
}
/* Bağlantı bilgisi kayıttan değil, bellekteki oyuncudan gelir */
const pick = p => (p ? { connected: p.connected, socketId: p.socketId, goneTimer: p.goneTimer, goneAt: p.goneAt } : {});
const validNumber = n => Number.isInteger(n) && n >= UNLIMITED && n <= 9;

module.exports = { Room, Rule };
