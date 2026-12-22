/* Oyun kuralları. Ağdan bağımsızdır; server.js yalnızca buradaki metotları çağırır. */
const crypto = require("crypto");
const Ops = require("./public/ops.js");
const { parseCustom, norm, loadHard } = require("./words.js");

const TEAMS = ["red", "blue"];
const TEAM_NAME = { red: "Kırmızı", blue: "Mavi" };
const COLOR_NAME = { red: "kırmızı", blue: "mavi", neutral: "tarafsız", assassin: "suikastçı" };
const UNLIMITED = -1;
const TIMES = { draw: [60, 90, 120, 180, 0], guess: [60, 90, 120, 180, 0] };
const BONUS = [0, 10, 15, 30];
const LEVELS = ["easy", "mixed", "hard"];
const OBJECTION_TIME = 20;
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
    this.settings = { drawTime: 90, guessTime: 120, bonus: 15, level: "mixed", categories: categories.map(c => c.id), custom: [] };
    this.phase = "lobby"; // lobby | drawing | guessing | over
    this.used = new Set();
    this.score = { red: 0, blue: 0 };
    this.rev = 0;            // her yayında artar; kayıtların hangisi yeni, buradan anlaşılır
    this.missing = new Set(); // yeniden başlatma sonrası çizimi henüz gelmemiş ipuçları
    this.clueSeq = 0;
    this.reset();
  }
  reset() {
    this.cards = []; this.turn = null; this.starting = null; this.clue = null; this.clues = [];
    this.deadline = null; this.winner = null; this.reason = null; this.marks = new Map(); this.last = null; this.objection = null;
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
      name: final, team: null, role: "agent", connected: true, lockedTeam: null, sawKey: false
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
  get playing() { return this.phase === "drawing" || this.phase === "guessing"; }

  seat(id, team, role) {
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
        need(!cur.connected, `${TEAM_NAME[team]} takımın şefi zaten ${cur.name}.`);
        cur.team = null; cur.role = "agent";
      }
    }
    p.team = team; p.role = role; this.marks.delete(id);
    if (this.playing) { p.lockedTeam = team; if (role === "spy") p.sawKey = true; }
  }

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
  start(id) {
    this.host(id);
    need(!this.playing, "Oyun zaten sürüyor.");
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
    this.reset();
    this.starting = TEAMS[crypto.randomInt(2)];
    const key = shuffle([...Array(9).fill(this.starting), ...Array(8).fill(other(this.starting)), ...Array(7).fill("neutral"), "assassin"]);
    this.cards = picked.map((k, i) => ({ word: pool.get(k), color: key[i], revealed: false }));
    for (const p of this.players.values()) { p.lockedTeam = p.team; p.sawKey = p.role === "spy" && !!p.team; }
    this.beginTurn(this.starting);
  }
  toLobby(id) {
    this.host(id); this.phase = "lobby"; this.reset();
    for (const p of [...this.players.values()]) if (!p.connected) this.removePlayer(p.id);
  }
  skip(id) {
    this.host(id); need(this.playing, "Oyun sürmüyor.");
    this.endTurn("Oda sahibi sırayı geçti.");
  }

  resetScore(id) { this.host(id); this.score = { red: 0, blue: 0 }; }

  /* ---- itiraz ----
     Rakip şef, çizimde harf ya da rakam görürse ipucu başına bir kez itiraz eder. Süre durur.
     Çizen şef kabul ederse ya da süresinde yanıt vermezse sıra geçer; reddederse oyun sürer. */
  canObject(id) {
    const p = this.players.get(id);
    return this.playing && !this.objection && !this.clue.objected && !!p && p.role === "spy" && p.team === other(this.turn);
  }
  object(id) {
    need(this.canObject(id), "Şu anda itiraz edemezsin.");
    need(Ops.hasInk(this.clue.ops), "Henüz çizim yok.");
    this.clue.objected = true;
    this.objection = { by: this.players.get(id).name, paused: this.deadline ? Math.max(0, this.deadline - this.now()) : null };
    this.marks.clear();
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

  /* ---- tur ---- */
  beginTurn(team) {
    this.turn = team; this.phase = "drawing"; this.marks.clear();
    this.clue = { id: ++this.clueSeq, team, by: this.spy(team)?.name || "", ops: [], number: null, draft: null, guesses: [] };
    this.setDeadline(this.settings.drawTime);
  }
  setDeadline(sec) { this.deadline = sec ? this.now() + sec * 1000 : null; }
  endTurn(text) {
    if (this.clue.number === null) this.clues = this.clues.filter(c => c !== this.clue);
    this.last = text; this.objection = null;
    this.beginTurn(other(this.turn));
  }
  drawer(id) {
    const p = this.players.get(id);
    return this.phase === "drawing" && !this.objection && p && p.team === this.turn && p.role === "spy" ? p : null;
  }
  draw(id, clueId, m) {
    if (!this.drawer(id) || clueId !== this.clue.id) return null; // geç kalmış çizgi: sessizce yok say
    return Ops.apply(this.clue.ops, m);
  }
  setDraft(id, n) {
    if (this.drawer(id) && validNumber(n)) this.clue.draft = n;
  }
  submit(id, n) {
    const p = this.drawer(id);
    need(p, "Şu anda ipucu veremezsin.");
    need(validNumber(n), "Önce kaç kart olduğunu seç.");
    need(Ops.hasInk(this.clue.ops), "Önce bir şey çiz.");
    this.publish(n);
  }
  publish(n) {
    this.clue.number = n;
    this.clue.by = this.spy(this.turn)?.name || this.clue.by;
    this.clues.push(this.clue);
    this.phase = "guessing";
    this.last = null;
    this.setDeadline(this.settings.guessTime);
  }
  guessesLeft() {
    if (this.phase !== "guessing") return null;
    return this.clue.number > 0 ? this.clue.number + 1 - this.clue.guesses.length : UNLIMITED;
  }
  guesser(id) {
    const p = this.players.get(id);
    need(!this.objection, "İtiraz yanıtlanıyor, biraz bekle.");
    need(this.phase === "guessing" && p && p.team === this.turn && p.role === "agent", "Şu anda tahmin sırası sende değil.");
    return p;
  }
  mark(id, card) {
    this.guesser(id);
    need(Number.isInteger(card) && this.cards[card] && !this.cards[card].revealed, "Bu kart zaten açık.");
    if (this.marks.get(id) === card) this.marks.delete(id); else this.marks.set(id, card);
  }
  reveal(id, index, clueId) {
    const p = this.guesser(id);
    need(clueId === this.clue.id, "Tur değişti.");
    const card = Number.isInteger(index) ? this.cards[index] : null;
    need(card && !card.revealed, "Bu kart zaten açık.");
    card.revealed = true;
    for (const [pid, c] of this.marks) if (c === index) this.marks.delete(pid);
    this.clue.guesses.push({ word: card.word, color: card.color });
    const said = `${p.name}, “${card.word}” kartını açtı: ${COLOR_NAME[card.color]}.`;
    if (card.color === "assassin") return this.finish(other(this.turn), "assassin", said);
    for (const t of [this.turn, other(this.turn)]) if (!this.left(t)) return this.finish(t, "words", said);
    if (card.color !== this.turn) return this.endTurn(said);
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
    else if (Ops.hasInk(this.clue.ops)) { this.publish(this.clue.draft ?? 1); this.last = "Çizim süresi doldu, ipucu gönderildi."; }
    else this.endTurn("Süre doldu, çizim yapılmadı.");
    return true;
  }
  finish(winner, reason, text) {
    this.phase = "over"; this.winner = winner; this.reason = reason; this.last = text; this.score[winner]++;
    this.deadline = null; this.marks.clear();
  }
  left(team) { return this.cards.filter(c => c.color === team && !c.revealed).length; }

  /* Bir oyuncunun görmeye hakkı olan her şey. Gizli renkler yalnızca şeflere gider. */
  view(id) {
    const me = this.players.get(id);
    const key = this.phase === "over" || (this.playing && me?.team && me.role === "spy");
    const drawing = this.phase === "drawing";
    return {
      code: this.code, me: id, hostId: this.hostId, phase: this.phase, turn: this.turn, starting: this.starting,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, role: p.role, connected: p.connected })),
      locked: me && this.playing ? { team: me.lockedTeam, sawKey: me.sawKey } : null,
      settings: this.settings, poolSize: this.phase === "lobby" ? this.pool().size : undefined,
      cards: this.cards.map(c => ({ word: c.word, revealed: c.revealed, color: c.revealed || key ? c.color : null })),
      left: { red: this.left("red"), blue: this.left("blue") },
      marks: [...this.marks].map(([pid, card]) => ({ card, name: this.players.get(pid)?.name, id: pid })),
      clue: this.clue && this.phase !== "over" ? { id: this.clue.id, number: this.clue.number, draft: drawing && this.drawer(id) ? this.clue.draft : null } : null,
      clues: this.clues.map(c => ({ id: c.id, team: c.team, by: c.by, number: c.number, guesses: c.guesses, invalid: !!c.invalid })),
      score: this.score,
      objection: this.objection ? { by: this.objection.by, mine: me?.team === this.turn && me.role === "spy" } : null,
      canObject: this.canObject(id),
      guessesLeft: this.guessesLeft(), canPass: this.phase === "guessing" && this.clue.guesses.length > 0,
      remaining: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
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
      score: this.score, clueSeq: this.clueSeq, cards: this.cards, turn: this.turn, starting: this.starting,
      clue: slim(this.clue), clues: this.clues.map(slim), winner: this.winner, reason: this.reason, last: this.last, objection: this.objection,
      remaining: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      players: [...this.players.values()].map(({ id, token, name, team, role, lockedTeam, sawKey }) => ({ id, token, name, team, role, lockedTeam, sawKey }))
    };
  }
  load(d) {
    for (const k of ["rev", "hostId", "settings", "phase", "score", "clueSeq", "cards", "turn", "starting", "winner", "reason", "last", "objection"]) this[k] = d[k];
    this.used = new Set(d.used); this.marks = new Map();
    this.deadline = d.remaining === null ? null : this.now() + Math.max(d.remaining, 15_000);
    const have = this.drawings();
    this.clues = d.clues.map(c => ({ ...c, ops: have[c.id] || [] }));
    this.clue = d.clue && (this.clues.find(c => c.id === d.clue.id) || { ...d.clue, ops: have[d.clue.id] || [] });
    this.missing = new Set([...this.clues, this.clue].filter(c => c && !have[c.id]).map(c => c.id));
    for (const p of d.players) this.players.set(p.id, { ...p, connected: false, ...pick(this.players.get(p.id)) });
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
