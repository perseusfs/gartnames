/* Oyun kuralları. Ağdan bağımsızdır; server.js yalnızca buradaki metotları çağırır. */
const crypto = require("crypto");
const Ops = require("./public/ops.js");
const Sabotage = require("./public/sabotage.js");
const Perks = require("./public/roles.js");
const { parseCustom, norm, loadHard } = require("./words.js");

const TEAMS = ["red", "blue"];
const TEAM_NAME = { red: "Kırmızı", blue: "Mavi" };
const COLOR_NAME = { red: "kırmızı", blue: "mavi", neutral: "tarafsız", assassin: "siyah" };
const UNLIMITED = -1;
const TIMES = { draw: [60, 90, 120, 180, 0], guess: [60, 90, 120, 180, 0] };
const BONUS = [0, 10, 15, 30];
const SERIES = [1, 3, 5, 7];
const DEAL = { normal: [9, 8, 7, 1], chaos: [13, 12, 10, 1] }; // başlayan, diğer, tarafsız, siyah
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

const Race = require("./race.js")({ need, shuffle });
const Sleeper = require("./sleeper.js");
const INTRO_TIME = 15_000; // rol kartını okumayan beklenmez
const DRY_TIME = 5000; // mürekkep bitti ama sayı seçilmedi
const Tabu = require("./tabu.js")({ need, shuffle });
const Harf = require("./public/letters-data.js");
const Letters = require("./letters.js")({ need, shuffle });
const Tom = require("./public/tombala-data.js");
const Tombala = require("./tombala.js")({ need, shuffle });
const SOLO = { letters: false, tomRounds: 1, letterKind: "karisik", bombKind: "iki", letterGoal: 20, lives: 3, rounds: 3, letterSab: true };

class Room {
  constructor(code, categories, now = Date.now) {
    this.code = code;
    this.categories = categories;
    this.now = now;
    this.players = new Map();
    this.hostId = null;
    this.settings = { drawTime: 90, guessTime: 120, bonus: 15, level: "mixed", clue: "draw", sabotage: true, chaos: false, ink: "normal", race: false, goal: 20, raceTime: 60, elim: true, tabu: false, tabuGoal: 15, tabuTime: 60, tabuSab: true, ...SOLO, series: 1, rotate: true, categories: categories.map(c => c.id), custom: [] };
    this.phase = "lobby"; // lobby | drawing | guessing | reveal (yalnız Yarış) | over
    this.rc = null; this.tb = null; this.lt = null; this.tm = null; this.wins = {}; // Yarış: tur bilgisi ve kazanılan oyunlar
    this.used = new Set();
    this.score = { red: 0, blue: 0 }; this.champion = null; // seriyi alan takım
    this.total = new Map(); // seri boyunca istatistikler
    this.games = 0; this.lastStart = null; this.sleep = { n: 0, last: [], games: 0 }; // uyuyan koltuğu
    this.rev = 0;            // her yayında artar; kayıtların hangisi yeni, buradan anlaşılır
    this.missing = new Set(); // yeniden başlatma sonrası çizimi henüz gelmemiş ipuçları
    this.clueSeq = 0; this.noteSeq = 0; this.seed = crypto.randomBytes(8).toString("hex"); // elin dağılımı
    this.reset();
  }
  reset() {
    this.cards = []; this.turn = null; this.starting = null; this.clue = null; this.clues = [];
    this.deadline = null; this.winner = null; this.reason = null; this.marks = new Map(); this.last = null; this.objection = null; this.paused = null;
    this.effect = null; this.noises = new Map(); this.purse = this.startPurse();
    // Kaos: bombanın yeri, yelek (null, "on", "used"), takas hakkı, kaybedilen sıra
    this.bombs = { red: null, blue: null }; this.vests = { red: null, blue: null }; this.swaps = { red: false, blue: false }; this.skips = { red: false, blue: false };
    this.notice = null;
    this.pending = { red: [], blue: [] }; // aynadan dönen, sırasını bekleyen efektler
    this.stats = new Map();
  }

  startPurse() { const n = this.chaos ? Sabotage.CHAOS_START : Sabotage.START; return { red: n, blue: n }; }
  get race() { return !!this.settings.race; }
  get tabu() { return !!this.settings.tabu; }
  get letters() { return !!this.settings.letters; }
  get nextAt() { return this.deadline; } // sunucunun bir sonraki uyanışı
  get chaos() { return !!this.settings.chaos && !this.race && !this.tabu && !this.letters; }
  get size() { return this.chaos ? 36 : 25; }
  /* Herkesin ekranında kısa süre beliren haber */
  say(icon, text, kind = "") { this.notice = { id: ++this.noteSeq, icon, text, kind }; }

  /* ---- oyuncular ---- */
  addPlayer(name) {
    need(this.players.size < MAX_PLAYERS, "Oda dolu.");
    const base = String(name || "").replace(/\s+/g, " ").trim().slice(0, 16) || "Oyuncu";
    const taken = new Set([...this.players.values()].map(p => norm(p.name)));
    let final = base;
    for (let i = 2; taken.has(norm(final)); i++) final = `${base} ${i}`;
    const p = {
      id: crypto.randomBytes(4).toString("hex"), token: crypto.randomBytes(16).toString("hex"),
      name: final, team: null, role: "agent", connected: true, lockedTeam: null, sawKey: false, spied: 0, spiedAt: 0, perk: null, perkState: null, peek: null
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
  get playing() { return ["drawing", "guessing", "reveal", "ready", "telling", "letters"].includes(this.phase); }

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
    if (this.playing) { p.lockedTeam = team; if (role === "spy") p.sawKey = true; this.givePerk(p); }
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
    if (typeof s.chaos === "boolean") n.chaos = s.chaos;
    if (n.chaos) n.sabotage = true;
    const modes = ["race", "tabu", "letters"]; // aynı anda yalnızca biri
    for (const m of modes) if (typeof s[m] === "boolean") n[m] = s[m];
    if (modes.filter(m => n[m]).length > 1) { const on = modes.find(m => s[m] === true) || modes.find(m => n[m]); for (const m of modes) n[m] = m === on; }
    if (typeof s.letterKind === "string" && Object.hasOwn(Harf.KINDS, s.letterKind)) n.letterKind = s.letterKind;
    if (typeof s.bombKind === "string" && Object.hasOwn(Harf.BOMBS, s.bombKind)) n.bombKind = s.bombKind;
    if (Tom.ROUNDS.includes(s.tomRounds)) n.tomRounds = s.tomRounds;
    if (Harf.GOALS.includes(s.letterGoal)) n.letterGoal = s.letterGoal;
    if (Harf.LIVES.includes(s.lives)) n.lives = s.lives;
    if (Harf.ROUNDS.includes(s.rounds)) n.rounds = s.rounds;
    if (typeof s.letterSab === "boolean") n.letterSab = s.letterSab;
    if (Tabu.GOALS.includes(s.tabuGoal)) n.tabuGoal = s.tabuGoal;
    if (Tabu.TIMES.includes(s.tabuTime)) n.tabuTime = s.tabuTime;
    if (typeof s.tabuSab === "boolean") n.tabuSab = s.tabuSab;
    if (Race.GOALS.includes(s.goal)) n.goal = s.goal;
    if (Race.RACE_TIMES.includes(s.raceTime)) n.raceTime = s.raceTime;
    if (typeof s.elim === "boolean") n.elim = s.elim;
    if (typeof s.ink === "string" && Object.hasOwn(Ops.INK, s.ink)) n.ink = s.ink;
    if (Array.isArray(s.categories)) n.categories = this.categories.map(c => c.id).filter(c => s.categories.includes(c));
    if (typeof s.custom === "string") n.custom = parseCustom(s.custom);
    if ((modes.some(m => n[m] !== this.settings[m]) || n.letterKind !== this.settings.letterKind || n.bombKind !== this.settings.bombKind) && this.phase === "over") this.toLobby(id); // eski sonuç ekranı kapansın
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
  /* intro: Kaos başında herkes rolünü okuyana kadar süre beklesin (tarayıcılı oyunda açık) */
  start(id, intro = false) {
    this.host(id);
    need(!this.playing, "Oyun zaten sürüyor.");
    this.sleep.games++;
    if (this.phase === "over" && this.settings.rotate) {
      const before = [...this.players.values()].map(p => [p, p.role]);
      this.rotateSpies();
      try { this.begin(); } catch (e) { for (const [p, r] of before) p.role = r; throw e; }
    } else this.begin();
    if (intro && this.chaos && this.phase === "drawing" && !this.paused) this.showRoles();
  }
  showRoles() {
    this.paused = { remaining: this.deadline ? this.deadline - this.now() : null, effect: null, open: Sabotage.WARMUP, intro: [...this.players.values()].filter(p => p.perk && p.connected).map(p => p.id) };
    this.deadline = this.now() + INTRO_TIME;
  }
  roleSeen(id) {
    const w = this.paused?.intro; if (!w?.includes(id)) return false;
    this.paused.intro = w.filter(x => x !== id && this.players.get(x)?.connected);
    if (!this.paused.intro.length) this.resume();
    return true;
  }
  begin() {
    for (const t of TEAMS) {
      need(this.spy(t)?.connected, `${TEAM_NAME[t]} takımın bir şefi olmalı.`);
      need(this.agents(t).some(p => p.connected), `${TEAM_NAME[t]} takımda en az bir ajan olmalı.`);
    }
    const pool = this.pool();
    need(pool.size >= this.size, `En az ${this.size} kelime gerekiyor. Daha çok kategori seç ya da zorluğu değiştir.`);
    let fresh = [...pool.keys()].filter(k => !this.used.has(k));
    if (fresh.length < this.size) { this.used.clear(); fresh = [...pool.keys()]; }
    const picked = shuffle(fresh).slice(0, this.size);
    picked.forEach(k => this.used.add(k));
    if (this.champion) this.clearSeries(); // yeni seri
    this.reset();
    // Seride 9 kartla başlayan takım her oyunda değişir
    this.starting = this.settings.series > 1 && this.lastStart ? other(this.lastStart) : TEAMS[crypto.randomInt(2)];
    this.lastStart = this.starting;
    const deal = DEAL[this.chaos ? "chaos" : "normal"], kinds = [this.starting, other(this.starting), "neutral", "assassin"];
    const key = shuffle(deal.flatMap((n, i) => Array(n).fill(kinds[i])));
    this.cards = picked.map((k, i) => ({ word: pool.get(k), color: key[i], revealed: false }));
    for (const p of this.players.values()) { p.lockedTeam = p.team; p.sawKey = p.role === "spy" && !!p.team; if (p.sawKey) { p.spied++; p.spiedAt = this.now(); } p.perk = p.perkState = p.peek = null; }
    for (const p of shuffle([...this.players.values()].filter(p => p.team))) this.givePerk(p);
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

  toss(id, i) { return Sleeper.toss(this, id, i, need); }
  resetScore(id) { this.host(id); this.clearSeries(); this.wins = {}; }
  watch(id, on) { need(!this.playing, "Oyun sürerken değişmez."); const p = this.players.get(id); need(p, "Oyuncu bulunamadı."); p.watch = !!on; }

  /* ---- istatistik ---- */
  rec(p) {
    if (!this.stats.has(p.id)) this.stats.set(p.id, { id: p.id, name: p.name, team: p.team, good: 0, wrong: 0, streak: 0, best: 0, sab: 0, told: 0, caught: 0 });
    return this.stats.get(p.id);
  }
  mergeStats() {
    for (const s of this.stats.values()) {
      const t = this.total.get(s.id);
      if (!t) { this.total.set(s.id, { ...s }); continue; }
      for (const k of Object.keys(s)) if (typeof s[k] === "number") t[k] = k === "best" ? Math.max(t[k], s[k]) : (t[k] || 0) + s[k];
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
    if (effect) { const { left, ...e } = effect; this.effect = { ...e, until: this.now() + left }; }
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
  get frozen() { return ["dondur", "kalem"].includes(this.liveEffect?.type); } // ipucu veren şef hiçbir şey yapamaz, süre işler
  get liveEffect() { return this.effect && this.effect.until > this.now() ? this.effect : null; }
  /* Şu anki aşamada geçerli efekt listesi */
  get stage() { return this.phase === "guessing" ? "agent" : this.words ? "word" : "draw"; }
  get stageSab() { return this.clue.sab.filter(x => x.where === this.stage); }
  get stageCap() { return this.stage === "agent" ? Sabotage.PER_GUESS : Sabotage.PER_CLUE; }
  drawShare(p) { return Sabotage.PER_PLAYER - this.stageSab.filter(x => x.id === p.id).length; }
  /* Efekti başlatır. extra: aynadan dönen efekt tur başında duyuruyla çakışmasın diye uzar. */
  launch(where, type, by, extra = 0, { who = null, at = null } = {}) {
    if (Sabotage[where][type].endless) { this.clue.endless = { where, type, by }; return; }
    const wipe = type === "sure", until = this.now() + (Sabotage[where][type].ms || Sabotage.DURATION) + extra;
    this.effect = { where, type, by, until };
    const closed = () => shuffle(this.cards.map((_, i) => i).filter(i => !this.cards[i].revealed));
    if (type === "kalem") this.effect.who = who;
    if (type === "leke") for (const o of Ops.splat(...(at || [crypto.randomInt(150, Ops.W - 150), crypto.randomInt(120, Ops.H - 120)]))) if (this.clue.ops.length < Ops.LIMITS.ops) this.clue.ops.push(o);
    if (type === "dok") this.clue.lost = (this.clue.lost || 0) + this.inkLeft / 2;
    if (type === "not") this.effect.cards = at || closed().slice(0, 3);
    if (type === "isaret") {
      const name = shuffle(this.agents(this.turn).filter(p => p.connected))[0]?.name || "Ajan";
      this.clue.fakes.push({ card: at ? at[0] : closed()[0], name, id: crypto.randomBytes(4).toString("hex") });
    }
    if (wipe) this.deadline = Math.min(this.deadline ?? Infinity, until); // süre sınırsızsa da geçerli
  }
  /* Aynadan dönen efektin sırası geldiyse başlat */
  bounce(where, extra) {
    const list = this.pending[this.turn], i = list.findIndex(x => x.where === where);
    if (i < 0) return;
    const [x] = list.splice(i, 1);
    this.launch(where, x.type, x.by, extra, { who: x.who });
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
    this.clue.shield = { kind, by: p.name, who: id, cost, against: null };
  }
  /* ---- el ---- her ipucunda ve aşamada herkese rastgele altı sabotaj çıkar, en az ikisi ucuzdur */
  usable(where, type) { const d = Sabotage[where][type]; return (!d.clue || d.clue === this.settings.clue) && (!d.ink || !!this.inkLimit); }
  hand(p) {
    const where = this.stage, list = Sabotage[where];
    const lot = t => crypto.createHash("md5").update(`${this.seed}:${this.clue.id}:${where}:${p.id}:${t}`).digest("hex");
    const all = Object.keys(list).filter(t => list[t].cost < Sabotage.HEAVY && this.usable(where, t)).map(t => [lot(t), t]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(x => x[1]);
    const cheap = all.filter(t => list[t].cost <= 2).slice(0, 2);
    return [...cheap, ...all.filter(t => !cheap.includes(t))].slice(0, Sabotage.HAND).sort((a, b) => list[a].cost - list[b].cost);
  }
  /* Atan kişinin seçtiği yer ya da kartlar */
  target(d, at) {
    if (!d.pick) return null;
    const card = i => Number.isInteger(i) && this.cards[i] && !this.cards[i].revealed;
    if (d.pick === "paper") { need(Array.isArray(at) && at.length === 2 && at.every(Number.isInteger) && at[0] >= 0 && at[0] <= Ops.W && at[1] >= 0 && at[1] <= Ops.H, "Kâğıtta bir yer seç."); return [...at]; }
    const n = d.pick === "card" ? 1 : 3;
    need(Array.isArray(at) && at.length === n && new Set(at).size === n && at.every(card), n === 1 ? "Kapalı bir kart seç." : "Üç kapalı kart seç.");
    return [...at];
  }
  sabotage(id, type, clueId, at) {
    const p = this.saboteur(id, null, clueId), where = this.stage, list = Sabotage[where];
    need(Object.hasOwn(list, type) && this.usable(where, type), "Böyle bir sabotaj yok.");
    const heavy = list[type].cost >= Sabotage.HEAVY, free = !heavy && p.perk === "korsan" && p.perkState === "armed", cost = free ? 0 : list[type].cost;
    need(heavy || this.hand(p).includes(type), "Bu sabotaj elinde yok.");
    if (where !== "draw") need(this.now() >= this.sabotageFrom, "Biraz düşünsün, sonra sabote et.");
    else need(Ops.hasInk(this.clue.ops), "Çizmeye başlasın, sonra sabote et.");
    if (list[type].endless) need(!this.endless, "Bu aşamada zaten bir süresiz sabotaj var.");
    else need(!this.liveEffect, "Bir sabotaj zaten sürüyor.");
    need(this.stageSab.length < this.stageCap, where === "agent" ? "Düşünürken en çok iki efekt atılır." : "Bu ipucuna en çok üç efekt atılır.");
    need(this.drawShare(p) > 0, "Bu ipucuna efektini attın.");
    need(!this.stageSab.some(x => x.type === type), "Bu sabotaj bu ipucunda kullanıldı.");
    if (type === "sure") need(!this.deadline || this.deadline - this.now() > Sabotage.WIPE, "Süresi zaten bitiyor.");
    if (type === "dok") need(this.inkLeft > 0, "Mürekkebi zaten bitti.");
    need(this.purse[p.team] >= cost, "Kasada yeterli puan yok.");
    at = this.target(list[type], at);
    this.purse[p.team] -= cost;
    if (free) { p.perkState = "used"; this.say("skull", `Korsan ${p.name} bedava sabotaj attı`); }
    this.clue.sab.push({ id, type, where });
    this.rec(p).sab++;
    const sh = this.clue.shield;
    if (!sh || sh.against) return this.launch(where, type, p.name, 0, { who: id, at });
    sh.against = { by: p.name, type, where };
    if (sh.kind === "ayna") this.pending[p.team] = [...this.pending[p.team].filter(x => x.where !== where), { where, type, by: sh.by, who: sh.who }];
  }

  /* ---- mürekkep ---- */
  get inkLimit() { return this.words ? 0 : Ops.INK[this.settings.ink] ?? Ops.INK.normal; }
  get inkLeft() { return Ops.inkLeft(this.clue.ops, this.inkLimit, this.clue.lost || 0); }

  /* ---- Kaos güçleri ---- */
  power(id, clueId) {
    const p = this.players.get(id);
    need(this.chaos, "Bu yalnızca Kaos modunda var.");
    need(this.playing && !this.paused && !this.objection && clueId === this.clue.id && p?.team, "Şu anda yapılamaz.");
    return p;
  }
  pay(team, n) { need(this.purse[team] >= n, "Kasada yeterli puan yok."); this.purse[team] -= n; }
  closed(i) { const c = Number.isInteger(i) ? this.cards[i] : null; need(c && !c.revealed, "Kapalı bir kart seç."); return c; }
  /* Bomba: sırasını bekleyen şef, tarafsız bir karta gizlice koyar. Kim açarsa sonraki sırasını kaybeder. */
  bomb(id, card, clueId) {
    const p = this.power(id, clueId);
    need(p.role === "spy" && p.team === other(this.turn), "Bombayı sırasını bekleyen şef koyar.");
    need(this.bombs[p.team] === null, "Tahtada zaten bir bomban var.");
    need(this.closed(card).color === "neutral", "Bomba yalnızca tarafsız bir karta konur.");
    this.pay(p.team, Sabotage.BOMB);
    this.bombs[p.team] = card;
    this.say("bomb", `${TEAM_NAME[p.team]} şef bir karta bomba koydu`, "bomb");
  }
  /* Can yeleği: siyah kart açılınca oyun bitmez, yalnızca sıra geçer */
  vest(id, clueId) {
    const p = this.power(id, clueId);
    need(this.vests[p.team] === null, this.vests[p.team] === "on" ? "Yeleğiniz zaten var." : "Bu oyunda yeleğinizi kullandınız.");
    this.pay(p.team, Sabotage.VEST);
    this.vests[p.team] = "on";
    this.say("vest", `${TEAM_NAME[p.team]} takım can yeleği aldı`, "shield");
  }
  /* Takas: şef kendi kartıyla tarafsız bir kartın rengini değiştirir. Bomba hep tarafsız kartta kalır. */
  swap(id, mine, neutral, clueId) {
    const p = this.power(id, clueId);
    need(this.drawer(id), "Takası, ipucu sırası gelen şef yapar.");
    need(!this.frozen, "Donduruldun, çözülmeyi bekle.");
    need(!this.swaps[p.team], "Bu oyunda takasını yaptın.");
    const a = this.closed(mine), b = this.closed(neutral);
    need(a.color === p.team && b.color === "neutral", "Bir kendi kartını, bir de tarafsız kart seç.");
    this.pay(p.team, Sabotage.SWAP);
    [a.color, b.color] = [b.color, a.color]; this.swaps[p.team] = true;
    for (const t of TEAMS) if (this.bombs[t] === neutral) this.bombs[t] = mine;
    for (const x of this.players.values()) if (x.peek && [mine, neutral].includes(x.peek.card)) x.peek.color = this.cards[x.peek.card].color;
    this.say("trade", `${p.name} iki kartın rengini değiştirdi`);
  }

  /* ---- roller ---- aynı takımda kimse aynı rolü almaz */
  fits(key, p) { const d = Perks[key]; return !!d && (d.who === "any" || d.who === p.role) && (!d.clue || d.clue === this.settings.clue) && (key !== "ressam" || !!this.inkLimit); }
  givePerk(p) {
    if (!this.chaos || !p.team) return;
    if (p.perk && (p.perkState === "used" || this.fits(p.perk, p))) return;
    const all = Object.keys(Perks).filter(k => this.fits(k, p)), taken = [...this.players.values()].filter(x => x !== p && x.team === p.team).map(x => x.perk);
    p.perk = shuffle(all.filter(k => !taken.includes(k)))[0] || shuffle(all)[0]; p.perkState = null;
  }
  perk(id, clueId, card) {
    const p = this.power(id, clueId), d = Perks[p.perk], own = p.team === this.turn, foe = other(p.team);
    need(d, "Rolün yok."); need(p.perkState !== "used", "Yeteneğini bu oyunda kullandın."); need(p.perkState !== "armed", "Yeteneğin zaten hazır.");
    need(d.kind !== "auto", "Yeteneğin kendiliğinden çalışır.");
    const who = `${d.name} ${p.name}`;
    if (p.perk === "hirsiz") {
      need(this.purse[foe] > 0, "Rakip kasa boş."); need(this.purse[p.team] < Sabotage.CAP, "Kasanız dolu.");
      this.purse[foe]--; this.earn(p.team); this.say(d.icon, `${who} 1 puan çaldı`);
    } else if (p.perk === "saatci") {
      need(own, "Sıra takımındayken kullan."); need(this.deadline, "Bu oyunda süre sınırsız.");
      this.deadline += 20_000; this.say(d.icon, `${who} 20 saniye ekledi`);
    } else if (p.perk === "temizlikci") {
      need(own, "Sıra takımındayken kullan.");
      const e = this.liveEffect;
      if (e && this.frozen) this.effect = null; else if (this.endless) this.clue.endless = null; else if (e) this.effect = null;
      else if (this.clue.fakes.length) this.clue.fakes = []; else need(false, "Şu anda süren bir sabotaj yok.");
      this.say(d.icon, `${who} sabotajı sildi`, "shield");
    } else if (p.perk === "muhafiz") {
      need(own, "Sıra takımındayken kullan."); need(!this.clue.shield, "Bu ipucunda kalkanınız var.");
      this.clue.shield = { kind: "kalkan", by: p.name, who: id, cost: 0, against: null }; // rakibe söylenmez
    } else if (p.perk === "ressam") {
      need(this.drawer(id), "Çizerken kullan."); need(this.inkLeft < this.inkLimit, "Mürekkebin zaten dolu.");
      this.clue.lost = -Ops.inkUsed(this.clue.ops); this.say(d.icon, `${who} mürekkebini doldurdu`);
    } else if (p.perk === "casus") {
      const c = this.closed(card); p.peek = { card, color: c.color }; this.say(d.icon, `${who} bir karta baktı`);
    } else if (p.perk === "bombaci") {
      this.closed(card);
      const hit = TEAMS.filter(t => this.bombs[t] === card); hit.forEach(t => { this.bombs[t] = null; });
      this.say(d.icon, hit.length ? `${who} bombayı söktü` : `${who} bir kartı yokladı, bomba çıkmadı`, hit.length ? "shield" : "");
    } else { p.perkState = "armed"; return; } // korsan, kumarbaz: sırası gelince çalışır
    p.perkState = "used";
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
      effect: e && { where: e.where, type: e.type, by: e.by, who: e.who, cards: e.cards, remaining: e.until - this.now() },
      endless: end && { where: end.where, type: end.type, by: end.by },
      openIn: this.stage !== "draw" ? Math.max(0, this.sabotageFrom - this.now()) : 0,
      purse, stage: this.stage, used: sab.map(x => x.type), teamLeft: this.stageCap - sab.length,
      blocked: sh?.against ? { kind: sh.kind, by: sh.by, ...{ foe: sh.against.by, type: sh.against.type, where: sh.against.where } } : null,
      shield: own ? (sh ? { kind: sh.kind, by: sh.by } : { kind: null }) : undefined,
      mine: me?.team === other(this.turn) ? { hand: this.hand(me), heavy: Object.keys(Sabotage[this.stage]).filter(t => Sabotage[this.stage][t].cost >= Sabotage.HEAVY && this.usable(this.stage, t)), draw: Math.max(0, this.drawShare(me)), sound: Sabotage.SOUNDS - (this.noises.get(me.id)?.count || 0) } : null
    };
  }

  /* ---- tur ---- */
  beginTurn(team) {
    this.turn = team; this.phase = "drawing"; this.marks.clear();
    this.clue = { id: ++this.clueSeq, team, by: this.spy(team)?.name || "", word: null, ops: [], number: null, plus: 0, draft: null, draftPlus: 0, guesses: [], sab: [], fakes: [], lost: 0, shield: null, endless: null };
    this.effect = null; this.noises.clear(); this.sabotageFrom = this.now() + Sabotage.WARMUP;
    if (this.left(team) - this.left(other(team)) >= Sabotage.BEHIND) this.earn(team); // geride kalana destek
    this.setDeadline(this.settings.drawTime);
    if (this.words) this.bounce("word", 4000);
  }
  setDeadline(sec) { this.deadline = sec ? this.now() + sec * 1000 : null; }
  endTurn(text) {
    if (this.clue.number === null) this.clues = this.clues.filter(c => c !== this.clue);
    this.last = text; this.objection = null; this.paused = null;
    let next = other(this.turn);
    if (this.skips[next]) { this.skips[next] = false; this.last = `${text} ${TEAM_NAME[next]} takım bomba yüzünden sırasını kaybetti.`; next = this.turn; }
    this.beginTurn(next);
  }
  drawer(id) {
    const p = this.players.get(id);
    return this.phase === "drawing" && !this.paused && !this.objection && p && p.team === this.turn && p.role === "spy" ? p : null;
  }
  draw(id, clueId, m) {
    const e = this.liveEffect, last = this.clue?.ops.at(-1);
    if (!m || typeof m !== "object" || this.words || clueId !== this.clue?.id || this.phase !== "drawing" || this.paused || this.objection) return null;
    if (e?.type === "kalem" && e.who === id) { // rakip kalemi: yalnızca çizebilir, mürekkep harcamaz
      m.r = 1;
      return (m.k === "b" || (m.k === "m" && !!last?.r)) && Ops.apply(this.clue.ops, m);
    }
    if (this.frozen || !this.drawer(id)) return null; // geç kalmış çizgi
    delete m.r;
    if (m.k === "m" && last?.r) return false;
    if (["b", "m", "f"].includes(m.k) && (m.k === "m" ? last?.c : m.c) !== 2 && this.inkLeft <= 0) return false;
    const ok = Ops.apply(this.clue.ops, m);
    if (ok && Ops.hasInk(this.clue.ops)) this.bounce("draw", 0);
    if (ok) this.dryUp();
    return ok;
  }
  /* Mürekkep bitince şefin süresi de biter. Sayıyı (Yarış'ta hedefi) seçmediyse bunun için birkaç saniyesi kalır.
     Kullanılmamış Ressam varsa beklenir, mürekkep yeniden dolabilir. */
  dryUp() {
    const p = this.spy(this.turn);
    if (!this.inkLimit || this.inkLeft > 0 || !Ops.hasInk(this.clue.ops) || (p?.perk === "ressam" && p.perkState !== "used")) return;
    if (this.chosen()) return this.sendDry();
    if (this.clue.dry) return;
    this.clue.dry = true; this.deadline = Math.min(this.deadline ?? Infinity, this.now() + DRY_TIME); this.last = this.dryNote();
  }
  chosen() { return this.clue.draft !== undefined && this.clue.draft !== null; }
  dryNote() { return `Mürekkep bitti. Kaç kart olduğunu seçmek için ${DRY_TIME / 1000} saniye.`; }
  sendDry() { this.publish(this.clue.draft, this.clue.draftPlus); this.last = "Mürekkep bitti, ipucu gönderildi."; }
  setDraft(id, n, plus = 0) {
    if (this.frozen || !this.drawer(id) || !validNumber(n)) return;
    this.clue.draft = n; this.clue.draftPlus = this.validPlus(n, plus) ? plus : 0;
    if (this.clue.dry && Ops.hasInk(this.clue.ops)) this.sendDry();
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
  checkWord(text, p) {
    const all = String(typeof text === "string" ? text : "").trim().split(/\s+/);
    if (all.length === 2 && p?.perk === "sair" && p.perkState !== "used") {
      const w = all.map(x => this.checkWord(x)).join(" ");
      p.perkState = "used"; this.say("feather", `Şair ${p.name} iki kelime yazdı`);
      return w;
    }
    const w = all.join(" ");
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
    need(!this.frozen, this.liveEffect?.type === "kalem" ? "Kalem rakipte, birazdan geri gelecek." : "Donduruldun, çözülmeyi bekle.");
    need(validNumber(n), "Önce kaç kart olduğunu seç.");
    need(this.validPlus(n, plus), !this.canPlus ? "Önceki bir ipucunuz yokken +N verilmez." : "Bu +N verilemez.");
    if (this.words) this.clue.word = this.checkWord(text, p);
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
  /* Sayı bitti, geriye yalnızca ek tahmin kaldı */
  get risky() { return this.chaos && this.phase === "guessing" && this.clue.number > 0 && this.clue.guesses.length === this.clueSize; }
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
    const risky = this.risky, gambler = risky && this.agents(p.team).find(x => x.perk === "kumarbaz" && x.perkState === "armed");
    const stake = risky ? Sabotage.RISK * (gambler ? 2 : 1) : 1;
    if (gambler) { gambler.perkState = "used"; this.say("club", `Kumarbaz ${gambler.name} masaya ${stake} puan koydu`); }
    card.revealed = true;
    for (const set of this.marks.values()) set.delete(index);
    this.clue.fakes = this.clue.fakes.filter(f => f.card !== index);
    this.clue.guesses.push({ word: card.word, color: card.color });
    const s = this.rec(p);
    if (card.color === this.turn) { s.good++; s.best = Math.max(s.best, ++s.streak); }
    else { s.wrong++; s.streak = 0; }
    const said = `${p.name}, “${card.word}” kartını açtı: ${COLOR_NAME[card.color]}.`;
    if (card.color === "assassin" && this.vests[this.turn] === "on") {
      this.vests[this.turn] = "used"; this.earn(other(this.turn), stake);
      this.say("vest", "Can yeleği oyunu kurtardı", "shield");
      return this.endTurn(`${said} Can yeleği kurtardı.`);
    }
    if (card.color === "assassin") return this.finish(other(this.turn), "assassin", said);
    for (const t of [this.turn, other(this.turn)]) if (!this.left(t)) return this.finish(t, "words", said);
    if (card.color !== this.turn) {
      this.earn(other(this.turn), stake);
      const mines = TEAMS.filter(t => this.bombs[t] === index);
      if (mines.length) {
        for (const t of mines) this.bombs[t] = null;
        this.skips[this.turn] = true;
        this.say("bomb", `Bomba patladı! ${TEAM_NAME[this.turn]} takım sonraki sırasını kaybetti`, "boom");
        return this.endTurn(`${said} Bomba patladı.`);
      }
      const law = card.color === "neutral" && this.guessesLeft() !== 0 && this.agents(p.team).find(x => x.perk === "avukat" && x.perkState !== "used");
      if (law) { law.perkState = "used"; this.last = `${said} Avukat ${law.name} sırayı kurtardı.`; return this.say("scale", `Avukat ${law.name} sırayı kurtardı`, "shield"); }
      return this.endTurn(said);
    }
    this.earn(this.turn, stake);

    if (this.clue.number > 0 && this.clue.guesses.length === this.clueSize) this.earn(this.turn); // sayının tamamı bilindi
    if (this.guessesLeft() === 0) return this.endTurn(risky ? `${said} Riskli tahmin tuttu, +${stake} puan.` : `${said} Tahmin hakkı bitti.`);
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
    if (this.paused?.intro) { this.resume(); return true; }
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
      sleeper: this.phase === "lobby" || this.phase === "over" ? Sleeper.view(this) : null, nap: this.sleep.games,
      code: this.code, me: id, hostId: this.hostId, phase: this.phase, turn: this.turn, starting: this.starting,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, role: p.role, connected: p.connected, watch: p.watch || undefined, perk: this.playing || this.phase === "over" ? p.perk || undefined : undefined, perkState: this.playing && p.perk ? (p === me || (p.perkState === "used" && (p.perk !== "muhafiz" || me?.team === p.team)) ? p.perkState : null) : undefined, hold: this.holdLeft(p) || undefined })),
      locked: me && this.playing ? { team: me.lockedTeam, sawKey: me.sawKey } : null,
      settings: this.settings, poolSize: this.phase === "lobby" ? this.pool().size : undefined,
      cards: this.cards.map(c => ({ word: c.word, revealed: c.revealed, color: c.revealed || key ? c.color : null })),
      size: this.size, peek: me?.peek && this.playing && !this.cards[me.peek.card]?.revealed ? me.peek : null, notice: this.notice,
      ink: this.clue && this.inkLimit && drawing ? { limit: this.inkLimit, lost: this.clue.lost || 0, dry: !!this.clue.dry } : null,
      chaos: this.chaos && this.playing ? { bombs: { red: this.bombs.red !== null, blue: this.bombs.blue !== null }, mine: me?.team && me.role === "spy" ? this.bombs[me.team] : null, vests: this.vests, swaps: this.swaps, skips: this.skips, risky: this.risky } : null,
      left: { red: this.left("red"), blue: this.left("blue") },
      marks: [...this.marks].flatMap(([pid, set]) => [...set].map(card => ({ card, name: this.players.get(pid)?.name, id: pid }))).concat(this.phase === "guessing" ? this.clue.fakes : []),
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
      paused: !!this.paused, intro: this.paused?.intro ? { wait: this.paused.intro.includes(id), n: this.paused.intro.length } : null,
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
      v: 1, code: this.code, sleep: this.sleep, rev: this.rev, hostId: this.hostId, settings: this.settings, phase: this.phase, used: [...this.used].slice(-800), // kayıt her yayında gider, şişmesin
     
      score: this.score, clueSeq: this.clueSeq, cards: this.cards, turn: this.turn, starting: this.starting, purse: this.purse, pending: this.pending, champion: this.champion, games: this.games, lastStart: this.lastStart,
      bombs: this.bombs, vests: this.vests, swaps: this.swaps, skips: this.skips, seed: this.seed, noteSeq: this.noteSeq,
      stats: [...this.stats.values()], total: [...this.total.values()],
      clue: slim(this.clue), clues: this.clues.map(slim), winner: this.winner, reason: this.reason, last: this.last, objection: this.objection, paused: this.paused,
      remaining: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      players: [...this.players.values()].map(({ id, token, name, team, role, lockedTeam, sawKey, spied, spiedAt, perk, perkState, peek, home, watch }) => ({ id, token, name, team, role, lockedTeam, sawKey, spied, spiedAt, perk, perkState, peek, home, watch }))
    };
  }
  load(d) {
    for (const k of ["rev", "hostId", "settings", "phase", "score", "clueSeq", "cards", "turn", "starting", "winner", "reason", "last", "objection"]) this[k] = d[k];
    this.settings = { clue: "draw", sabotage: true, chaos: false, ink: "normal", race: false, goal: 20, raceTime: 60, elim: true, tabu: false, tabuGoal: 15, tabuTime: 60, tabuSab: true, ...SOLO, series: 1, rotate: true, ...d.settings };
    for (const k of ["bombs", "vests", "swaps", "skips"]) if (d[k]) this[k] = d[k];
    this.sleep = d.sleep || this.sleep; this.seed = d.seed || this.seed; this.noteSeq = d.noteSeq || 0;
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
    if (this.clue) { this.clue.sab ||= []; this.clue.fakes ||= []; }
    const e = this.clue?.endless; if (e && !Sabotage[e.where]?.[e.type]) this.clue.endless = null; // sonradan kaldırılmış sabotaj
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

Race.install(Room.prototype);
Tabu.install(Room.prototype);
Letters.install(Room.prototype);
Tombala.install(Room.prototype);

module.exports = { Room, Rule };
