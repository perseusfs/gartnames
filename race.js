/* Yarış modu: tek şef, herkes kendi başına.
   Buradaki metotlar yalnızca oda Yarış'tayken Room'dakilerin yerine geçer (game.js sonundaki install).
   İçeride şef ve yarışanlar "red", hayaletler "blue" takımında tutulur; çizim, mürekkep ve sabotaj altyapısı aynen çalışır. */
const crypto = require("crypto");
const Ops = require("./public/ops.js");
const Sabotage = require("./public/sabotage.js");

const GOALS = [15, 20, 30, 40], RACE_TIMES = [45, 60, 90];
const KEY = 7;              // şefe görünen renkli kart
const MAX_TARGET = 3;       // en çok hedef
const BLACK = 3, BEST = 2;  // siyah kartın cezası, turun en iyisine ödül
const SHOW = 12;            // sonuç ekranı kaç sn
const KEEP = 3;             // bu kadar kişi kalınca eleme durur
const GHOST_HITS = 3;       // bir turda toplam hayalet sabotajı
const BLINK = 5000;         // sayfasını yenileyen bu kadar beklenir

module.exports = ({ need, shuffle }) => {
  const base = {}; // Room'un özgün metotları, install doldurur
  const ids = r => r.rc.order.filter(id => r.players.has(id));
  const alive = r => ids(r).filter(id => !r.rc.out.includes(id));
  const runners = r => alive(r).filter(id => id !== r.rc.chef);
  const name2 = (r, id) => r.players.get(id)?.name || r.rc?.names[id];
  const name = (r, id) => r.players.get(id)?.name || r.rc.names[id] || "Oyuncu";

  /* Kim nerede: şef, yarışan, hayalet, izleyici */
  function seatAll(r) {
    for (const p of r.players.values()) {
      const ghost = r.rc.out.includes(p.id), racer = r.rc.order.includes(p.id);
      p.team = ghost ? "blue" : racer ? "red" : null;
      p.role = p.id === r.rc.chef ? "spy" : "agent";
      p.sawKey = false; p.lockedTeam = p.team;
    }
  }
  function home(r) { for (const p of r.players.values()) if (p.home) { p.team = p.home.team; p.role = p.home.role; p.home = null; p.lockedTeam = null; p.sawKey = false; } }
  function deal(r) {
    const pool = r.pool();
    let fresh = [...pool.keys()].filter(k => !r.used.has(k));
    if (fresh.length < 25) { r.used.clear(); fresh = [...pool.keys()]; }
    const picked = shuffle(fresh).slice(0, 25), key = shuffle([...Array(KEY).fill("red"), "assassin", ...Array(24 - KEY).fill("neutral")]);
    picked.forEach(k => r.used.add(k));
    r.cards = picked.map((k, i) => ({ word: pool.get(k), color: key[i], revealed: false }));
  }
  function turn(r, chef) {
    r.rc.chef = chef; r.rc.done.push(chef); r.rc.turn++;
    Object.assign(r.rc, { targets: [], picks: {}, locks: {}, hits: {}, result: null, t0: null });
    deal(r); seatAll(r);
    r.turn = "red"; r.phase = "drawing"; r.objection = null; r.paused = null; r.effect = null; r.noises.clear(); r.marks.clear();
    r.clue = { id: ++r.clueSeq, team: "red", by: name(r, chef), word: null, ops: [], number: null, plus: 0, draft: null, draftPlus: 0, guesses: [], sab: [], fakes: [], lost: 0, shield: null, endless: null };
    r.sabotageFrom = r.now() + Sabotage.WARMUP;
    r.setDeadline(r.settings.drawTime);
  }
  /* Sıradaki şef. Herkes birer kez olduysa tur biter; hayatta kal açıksa sonuncu elenir. */
  function advance(r) {
    if (alive(r).length < 3) return win(r, "few");
    const next = () => alive(r).find(id => !r.rc.done.includes(id) && r.players.get(id).connected);
    let id = next();
    if (!id) {
      r.rc.done = []; r.rc.cycle++;
      const left = alive(r);
      if (r.settings.elim && left.length > KEEP) {
        const last = [...left].sort((a, b) => r.rc.scores[a] - r.rc.scores[b] || r.rc.time[b] - r.rc.time[a])[0];
        r.rc.out.push(last);
        r.say("ghost", `${name(r, last)} elendi, artık hayalet`, "bomb");
      }
      id = next() || alive(r)[0];
    }
    turn(r, id);
  }
  function win(r, reason) {
    const list = alive(r).sort((a, b) => r.rc.scores[b] - r.rc.scores[a]);
    r.phase = "over"; r.winner = null; r.reason = reason; r.rc.winner = list[0] || null; r.deadline = null; r.effect = null; r.rc.hits = {};
    if (list[0]) r.rc.wins[list[0]] = (r.rc.wins[list[0]] || 0) + 1;
    r.wins = r.rc.wins;
    r.last = list[0] ? `${r.rc.scores[list[0]]} puanla bitirdi.` : "Oyun bitti.";
  }
  /* Süre doldu ya da herkes kilitledi: hedefler ve seçimler birlikte açılır */
  function resolve(r) {
    const { targets, picks, locks, scores, time } = r.rc, black = r.cards.findIndex(c => c.color === "assassin"), end = Math.max(0, r.now() - r.rc.t0);
    const rows = runners(r).filter(id => r.players.get(id).connected || picks[id]?.length).map(id => {
      const mine = picks[id] || [], good = mine.filter(i => targets.includes(i)).length, hit = mine.includes(black), bad = mine.length - good - (hit ? 1 : 0);
      return { id, name: name(r, id), picks: mine, good, bad, black: hit, net: good - bad - (hit ? BLACK : 0), ms: locks[id] ?? end, locked: id in locks };
    });
    rows.sort((a, b) => b.net - a.net || a.ms - b.ms);
    rows.forEach((x, i) => { x.best = i === 0 && x.net > 0; x.gain = x.net + (x.best ? BEST : 0); scores[x.id] += x.gain; time[x.id] += x.ms; const s = r.rec(r.players.get(x.id)); s.good += x.good; s.wrong += x.bad + (x.black ? 1 : 0); });
    const found = targets.map(i => ({ card: i, n: rows.filter(x => x.picks.includes(i)).length }));
    for (const f of found) f.pts = rows.length && f.n === rows.length ? 2 : f.n && f.n * 2 >= rows.length ? 1 : 0;
    const gain = found.reduce((n, f) => n + f.pts, 0);
    scores[r.rc.chef] += gain;
    r.rc.result = { rows, found, chef: { id: r.rc.chef, name: name(r, r.rc.chef), gain }, black };
    for (const i of [...targets, black]) r.cards[i].revealed = true;
    r.clue.guesses = targets.map(i => ({ word: r.cards[i].word, color: "red" }));
    r.phase = "reveal"; r.effect = null; r.rc.hits = {}; r.last = null; r.setDeadline(SHOW);
  }
  function after(r) {
    const s = r.rc.scores, top = alive(r).sort((a, b) => s[b] - s[a]);
    if (s[top[0]] >= r.settings.goal && s[top[0]] !== s[top[1]]) return win(r, "goal"); // eşitlikte bir tur daha
    advance(r);
  }
  const here = (r, p) => p.connected || r.now() - (p.goneAt ?? -Infinity) < BLINK;
  const allLocked = r => { const w = runners(r).filter(id => here(r, r.players.get(id))); return w.length > 0 && w.every(id => id in r.rc.locks); };
  function chefOf(r, id) { const p = r.drawer(id); need(p, "Şu anda ipucu veremezsin."); need(!r.frozen, "Kalem rakipte, birazdan geri gelecek."); return p; }

  const methods = {
    begin() {
      const list = [...this.players.values()].filter(p => p.connected && !p.watch);
      need(list.length >= 3, "Yarış için en az 3 kişi gerekiyor.");
      need(this.pool().size >= 25, "En az 25 kelime gerekiyor. Daha çok kategori seç ya da zorluğu değiştir.");
      const wins = this.wins || {};
      home(this); this.reset();
      for (const p of this.players.values()) p.home = { team: p.team, role: p.role };
      const order = shuffle(list.map(p => p.id)), zero = () => Object.fromEntries(order.map(id => [id, 0]));
      this.rc = { order, out: [], done: [], chef: null, turn: 0, cycle: 1, scores: zero(), time: zero(), names: Object.fromEntries(list.map(p => [p.id, p.name])), wins };
      for (const p of this.players.values()) p.perk = p.perkState = p.peek = null;
      for (const p of list) this.rec(p);
      advance(this);
    },
    start(id) { this.host(id); need(!this.playing, "Oyun zaten sürüyor."); this.begin(); },
    toLobby(id) { this.host(id); home(this); this.rc = null; base.toLobby.call(this, id); },
    shuffleTeams() { need(false, "Yarışta takım yok."); },
    seat() { need(false, "Yarışta takım yok."); },
    skip(id) {
      this.host(id); need(this.playing, "Oyun sürmüyor.");
      if (this.phase === "reveal") return after(this);
      this.last = "Oda sahibi sırayı geçti."; advance(this);
    },
    addPlayer(n) {
      const p = base.addPlayer.call(this, n);
      if (this.rc && this.playing) { // geç gelen: sıfırdan yarışa girer, eleme açıksa hayalet olur
        p.home = { team: null, role: "agent" };
        this.rc.order.push(p.id); this.rc.scores[p.id] = this.rc.time[p.id] = 0; this.rc.names[p.id] = p.name;
        if (this.settings.elim) this.rc.out.push(p.id);
        seatAll(this);
      }
      return p;
    },
    removePlayer(id) {
      base.removePlayer.call(this, id);
      if (!this.rc || !this.playing) return;
      if (alive(this).length < 3) return win(this, "few");
      if (this.rc.chef === id && this.phase !== "reveal") { this.last = "Şef odadan çıktı, sıra geçti."; advance(this); } else this.nudge();
    },
    /* Kopan biri beklenmesin */
    nudge() { if (this.rc && this.phase === "guessing" && !this.paused && allLocked(this)) resolve(this); },
    /* Şef, kendi yedi kartından 1-3 hedef seçer */
    aimTarget(id, card) {
      chefOf(this, id);
      const c = Number.isInteger(card) ? this.cards[card] : null, t = this.rc.targets;
      need(c && c.color === "red", "Yalnızca renkli kartlardan seç.");
      if (t.includes(card)) t.splice(t.indexOf(card), 1);
      else { need(t.length < MAX_TARGET, `En çok ${MAX_TARGET} hedef seçebilirsin.`); t.push(card); }
    },
    submit(id, _n, text) {
      const p = chefOf(this, id);
      need(this.rc.targets.length, "Önce hedef kartlarını seç.");
      if (this.words) this.clue.word = this.checkWord(text, p);
      else need(Ops.hasInk(this.clue.ops), "Önce bir şey çiz.");
      this.publish();
    },
    publish() {
      this.clue.number = this.rc.targets.length; this.clues.push(this.clue);
      this.phase = "guessing"; this.effect = null; this.last = null; this.clue.endless = null;
      this.rc.t0 = this.now(); this.sabotageFrom = this.now() + Sabotage.WARMUP;
      this.setDeadline(this.settings.raceTime);
    },
    guesser(id) {
      need(!this.paused, "Oyun durduruldu.");
      need(this.phase === "guessing" && runners(this).includes(id), "Şu anda tahmin sırası sende değil.");
      need(!(id in this.rc.locks), "Kilitledin, artık değişmez.");
      return this.players.get(id);
    },
    mark(id, card) {
      this.guesser(id);
      need(Number.isInteger(card) && this.cards[card], "Geçersiz kart.");
      const mine = this.rc.picks[id] ||= [], max = this.clue.number;
      if (mine.includes(card)) mine.splice(mine.indexOf(card), 1);
      else { if (max === 1) mine.length = 0; need(mine.length < max, `En çok ${max} kart seçebilirsin.`); mine.push(card); }
    },
    lock(id, clueId) {
      this.guesser(id); need(clueId === this.clue.id, "Tur değişti.");
      this.rc.locks[id] = this.now() - this.rc.t0;
      this.nudge();
    },
    reveal() { need(false, "Yarışta kartlar süre bitince açılır."); },
    pass() { need(false, "Yarışta kilitle düğmesini kullan."); },
    canObject() { return false; },
    setDraft() {},
    chosen() { return this.rc.targets.length > 0; },
    dryNote() { return "Mürekkep bitti. Hedef seçmek için 5 saniye."; },
    sendDry() { this.publish(); this.last = "Mürekkep bitti, ipucu gönderildi."; },
    timeout() {
      if (!this.playing || !this.deadline || this.now() < this.deadline) return false;
      if (this.phase === "reveal") after(this);
      else if (this.phase === "guessing") resolve(this);
      else if (!this.words && Ops.hasInk(this.clue.ops) && this.rc.targets.length) this.publish();
      else { this.last = `${name(this, this.rc.chef)} süresinde ipucu veremedi, sıra geçti.`; advance(this); }
      return true;
    },
    pause(id) {
      this.host(id);
      if (this.paused) return this.resume();
      need(this.phase !== "reveal", "Sonuçlar açılırken durdurulmaz.");
      const t = this.now(), hits = Object.fromEntries(Object.entries(this.rc.hits).map(([k, h]) => [k, h.until ? { ...h, left: h.until - t } : h]));
      base.pause.call(this, id);
      this.paused.at = t; this.paused.hits = hits; this.rc.hits = {};
    },
    resume() {
      const { at, hits } = this.paused, t = this.now();
      base.resume.call(this);
      if (this.rc.t0 !== null) this.rc.t0 += t - at;
      this.rc.hits = Object.fromEntries(Object.entries(hits || {}).filter(([, h]) => !h.until || h.left > 0).map(([k, h]) => [k, h.until ? { ...h, until: t + h.left } : h]));
    },

    /* ---- hayaletler ---- bedava, tur başına bir sabotaj. Çizerken şefe, tahminde seçtikleri yarışana. */
    saboteur(id, phase, clueId) {
      need((phase ? this.phase === phase : ["drawing", "guessing"].includes(this.phase)) && !this.paused && clueId === this.clue.id, "Şu anda sabotaj yapılamaz.");
      need(this.rc.out.includes(id), "Sabotajı yalnızca elenenler atar.");
      return this.players.get(id);
    },
    usable(where, type) { return Sabotage[where][type].cost < Sabotage.HEAVY && type !== "isaret" && base.usable.call(this, where, type); },
    sabotage(id, type, clueId, at, who) {
      const p = this.saboteur(id, null, clueId), where = this.stage, list = Sabotage[where];
      need(Object.hasOwn(list, type) && this.usable(where, type) && this.hand(p).includes(type), "Bu sabotaj elinde yok.");
      need(where !== "draw" || Ops.hasInk(this.clue.ops), "Çizmeye başlasın, sonra sabote et.");
      need(where === "draw" || this.now() >= this.sabotageFrom, "Biraz düşünsün, sonra sabote et.");
      need(!this.clue.sab.some(x => x.id === id), "Bu turda sabotajını attın.");
      need(this.clue.sab.length < GHOST_HITS, `Bu turda ${GHOST_HITS} sabotaj atıldı.`);
      const d = list[type];
      if (where === "agent") {
        need(runners(this).includes(who), "Kime atacağını seç.");
        need(!(who in this.rc.locks), "O kilitledi, sabotaj işe yaramaz.");
        need(!this.rc.hits[who], "Ona zaten bir sabotaj atıldı.");
        at = this.target(d, at);
        this.rc.hits[who] = { where, type, by: p.name, cards: type === "not" ? at : undefined, ...(d.endless ? {} : { until: this.now() + (d.ms || Sabotage.DURATION) }) };
      } else {
        need(d.endless ? !this.endless : !this.liveEffect, "Bir sabotaj zaten sürüyor.");
        this.launch(where, type, p.name, 0, { who: id, at: this.target(d, at) });
      }
      this.clue.sab.push({ id, type, where, who }); this.rec(p).sab++;
    },
    sabotageView(me) {
      if (!["drawing", "guessing"].includes(this.phase)) return null;
      const t = this.now(), hit = this.phase === "guessing" ? this.rc.hits[me?.id] : null, e = this.phase === "drawing" ? this.liveEffect : hit?.until > t ? hit : null, end = this.phase === "drawing" ? this.endless : hit && !hit.until ? hit : null;
      const ghost = me && this.rc.out.includes(me.id), used = this.clue.sab.some(x => x.id === me?.id);
      return {
        free: true, effect: e && { where: e.where, type: e.type, by: e.by, who: e.who, cards: e.cards, remaining: e.until - t },
        endless: end && { where: end.where, type: end.type, by: end.by },
        openIn: this.stage !== "draw" ? Math.max(0, this.sabotageFrom - t) : 0,
        purse: { red: 0, blue: 0 }, stage: this.stage, used: [], teamLeft: GHOST_HITS - this.clue.sab.length, blocked: null,
        mine: ghost ? { hand: this.hand(me), heavy: [], draw: used ? 0 : 1, sound: Sabotage.SOUNDS - (this.noises.get(me.id)?.count || 0), prey: runners(this).filter(id => !(id in this.rc.locks) && !this.rc.hits[id]) } : null
      };
    },

    view(id) {
      const v = base.view.call(this, id), rc = this.rc;
      v.wins = Object.entries(this.wins || {}).map(([pid, n]) => ({ name: name2(this, pid), n })).filter(x => x.name).sort((a, b) => b.n - a.n);
      if (!rc) return v;
      const chef = id === rc.chef, open = this.phase === "reveal" || this.phase === "over", mine = rc.picks?.[id] || [];
      v.cards = this.cards.map((c, i) => ({ word: c.word, revealed: c.revealed, color: open ? (c.revealed ? c.color : null) : chef && this.playing ? c.color : null }));
      v.marks = this.phase === "guessing" ? mine.map(card => ({ card, name: "", id })) : [];
      v.guessesLeft = null; v.canPass = false; v.owed = null; v.next = v.total = undefined; v.champion = null;
      v.race = {
        chef: rc.chef, order: ids(this), out: rc.out, scores: rc.scores, turn: rc.turn, cycle: rc.cycle, max: this.clue?.number || MAX_TARGET,
        locked: this.phase === "guessing" ? ids(this).filter(x => x in rc.locks) : [],
        targets: chef || open ? rc.targets : null, result: open ? rc.result : null, winner: rc.winner ? { id: rc.winner, name: name(this, rc.winner) } : null
      };
      return v;
    },
    save() { const s = base.save.call(this); return { ...s, wins: this.wins, rc: this.rc && { ...this.rc, hits: {}, t0: this.rc.t0 === null ? null : this.now() - this.rc.t0 } }; },
    load(d) {
      base.load.call(this, d);
      this.rc = d.rc || null; this.wins = d.wins || {};
      if (this.rc && typeof this.rc.t0 === "number") this.rc.t0 = this.now() - this.rc.t0;
    }
  };

  function install(proto) {
    for (const [k, fn] of Object.entries(methods)) {
      base[k] = proto[k];
      proto[k] = k === "load" ? function (d) { return (d.settings?.race ? fn : base.load).call(this, d); }
        : function (...a) { return this.race ? fn.apply(this, a) : base[k] ? base[k].apply(this, a) : k === "nudge" ? undefined : need(false, "Bu yalnızca Yarış modunda var."); };
    }
  }
  return { install, GOALS, RACE_TIMES, BLINK };
};
