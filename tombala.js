/* Tombala: 100 numaralı kağıttan biri seçilir (seçmeyene rastgele gelir), torbadan 1-90 arası sayı çıkar; kimsede olmayan da çıkar.
   Sayı tek kişideyse kaçırmadan kendi kapatır. Birden çok kişideyse o kişiler kısa bir düelloya girer:
   kazanan sayıyı kapatır, kaybedenlerin sayısı torbaya geri döner.
   Harf ailesinin içinde yaşar (settings.letters + letterKind "tombala"); durumu this.tm'de tutulur. */
const crypto = require("crypto");
const Tom = require("./public/tombala-data.js");

const READY = 5, SHOW = 9;                 // kartına bakma, el sonu ekranı (sn)
const STEP = [5500, 2800], FASTER = 90;    // tek kişilik sayının süresi: ilk, en kısa, her sayıda kısalma (ms)
const SPIN = 4000;                         // toplar döner, sayı henüz belli değildir; son üç saniyesi 3-2-1 (ms)
const FRONT = 1100;                        // çıkan top öne gelir, düello ondan sonra açılır
const LEAD = [2400, 1700];                        // düello başlamadan: sayı ve kimlerin yarıştığı görünür
const SLACK = 700;                         // ağ gecikmesi payı: herkesin süresi kendi ekranından ölçülür
const DRY = 16;                            // üst üste bu kadar sayı kapanmazsa el biter
const REST = 4;                            // torbaya dönen sayı en az bu kadar sayı bekler

const BLANK = [.22, 2000];                 // kimsede olmayan sayı: en çok her üç sayıdan biri, ekranda kalma süresi (ms)

module.exports = ({ need, shuffle }) => {
  const prev = {};
  const rnd = (a, b) => a + crypto.randomInt(b - a + 1), one = a => a[crypto.randomInt(a.length)];
  const inn = r => r.tm.order.filter(id => r.players.has(id));
  const on = (r, id) => !!r.players.get(id)?.connected;
  const name = (r, id) => r.players.get(id)?.name || r.tm.names[id] || "Oyuncu";
  const open = (r, id, n) => r.tm.cards[id]?.includes(n) && !r.tm.done[id].includes(n);
  const owners = (r, n) => inn(r).filter(id => open(r, id, n));
  const row = (card, i) => card.slice(i * 9, i * 9 + 9).filter(Boolean);
  const rows = (r, id) => [0, 1, 2].filter(i => row(r.tm.cards[id], i).every(n => r.tm.done[id].includes(n))).length;

  const slips = r => (r.slips ||= {});
  function home(r) { for (const p of r.players.values()) if (p.home) { p.team = p.home.team; p.role = p.home.role; p.home = null; p.lockedTeam = null; p.sawKey = false; } }

  function deal(r) {
    const l = r.tm; l.n++; l.order = shuffle([...r.players.values()].filter(p => !p.watch && (p.connected || l.order.includes(p.id)))).map(p => p.id);
    for (const id of l.order) { l.names[id] = r.players.get(id).name; l.scores[id] ??= 0; l.tally[id] ??= { duel: 0, win: 0, full: 0 }; }
    for (const p of r.players.values()) { p.team = l.order.includes(p.id) ? "red" : null; p.role = "agent"; p.lockedTeam = p.team; p.sawKey = false; }
    l.cards = {}; l.done = {}; l.nos = {}; l.blank = []; const free = shuffle(Array.from({ length: Tom.COUNT }, (_, i) => i + 1).filter(n => !Object.values(slips(r)).includes(n)));
    for (const id of l.order) { const no = slips(r)[id] ||= free.pop(); l.nos[id] = no; l.cards[id] = [...Tom.CARDS[no]]; l.done[id] = []; }
    l.first = l.second = null; l.balls = []; l.ball = null; l.dry = 0; l.result = null; l.duels = [];
    r.phase = "ready"; r.paused = null; r.setDeadline(READY);
  }

  /* ---- torba ---- */
  function draw(r) { const l = r.tm; r.phase = "letters"; l.said = l.ball?.done && !l.ball.duel ? { n: l.ball.n, name: l.ball.done.name, id: l.ball.done.id, none: l.ball.done.none } : null; l.ball = null; l.spin = true; l.spinAt = r.now(); r.deadline = r.now() + SPIN; }
  function pull(r) {
    r.tm.spin = false;
    const l = r.tm, none = Array.from({ length: 90 }, (_, i) => i + 1).filter(n => !l.blank.includes(n) && !l.balls.includes(n) && !inn(r).some(id => l.cards[id].includes(n)));
    if (none.length && crypto.randomInt(1000) < 1000 * Math.min(BLANK[0], none.length / 90 * 1.5)) { const n = one(none); l.blank.push(n); l.balls.push(n); r.phase = "letters"; l.ball = { id: ++l.seq, n, at: r.now(), duel: null, done: null, none: true }; r.deadline = r.now() + BLANK[1]; return; }
    const all = [...new Set(inn(r).flatMap(id => l.cards[id].filter(n => n && !l.done[id].includes(n))))], live = all.filter(n => owners(r, n).some(id => on(r, id)));
    let bag = (live.length ? live : all), rest = bag.filter(n => !l.balls.slice(-REST).includes(n)); if (rest.length) bag = rest;
    const shared = bag.filter(n => owners(r, n).filter(id => on(r, id)).length > 1), n = one(shared.length && crypto.randomInt(10) < 6 ? shared : bag), who = owners(r, n).filter(id => on(r, id));
    l.balls.push(n); r.phase = "letters"; l.ball = { id: ++l.seq, n, at: r.now(), duel: null, done: null };
    if (who.length > 1) { l.ball.duel = duel(r, n, who); r.deadline = l.ball.duel.from + Tom.DUELS[l.ball.duel.type].len; }
    else r.deadline = r.now() + Math.max(STEP[1], STEP[0] - l.balls.length * FASTER) + 400;
  }
  function near(v, low = 0) { const s = new Set([v]); while (s.size < 4) { const x = v + rnd(-6, 6); if (x > low) s.add(x); } return shuffle([...s]); }
  function duel(r, n, who) {
    const l = r.tm, left = Object.keys(Tom.DUELS).filter(t => !l.duels.includes(t)), type = one(left.length ? left : Object.keys(Tom.DUELS).filter(t => t !== l.duels.at(-1)));
    if (!left.length) l.duels = []; l.duels.push(type); // hepsi bir kez çıkmadan tekrar etmez
    const d = { type, in: who, from: r.now() + FRONT + LEAD[l.balls.length > 20 ? 1 : 0], // oyuna alışınca geri sayım kısalır
       got: {}, ask: {}, right: null };
    if (type === "refleks") d.ask.go = rnd(1200, 4800);
    if (type === "islem") { const k = crypto.randomInt(3), a = k === 2 ? rnd(3, 9) : rnd(12, 49), b = k === 2 ? rnd(4, 12) : k ? rnd(5, a - 3) : rnd(8, 39); d.right = k === 2 ? a * b : k ? a - b : a + b; d.ask = { text: `${a} ${"+−×"[k]} ${b}`, opts: near(d.right) }; }
    if (type === "say") {
      d.right = rnd(7, 13); const cells = shuffle([...Array(40).keys()]).slice(0, d.right + rnd(8, 14)); // 10x4 ızgara, biraz kaydırılmış
      d.ask = { items: cells.map((c, i) => [i < d.right ? 1 : 0, Math.round((c % 10) * 9.4 + rnd(3, 6)), Math.round(Math.floor(c / 10) * 23 + rnd(9, 16)), rnd(-25, 25)]).sort((a, b) => a[1] - b[1]), opts: near(d.right, 3) };
    }
    if (type === "bul") { const s = new Set([n]), near2 = shuffle([...Array(90).keys()].map(x => x + 1).filter(x => x !== n)).sort((a, b) => like(b, n) - like(a, n)); for (const x of near2) if (s.size < 28) s.add(x); d.right = n; d.ask.grid = shuffle([...s]); }
    if (type === "durdur") d.ask.target = rnd(35, 70) * 100;
    return d;
  }
  const like = (x, n) => [...String(x)].filter(c => String(n).includes(c)).length;

  /* ---- sayının sonucu ---- */
  function close(r, id, n) {
    const l = r.tm; l.done[id].push(n); l.dry = 0; const c = rows(r, id), won = [];
    if (c >= 1 && !l.first) { l.first = id; l.scores[id] += Tom.PTS.first; won.push("first"); }
    if (c >= 2 && !l.second) { l.second = id; l.scores[id] += Tom.PTS.second; won.push("second"); }
    if (c === 3) { l.scores[id] += Tom.PTS.full; l.tally[id].full++; won.push("full"); }
    return won;
  }
  function settle(r) { // düello bitti ya da tek kişilik sayının süresi doldu
    const l = r.tm, b = l.ball, d = b.duel; let id = null, list = null;
    if (d) {
      list = d.in.filter(x => r.players.has(x)).map(x => ({ id: x, name: name(r, x), ...(d.got[x] || { ok: false, ms: null }) })).sort((x, y) => y.ok - x.ok || (x.off ?? x.ms ?? 1e9) - (y.off ?? y.ms ?? 1e9));
      for (const x of list) if (l.tally[x.id]) l.tally[x.id].duel++;
      if (list[0]?.ok) { id = list[0].id; l.tally[id].win++; }
    }
    finish(r, id, list);
  }
  function finish(r, id, list = null) {
    const l = r.tm, b = l.ball; if (!id && !b.none) l.dry++;
    b.done = { none: !!b.none, id, name: id && name(r, id), list, won: id ? close(r, id, b.n) : [] };
    r.deadline = r.now() + (b.done.won.length ? 3200 : list ? (l.balls.length > 20 ? 2000 : 2700) : id ? 350 : 500);
  }
  function endHand(r) {
    const l = r.tm, id = l.ball?.done?.won.includes("full") ? l.ball.done.id : null;
    l.result = { id, name: id && name(r, id), first: l.first && { id: l.first, name: name(r, l.first) }, second: l.second && { id: l.second, name: name(r, l.second) } };
    r.phase = "reveal"; r.setDeadline(SHOW);
  }
  function after(r) {
    const l = r.tm; if (r.phase === "ready") return draw(r);
    if (r.phase === "reveal") {
      const s = l.scores, top = ranked(r); if (top.length < 2) return win(r);
      return l.n >= r.settings.tomRounds && s[top[0]] !== s[top[1]] ? win(r) : deal(r); // eşitlikte bir el daha
    }
    if (!l.ball) return l.spin ? pull(r) : draw(r);
    if (!l.ball.done) return settle(r);
    if (l.ball.done.won.includes("full") || l.dry >= DRY) return endHand(r);
    draw(r);
  }
  const ranked = r => inn(r).sort((a, b) => r.tm.scores[b] - r.tm.scores[a]);
  function win(r) {
    const l = r.tm, id = ranked(r)[0]; r.phase = "over"; r.winner = null; r.deadline = null; r.paused = null; r.last = null; r.reason = "goal"; l.ball = null;
    l.winner = id ? { id, name: name(r, id) } : null; if (id) r.wins[id] = (r.wins[id] || 0) + 1;
  }
  /* Hepsi cevapladıysa bekleme. İlk doğru cevaptan sonra yalnızca gecikme payı kadar beklenir. */
  function check(r) {
    const d = r.tm.ball.duel, live = d.in.filter(x => on(r, x)), good = Object.values(d.got).some(x => x.ok);
    if (live.every(x => d.got[x])) return settle(r);
    if (good && d.type !== "durdur") r.deadline = Math.min(r.deadline, r.now() + SLACK);
  }

  const methods = {
    begin() {
      const list = [...this.players.values()].filter(p => p.connected && !p.watch); need(list.length >= 2, "Tombala için en az 2 kişi gerekiyor.");
      const wins = this.wins || {}; home(this); this.reset(); this.wins = wins; this.lt = null;
      for (const p of this.players.values()) { p.home = { team: p.team, role: p.role }; p.perk = p.perkState = p.peek = null; }
      this.tm = { n: 0, seq: 0, order: list.map(p => p.id), names: {}, scores: {}, tally: {}, winner: null }; deal(this);
    },
    toLobby(id) { this.host(id); home(this); this.tm = null; prev.toLobby.call(this, id); },
    /* Kağıt seçme: lobide, oyun sonunda ya da izlerken. Bir kağıt tek kişinindir; no 0 ise bırakır. */
    slip(id, no) {
      const p = this.players.get(id), s = slips(this); need(p && !p.watch, "İzlerken kağıt seçilmez."); need(!(this.tm && ["ready", "letters"].includes(this.phase) && this.tm.order.includes(id)), "Oyun sürerken kağıt değişmez.");
      if (no === 0) { delete s[id]; return; } need(Number.isInteger(no) && Tom.CARDS[no], "Böyle bir kağıt yok.");
      const who = Object.keys(s).find(x => x !== id && s[x] === no && this.players.has(x)); need(!who, `${no} numarayı ${this.players.get(who)?.name} aldı.`); s[id] = no;
    },
    addPlayer(n) { const p = prev.addPlayer.call(this, n); if (this.tm && this.playing) p.home = { team: null, role: "agent" }; return p; }, // sonraki elde kart alır
    removePlayer(id) {
      prev.removePlayer.call(this, id); delete slips(this)[id]; if (!this.tm || !this.playing) return; if (inn(this).length < 2) return win(this);
      const d = this.tm.ball?.duel; if (this.phase === "letters" && !this.paused && d && !this.tm.ball.done) check(this);
    },
    nudge() { return false; },
    skip(id) { this.host(id); need(this.playing, "Oyun sürmüyor."); this.paused = null; after(this); },
    word() { need(false, "Tombalada kelime yazılmaz."); }, hit() { need(false, "Tombalada sabotaj yok."); }, vouch() { return false; },
    /* Kartta sayıya ya da düelloda cevaba dokunma. ms: düellonun başından beri geçen süre, oyuncunun kendi ekranında */
    tap(id, x) {
      const l = this.tm, b = l?.ball; need(l && this.phase === "letters" && !this.paused && b && this.players.has(id), "Şu anda olmaz."); if (b.done || !x || x.ball !== b.id) return { late: true };
      const d = b.duel;
      if (!d) { if (x.n !== b.n || !open(this, id, b.n)) return { miss: true }; finish(this, id); return { right: true }; }
      if (!d.in.includes(id) || d.got[id]) return { late: true };
      const real = this.now() - d.from, ms = Math.round(Math.min(real, Math.max(real - SLACK, Number.isFinite(x.ms) ? x.ms : real))); if (real < -200) return { late: true };
      if (d.type === "refleks") { const t = ms - d.ask.go; d.got[id] = t < 60 ? { ok: false, early: true, ms: null } : { ok: true, ms: t }; }
      else if (d.type === "durdur") d.got[id] = { ok: true, ms, off: Math.abs(ms - d.ask.target) };
      else d.got[id] = { ok: x.v === d.right, ms };
      const g = d.got[id]; check(this); return { right: g.ok };
    },
    timeout() { if (!this.playing || this.paused || !this.deadline || this.now() < this.deadline) return false; after(this); return true; },
    pause(id) { this.host(id); if (this.paused) return this.resume(); need(this.phase === "letters", "Şu anda durdurulamaz."); this.paused = { at: this.now() }; this.tm.spin = false; if (this.tm.ball && !this.tm.ball.done) { this.tm.balls.pop(); this.tm.ball = null; } },
    resume() { this.paused = null; after(this); }, // yarım kalan sayı torbaya döndü, yenisi çekilir
    view(id) {
      const v = prev.view.call(this, id), l = this.tm; v.slips = { ...slips(this) }; if (!l) return v;
      const live = this.phase === "letters", b = live && !this.paused ? l.ball : null, d = b?.duel, t = this.now();
      Object.assign(v, { cards: [], clue: null, clues: [], turn: null, champion: null, sab: null, guessesLeft: null, canPass: false, owed: null, ink: null, letters: null });
      v.remaining = live || !this.deadline ? null : Math.max(0, this.deadline - t);
      v.tombala = {
        n: l.n, rounds: this.settings.tomRounds, inn: l.order.includes(id), order: inn(this), scores: l.scores, tally: l.tally, winner: l.winner, first: l.first, second: l.second, result: this.phase === "reveal" ? l.result : null,
        card: l.cards[id] || null, done: l.done[id] || [], minis: Object.fromEntries(inn(this).filter(x => l.cards[x]).map(x => [x, { no: l.nos?.[x], map: l.cards[x].map(n => (!n ? 0 : l.done[x].includes(n) ? 2 : 1)).join(""), row: Math.min(...[0, 1, 2].map(i => row(l.cards[x], i).filter(n => !l.done[x].includes(n)).length).filter((n, _, a) => n || a.every(y => !y))), left: l.cards[x].filter(Boolean).length - l.done[x].length }])),
        spin: live && !this.paused && !l.ball && l.spin ? { remaining: Math.max(0, this.deadline - t), said: l.said || null } : null, past: l.balls.slice(b ? -9 : -8, b ? -1 : undefined).reverse(),
        ball: b && { id: b.id, n: b.n, front: b.done ? 0 : Math.max(0, b.at + FRONT - t), remaining: Math.max(0, this.deadline - t), len: Math.max(1, this.deadline - b.at), done: b.done, duel: d && { type: d.type, in: d.in.filter(x => this.players.has(x)), starts: d.from - t, ask: d.ask, me: d.in.includes(id), mine: d.got[id] || null, got: Object.fromEntries(Object.entries(d.got).map(([x, g]) => [x, g.ok || d.type === "durdur" ? 1 : 0])), right: b.done ? d.right : null } }
      };
      return v;
    },
    save() { const s = prev.save.call(this); return { ...s, slips: this.slips, tm: this.tm && { ...this.tm, ball: null } }; },
    load(d) { prev.load.call(this, d); this.tm = d.tm || null; if (this.tm) this.tm.blank ||= []; this.slips = d.slips || {}; }
  };

  function install(proto) {
    Object.defineProperty(proto, "tombala", { configurable: true, get() { return !!this.settings.letters && this.settings.letterKind === "tombala"; } });
    for (const k of Object.keys(methods)) {
      const fn = methods[k]; prev[k] = proto[k];
      proto[k] = k === "load" ? function (x) { return (x.settings?.letters && x.settings.letterKind === "tombala" ? fn : prev.load).call(this, x); }
        : function (...a) { return this.tombala ? fn.apply(this, a) : prev[k] ? prev[k].apply(this, a) : need(false, "Bu yalnızca Tombala'da var."); };
    }
  }
  return { install };
};
