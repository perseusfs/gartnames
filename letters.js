/* Harf modu: takım yok, 2 kişiden başlar. Üç oyun:
   Karışık: karışık harflerden kelimeyi ilk bilen puanı alır.
   Bomba (lobide ayrı mod): bir kelime yazıp bombayı devret. Dört oyunu var (settings.bombKind):
     iki: içinde verilen iki harf yan yana geçsin. zincir: öncekinin son iki harfiyle başlasın.
     yasak: her el bir harf yasaklanır. kategori: konuya uyan, söylenmemiş bir cevap.
   Aynı Harfler: herkese aynı 8 harf, 60 saniye; iki kişinin bulduğu kelime sayılmaz.
   Metotlar yalnızca oda Harf'teyken Room'dakilerin yerine geçer (game.js sonundaki install). */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const Harf = require("./public/letters-data.js");

const COUNT = 3;                       // baştaki geri sayım (sn)
const MIX = { step: 10, len: 30, show: 5 }; // 10. saniyede kategori, 20.'de ilk harf
const SAME = { len: 60, show: 16, n: 8 };
const FUSE = [16, 34];                 // bombanın gizli fitili (sn)
const HOLD = 5000, HOLD_MIN = 2000;    // bombayı yeni alana kalan en az süre
const BAN = { min: 4, left: 60 };        // Yasak Harf: en kısa kelime; geriye en az bu kadar bilinen kelime kalsın
const BOOM = 4;                        // patlama ekranı
const GAP = 250;                       // aynı kişinin iki denemesi arası
const BLINK = 5000;                    // kopan bu kadar beklenir
const ONLY = /^[abcçdefgğhıijklmnoöprsştuüvyz]+$/;

/* Büyük harf ve şapka farkı sayılmaz; ı ile i ayrıdır */
const clean = s => String(typeof s === "string" ? s : "").toLocaleLowerCase("tr").normalize("NFC").replace(/â/g, "a").replace(/î/g, "i").replace(/û/g, "u").replace(/\s+/g, "");
const sorted = w => [...w].sort().join("");
function loadWords(name) {
  return fs.readFileSync(path.join(__dirname, "data", "sozluk", name + ".txt"), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
}
/* Kategori listeleri: ad ve cevaplar (yazılıştan bağımsız anahtar -> görünen hali) */
function loadTopics() {
  let raw; try { raw = fs.readFileSync(path.join(__dirname, "data", "sozluk", "kategoriler.txt"), "utf8"); } catch { return []; }
  return raw.replace(/^\uFEFF/, "").split(/^(?=\[)/m).filter(b => b[0] === "[").map(b => {
    const at = b.indexOf("]"), words = new Map(); for (const w of b.slice(at + 1).replace(/^#.*$/gm, "").split(/[,\r\n]+/)) if (w.trim()) words.set(clean(w), w.trim());
    return { name: b.slice(1, at).trim(), words };
  }).filter(t => t.name && t.words.size >= 20);
}
/* w, bag içindeki harflerle yazılabiliyor mu */
function fits(w, bag) {
  let left = bag;
  for (const c of w) { const i = left.indexOf(c); if (i < 0) return false; left = left.slice(0, i) + left.slice(i + 1); }
  return true;
}

module.exports = ({ need, shuffle }) => {
  const base = {};
  const ALL = loadWords("sozluk"), DICT = new Set(ALL), COMMON = loadWords("yaygin");
  const pairs = w => new Set(Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)));
  const PAIRS = new Map();
  for (const w of COMMON) for (const b of pairs(w)) PAIRS.set(b, (PAIRS.get(b) || 0) + 1);
  const EASY = [...PAIRS].filter(([, n]) => n >= 180).map(([b]) => b), HARD = [...PAIRS].filter(([, n]) => n >= 60 && n < 180).map(([b]) => b);
  const SEEDS = COMMON.filter(w => w.length === SAME.n && !/m[ae]k$/.test(w));

  const TOPICS = loadTopics();
  // Zincir: o harflerle başlayan kaç kelime var
  const heads = new Map(); for (const w of ALL) for (const n of [1, 2]) if (w.length > 2) heads.set(w.slice(0, n), (heads.get(w.slice(0, n)) || 0) + 1);
  const EASYHEAD = [...heads].filter(([h, n]) => h.length === 2 && n >= 300).map(([h]) => h);

  const one = a => a[crypto.randomInt(a.length)];
  const name = (r, id) => r.players.get(id)?.name || r.lt.names[id] || "Oyuncu";
  const ids = r => r.lt.order.filter(id => r.players.has(id));
  const alive = r => ids(r).filter(id => r.lt.lives[id] > 0);
  const kind = r => r.settings.letterKind, sub = r => r.settings.bombKind || "iki";
  const here = (r, id) => { const p = r.players.get(id); return p.connected || r.now() - (p.goneAt ?? -Infinity) < BLINK; };
  const live = r => r.phase === "letters" && !r.paused;
  const pay = (r, id, n = 1) => { r.lt.purse[id] = Math.min(Harf.CAP, (r.lt.purse[id] || 0) + n); };
  const eff = (r, id) => (r.lt.eff[id]?.until > r.now() ? r.lt.eff[id] : null);

  function seatAll(r) { for (const p of r.players.values()) { const on = r.lt.order.includes(p.id); p.team = on ? "red" : null; p.role = "agent"; p.sawKey = false; p.lockedTeam = p.team; } }
  function home(r) { for (const p of r.players.values()) if (p.home) { p.team = p.home.team; p.role = p.home.role; p.home = null; p.lockedTeam = null; p.sawKey = false; } }
  function enter(r, p) {
    const l = r.lt, low = Math.min(...Object.values(l.scores)); l.order.push(p.id); l.names[p.id] = p.name;
    l.scores[p.id] = 0; l.lives[p.id] = kind(r) === "bomba" ? (Number.isFinite(low) ? 0 : r.settings.lives) : 1; // bombaya sonradan gelen izler, sabotaj atar
    l.purse[p.id] = Harf.START; l.tally[p.id] = { n: 0, best: "", sab: 0 };
  }
  function good(r, id, w) { const t = r.lt.tally[id]; t.n++; if (w.length > t.best.length) t.best = w; }

  /* ---- tur ---- */
  function round(r) {
    const l = r.lt; l.n++; l.hits = []; l.eff = {}; l.last = {}; l.result = null; l.step = 0;
    r.phase = "letters"; r.last = null; r.paused = null; l.t0 = r.now();
    if (kind(r) === "karisik") mix(r); else if (kind(r) === "ayni") same(r); else bomb(r, l.turn ? next(r) : one(alive(r)));
  }
  /* Harfleri dizer; kelimenin kendisi ya da başka gerçek bir kelime çıkmasın */
  function scramble(word) {
    let s = word;
    for (let i = 0; i < 40; i++) { s = shuffle([...word]).join(""); if (s !== word && !DICT.has(s)) return s; }
    return s;
  }
  function solo(r) { // havuzdaki tek kelimelikler: anahtar, yazılış, kategori
    const out = new Map(), pool = r.pool(), cat = new Map();
    for (const c of r.categories) if (r.settings.categories.includes(c.id)) for (const w of c.words) cat.set(w.toLocaleLowerCase("tr"), c.label);
    for (const [k, w] of pool) { const x = clean(w); if (!/\s/.test(w) && ONLY.test(x) && x.length >= 4 && x.length <= 9 && new Set(x).size > 2) out.set(k, { word: x, cat: cat.get(k) || "Sizin kelimeniz" }); }
    return out;
  }
  const sizes = new WeakMap(); // ayar her değiştiğinde yeni nesne gelir
  const soloSize = r => { if (!sizes.has(r.settings)) sizes.set(r.settings, solo(r).size); return sizes.get(r.settings); };
  function mix(r) {
    const l = r.lt, list = solo(r); let fresh = [...list.keys()].filter(k => !r.used.has(k));
    if (!fresh.length) { for (const k of list.keys()) r.used.delete(k); fresh = [...list.keys()]; }
    const k = one(fresh); r.used.add(k);
    l.word = list.get(k).word; l.cat = list.get(k).cat; l.letters = scramble(l.word); l.feed = []; r.setDeadline(MIX.len);
  }
  function same(r) {
    const l = r.lt; let best = null;
    for (let i = 0; i < 12; i++) { // ne çok kısır ne çok bereketli
      const seed = one(SEEDS), bag = sorted(seed); if (l.seeds.includes(bag)) continue;
      const can = ALL.filter(w => w.length <= SAME.n && fits(w, bag)); best = { seed, can };
      if (can.length >= 45 && can.length <= 260) break;
    }
    l.seeds.push(sorted(best.seed)); l.letters = scramble(best.seed); l.can = best.can.length; l.long = best.seed; l.found = {}; r.setDeadline(SAME.len);
    if (l.n > 1) for (const id of ids(r)) pay(r, id, 2);
  }
  /* ---- bomba ---- */
  function prompt(r) {
    const k = sub(r), l = r.lt; if (k === "iki") return pairPrompt(r);
    if (k === "zincir") { let p; do p = one(EASYHEAD); while (p === l.prompt); l.prompt = p; }
    else if (k === "yasak") ban(r);
    else { const free = TOPICS.filter(t => !l.topics.includes(t.name)); const t = one(free.length ? free : TOPICS.filter(x => x.name !== l.prompt)); if (!free.length) l.topics = []; l.topics.push(t.name); l.prompt = t.name; l.claim = null; }
  }
  /* Sıradaki soru: İki Harf'te yeni harfler, Zincir'de son kelimenin ucu, Yasak'ta bir harf daha; Kategori patlayana kadar aynı */
  function advance(r, w) {
    const k = sub(r), l = r.lt; if (k === "zincir") l.prompt = tail(w) || l.prompt; else if (k !== "kategori") prompt(r);
  }
  function tail(w) { const two = w.slice(-2); if ((heads.get(two) || 0) >= 25) return two; for (const c of [w.at(-1), w.at(-2)]) if ((heads.get(c) || 0) >= 25) return c; return null; }
  function ban(r) { // geriye yeterince bilinen kelime bırakan rastgele bir harf
    const l = r.lt, open = COMMON.filter(w => w.length >= BAN.min && !l.said.includes(w) && ![...w].some(c => l.ban.includes(c)));
    const n = {}; for (const w of open) for (const c of new Set(w)) n[c] = (n[c] || 0) + 1;
    const can = Object.keys(n).filter(c => open.length - n[c] >= BAN.left && n[c] >= open.length * .04);
    if (can.length) { l.prompt = one(can); l.ban.push(l.prompt); }
  }
  const topic = r => TOPICS.find(t => t.name === r.lt.prompt);
  /* Patlayınca gösterilen örnekler */
  function hints(r) {
    const l = r.lt, k = sub(r); if (k === "kategori") return [...(topic(r)?.words || [])].filter(([c]) => !l.said.includes(c)).map(([, w]) => w);
    return COMMON.filter(w => !l.said.includes(w) && (k === "iki" ? w.includes(l.prompt) : k === "zincir" ? w.startsWith(l.prompt) && w.length > 2 : w.length >= BAN.min && ![...w].some(c => l.ban.includes(c))));
  }
  function pairPrompt(r) { const l = r.lt, pool = l.passes < 6 || crypto.randomInt(3) ? EASY : HARD; let p; do p = one(pool); while (p === l.prompt); l.prompt = p; }
  function next(r) { // sıradaki sağ kalan; bağlantısı kopuk olanın sırası atlanır
    const list = ids(r), at = Math.max(0, list.indexOf(r.lt.turn)), ring = [...list.slice(at + 1), ...list.slice(0, at + 1)].filter(id => r.lt.lives[id] > 0);
    return ring.find(id => here(r, id)) || ring[0];
  }
  function bomb(r, id) {
    const l = r.lt; l.turn = id; l.hold = HOLD; l.late = false; l.ban = []; l.claim = null; l.topics ||= []; if (sub(r) === "kategori") l.said = []; prompt(r);
    l.fuse = r.now() + (FUSE[0] + crypto.randomInt((FUSE[1] - FUSE[0]) * 10) / 10) * 1000; r.deadline = l.fuse; l.got = r.now(); l.word = "";
  }
  function pass(r, w) {
    const l = r.lt, t = r.now(), low = ["iki", "zincir"].includes(sub(r)) ? HOLD_MIN : HOLD_MIN + 1000; l.turn = next(r); l.eff = {}; l.hits = []; l.claim = null; if (w || sub(r) === "iki") advance(r, w); l.got = t; l.passes++;
    if (l.fuse - t < l.hold) { r.deadline = l.fuse = t + l.hold; l.hold = Math.max(low, l.hold - 500); } // fitil bitti: süre her elde kısalır
  }
  function boom(r) {
    const l = r.lt, id = l.turn; l.lives[id]--; l.eff = {};
    const ex = hints(r); l.claim = null;
    l.result = { id, name: name(r, id), prompt: l.prompt, ban: l.ban, left: l.lives[id], ex: shuffle(ex).slice(0, 3) };
    for (const x of ids(r)) pay(r, x);
    r.phase = "reveal"; r.setDeadline(BOOM);
  }
  /* ---- tur sonu ---- */
  function solved(r, id, w) {
    const l = r.lt, pts = id ? 3 - l.step : 0;
    if (id) { l.scores[id] += pts; good(r, id, w); }
    for (const x of ids(r)) if (x !== id) pay(r, x);
    l.eff = {}; l.result = { id: id || null, name: id ? name(r, id) : null, word: l.word, said: w && w !== l.word ? w : null, cat: l.cat, pts, ms: r.now() - l.t0 };
    r.phase = "reveal"; r.setDeadline(MIX.show);
  }
  function count(r) {
    const l = r.lt, times = {}; l.eff = {};
    for (const id of ids(r)) for (const w of l.found[id] || []) times[w] = (times[w] || 0) + 1;
    const rows = ids(r).map(id => {
      const list = (l.found[id] || []).map(w => ({ w, p: times[w] > 1 ? 0 : Harf.points(w.length) })).sort((a, b) => b.p - a.p || b.w.length - a.w.length || a.w.localeCompare(b.w, "tr"));
      const gain = list.reduce((n, x) => n + x.p, 0); l.scores[id] += gain;
      for (const x of list) if (x.p) good(r, id, x.w);
      return { id, name: name(r, id), list, gain };
    }).sort((a, b) => b.gain - a.gain);
    l.result = { rows, long: l.long, can: l.can }; r.phase = "reveal"; r.setDeadline(SAME.show);
  }
  function after(r) {
    const l = r.lt, k = kind(r);
    if (ids(r).length < 2) return win(r, "few");
    if (k === "bomba") { if (alive(r).length < 2) return win(r, "last"); return round(r); }
    const s = l.scores, top = ids(r).sort((a, b) => s[b] - s[a]), clear = s[top[0]] !== s[top[1]];
    if (clear && (k === "karisik" ? s[top[0]] >= r.settings.letterGoal : l.n >= r.settings.rounds)) return win(r, "goal"); // eşitlikte bir tur daha
    round(r);
  }
  function win(r, reason) {
    const l = r.lt, s = l.scores, w = kind(r) === "bomba" ? alive(r)[0] || ids(r)[0] : ids(r).sort((a, b) => s[b] - s[a])[0];
    r.phase = "over"; r.winner = null; r.reason = reason; r.deadline = null; r.paused = null; l.eff = {}; l.winner = w ? { id: w, name: name(r, w) } : null;
    if (w) r.wins[w] = (r.wins[w] || 0) + 1;
    if (w && kind(r) === "bomba") l.fell = [...l.fell, ...ids(r).filter(x => !l.fell.includes(x))].filter(x => x !== w);
    r.last = null;
  }

  function accept(r, id, w, show) { const l = r.lt; l.said.push(w); good(r, id, show || w); pay(r, id); l.saved = { id: ++l.seq, who: id, w: show || w, p: l.prompt }; pass(r, w); }
  const quorum = r => (ids(r).filter(x => x !== r.lt.turn && here(r, x)).length > 2 ? 2 : 1);

  const methods = {
    begin() {
      const list = [...this.players.values()].filter(p => p.connected && !p.watch);
      need(list.length >= 2, `${kind(this) === "bomba" ? "Bomba" : "Harf"} için en az 2 kişi gerekiyor.`);
      if (kind(this) === "bomba" && sub(this) === "kategori") need(TOPICS.length > 1, "Kategori listesi bulunamadı.");
      if (kind(this) === "karisik") need(solo(this).size >= 30, "Tek kelimelik en az 30 kelime gerekiyor. Daha çok kategori seç ya da zorluğu değiştir.");
      const wins = this.wins || {}; home(this); this.reset(); this.wins = wins;
      for (const p of this.players.values()) { p.home = { team: p.team, role: p.role }; p.perk = p.perkState = p.peek = null; }
      this.lt = { order: [], names: {}, scores: {}, lives: {}, purse: {}, tally: {}, n: 0, seq: 0, turn: null, passes: 0, said: [], seeds: [], fell: [], feed: [], found: {}, eff: {}, hits: [], last: {}, result: null, winner: null, step: 0 };
      for (const p of shuffle(list)) enter(this, p);
      for (const id of this.lt.order) this.lt.lives[id] = kind(this) === "bomba" ? this.settings.lives : 1;
      seatAll(this); this.phase = "ready"; this.setDeadline(COUNT);
    },
    start(id) { this.host(id); need(!this.playing, "Oyun zaten sürüyor."); this.begin(); },
    toLobby(id) { this.host(id); home(this); this.lt = null; base.toLobby.call(this, id); },
    shuffleTeams() { need(false, "Harf modunda takım yok."); }, seat() { need(false, "Harf modunda takım yok."); },
    addPlayer(n) { const p = base.addPlayer.call(this, n); if (this.lt && this.playing) { p.home = { team: null, role: "agent" }; enter(this, p); seatAll(this); } return p; },
    removePlayer(id) {
      const turn = this.lt?.turn === id, at = this.lt ? ids(this).indexOf(id) : -1; base.removePlayer.call(this, id);
      if (!this.lt || !this.playing) return;
      const list = ids(this); if (list.length < 2 || (kind(this) === "bomba" && alive(this).length < 2)) return win(this, "few");
      if (turn) { this.lt.turn = list[(at - 1 + list.length) % list.length]; if (this.phase === "letters") pass(this); }
    },
    /* Bombayı tutan koptuysa oyun beklemesin */
    nudge() { if (this.lt && live(this) && kind(this) === "bomba" && !here(this, this.lt.turn) && alive(this).some(id => here(this, id))) { pass(this); return true; } },
    skip(id) {
      this.host(id); need(this.playing, "Oyun sürmüyor."); this.paused = null;
      if (this.phase === "ready") return round(this); if (this.phase === "reveal") return after(this);
      if (kind(this) === "bomba") pass(this); else if (kind(this) === "ayni") count(this); else solved(this, null);
    },
    /* Yazılan kelime. miss: kabul edilmedi, nedeni yalnızca yazana gider */
    word(id, text) {
      const p = this.players.get(id), l = this.lt, w = clean(text); need(l && live(this) && p && l.order.includes(id), "Şu anda yazamazsın.");
      if (!w) return { miss: "Bir kelime yaz." };
      if (this.now() - (l.last[id] ?? -Infinity) < GAP) return { miss: "Biraz yavaş." };
      l.last[id] = this.now(); if (eff(this, id)?.type === "dondur") return { miss: "Dondun, çözülmeyi bekle." };
      const k = kind(this), free = k === "bomba" && sub(this) === "kategori";
      if (w.length > 28 || !(free ? /^[\p{L}\p{N}]+$/u : ONLY).test(w)) return free ? { miss: "Yalnızca harf ve rakam yaz." } : { miss: "Yalnızca Türkçe harflerle tek kelime yaz." };
      if (k === "karisik") {
        if (w === l.word || (sorted(w) === sorted(l.word) && DICT.has(w))) { solved(this, id, w); return { right: true }; }
        l.feed.push({ id: ++l.seq, who: p.name, w }); if (l.feed.length > 6) l.feed.shift();
        return { miss: sorted(w) === sorted(l.word) ? "Harfler tamam ama böyle bir kelime yok." : fits(w, l.word) ? "Harflerin hepsini kullan." : "Bu harflerle olmaz." };
      }
      if (k === "bomba") {
        need(l.turn === id, "Bomba sende değil.");
        const b = sub(this), P = l.prompt.toLocaleUpperCase("tr"), bad = b === "yasak" ? [...w].find(c => l.ban.includes(c)) : null;
        if (free) {
          if (l.said.includes(w)) return { miss: "Bu söylendi." };
          const known = topic(this)?.words.get(w); if (known) { accept(this, id, w, known); return { right: true }; }
          if (w.length < 2) return { miss: "Listede yok." };
          l.claim = { id: ++l.seq, w, text: text.trim().replace(/\s+/g, " ").slice(0, 28), ok: [] }; return { miss: "Listede yok. Arkadaşların “Sayılır” derse geçer." };
        }
        if (b === "iki" && !w.includes(l.prompt)) return { miss: `İçinde ${P} yan yana geçmiyor.` };
        if (b === "zincir" && !w.startsWith(l.prompt)) return { miss: `${P} ile başlamalı.` };
        if (bad) return { miss: `${bad.toLocaleUpperCase("tr")} yasak.` };
        if (b === "yasak" && w.length < BAN.min) return { miss: "En az dört harf yaz." };
        if (w.length < 3) return { miss: "En az üç harf yaz." };
        if (l.said.includes(w)) return { miss: "Bu kelime kullanıldı." };
        if (!DICT.has(w)) return { miss: "Sözlükte yok. Eksiz haliyle dene." };
        accept(this, id, w); return { right: true };
      }
      if (w.length < 3) return { miss: "En az üç harf yaz." };
      if (!fits(w, l.letters)) return { miss: "Bu harflerle olmaz." };
      const mine = l.found[id] ||= []; if (mine.includes(w)) return { miss: "Bunu yazdın." };
      if (!DICT.has(w)) return { miss: "Sözlükte yok. Eksiz haliyle dene." };
      mine.push(w); return { right: true, pts: Harf.points(w.length) };
    },
    /* Kategori: listede olmayan cevabı bombayı tutmayanlar kabul edebilir. Üç kişiye kadar bir, kalabalıkta iki onay yeter. */
    vouch(id, claim) {
      const l = this.lt, c = l?.claim; need(l && live(this) && kind(this) === "bomba" && l.order.includes(id) && this.players.has(id), "Şu anda olmaz.");
      need(l.turn !== id, "Kendi cevabını onaylayamazsın."); if (!c || c.id !== claim || c.ok.includes(id)) return false;
      c.ok.push(id); if (c.ok.length >= quorum(this)) accept(this, l.turn, c.w, c.text); return true;
    },
    /* Sabotaj: Karışık ve Aynı Harfler'de seçilen kişiye, Bomba'da bombayı tutana */
    hit(id, type, who) {
      const l = this.lt, d = Object.hasOwn(Harf.SAB, type) ? Harf.SAB[type] : null, k = kind(this); need(this.settings.letterSab, "Bu oyunda sabotaj kapalı.");
      need(l && live(this) && l.order.includes(id), "Şu anda sabotaj yapılamaz."); need(d, "Böyle bir sabotaj yok.");
      if (k === "bomba") who = l.turn;
      need(who !== id, k === "bomba" ? "Bomba sendeyken sabotaj atamazsın." : "Kendine atamazsın."); need(ids(this).includes(who), "Kime atacağını seç.");
      need(this.now() - (k === "bomba" ? l.got : l.t0) >= (k === "bomba" ? 700 : 2000), "Biraz başlasın, sonra sabote et.");
      need(!l.hits.some(x => x.id === id), "Bu turda sabotajını attın.");
      need(l.hits.filter(x => x.who === who).length < (k === "ayni" ? 2 : 1), `${name(this, who)} bu turda payını aldı.`);
      need(l.purse[id] >= d.cost, "Yeterli puanın yok."); l.purse[id] -= d.cost; l.tally[id].sab++; l.hits.push({ id, who, type });
      l.notice = { id: ++l.seq, by: name(this, id), to: name(this, who), who, type };
      if (type === "karistir" && k === "bomba") return prompt(this);
      l.eff[who] = { type, by: name(this, id), until: this.now() + d.ms };
      if (k === "bomba" && type === "dondur") { const min = l.eff[who].until + 3000; if (l.fuse < min) this.deadline = l.fuse = min; } // donan, çözülünce yazabilsin
    },
    canObject() { return false; }, setDraft() {}, submit() { need(false, "Harf modunda ipucu yok."); }, mark() { need(false, "Harf modunda kart yok."); }, reveal() { need(false, "Harf modunda kart yok."); }, pass() { need(false, "Harf modunda kart yok."); },
    draw() { return null; }, noise() { need(false, "Harf modunda ses atılmaz."); }, sabotage() { need(false, "Harf modunda sabotaj oyuncu listesinden atılır."); }, sabotageView() { return null; },
    get nextAt() { return this.lt && this.phase === "letters" && !this.paused && kind(this) === "karisik" && this.lt.step < 2 ? this.lt.t0 + (this.lt.step + 1) * MIX.step * 1000 : this.deadline; },
    timeout() {
      if (!this.playing || this.paused || !this.deadline || this.now() < this.nextAt) return false;
      if (this.phase === "ready") round(this);
      else if (this.phase === "reveal") after(this);
      else if (this.now() < this.deadline) this.lt.step++;
      else if (kind(this) === "bomba") { boom(this); const l = this.lt; if (!l.lives[l.result.id]) l.fell.unshift(l.result.id); }
      else if (kind(this) === "ayni") count(this);
      else solved(this, null);
      return true;
    },
    pause(id) {
      this.host(id); if (this.paused) return this.resume();
      need(live(this), "Şu anda durdurulamaz."); this.paused = { at: this.now() };
    },
    resume() {
      const d = this.now() - this.paused.at, l = this.lt; this.paused = null; this.deadline += d; l.t0 += d;
      if (l.fuse) { l.fuse += d; l.got += d; } for (const e of Object.values(l.eff)) e.until += d;
    },

    view(id) {
      const v = base.view.call(this, id);
      if (this.phase === "lobby") v.solo = soloSize(this);
      v.wins = Object.entries(this.wins || {}).map(([pid, n]) => ({ name: this.players.get(pid)?.name, n })).filter(x => x.name).sort((a, b) => b.n - a.n);
      if (!this.lt) return v;
      const l = this.lt, k = kind(this), on = this.phase === "letters", inn = l.order.includes(id), t = this.paused?.at ?? this.now(), e = l.eff[id]?.until > t ? l.eff[id] : null;
      v.cards = []; v.clue = null; v.clues = []; v.turn = null; v.next = v.total = undefined; v.champion = null; v.sab = null; v.guessesLeft = null; v.canPass = false; v.owed = null; v.ink = null;
      v.remaining = !this.deadline || (k === "bomba" && on) ? null : Math.max(0, this.deadline - t); // fitilin ne kadar kaldığı söylenmez
      const shut = this.paused; // durdurulmuşken harflere bakılmasın
      v.letters = {
        kind: k, n: l.n, order: ids(this), scores: l.scores, lives: l.lives, tally: l.tally, winner: l.winner, fell: l.fell, inn,
        letters: on && !shut && k !== "bomba" ? l.letters : null, len: SAME.len, step: l.step,
        cat: on && k === "karisik" && l.step > 0 ? l.cat : null, first: on && k === "karisik" && l.step > 1 ? l.word[0] : null, worth: 3 - l.step,
        turn: k === "bomba" ? l.turn : null, sub: sub(this), prompt: on && !shut && k === "bomba" ? l.prompt : null, ban: on && !shut && k === "bomba" && sub(this) === "yasak" ? l.ban || [] : [],
        claim: on && !shut && l.claim ? { id: l.claim.id, text: l.claim.text, mine: l.claim.ok.includes(id), left: quorum(this) - l.claim.ok.length } : null, saved: k === "bomba" ? l.saved || null : null, passes: l.passes,
        feed: k === "karisik" ? l.feed : [], mine: k === "ayni" ? l.found[id] || [] : [], counts: k === "ayni" ? Object.fromEntries(ids(this).map(x => [x, (l.found[x] || []).length])) : null,
        result: this.phase === "reveal" ? l.result : null, purse: inn && this.settings.letterSab ? l.purse[id] : null,
        hits: on ? Object.fromEntries(Object.entries(l.eff).filter(([, x]) => x.until > t).map(([x, y]) => [x, y.type])) : {}, full: ids(this).filter(x => l.hits.filter(h => h.who === x).length >= (k === "ayni" ? 2 : 1)),
        used: l.hits.some(x => x.id === id), openIn: on ? Math.max(0, (k === "bomba" ? l.got + 700 : l.t0 + 2000) - t) : 0, eff: e ? { type: e.type, by: e.by, remaining: e.until - t } : null, notice: l.notice || null
      };
      return v;
    },
    save() {
      const s = base.save.call(this), t = this.paused?.at ?? this.now(), l = this.lt;
      return { ...s, wins: this.wins, remaining: this.deadline ? Math.max(0, this.deadline - t) : null, paused: this.paused ? { at: 0 } : null, lt: l && { ...l, eff: {}, last: {}, t0: t - (l.t0 || t), got: 0, fuse: 0 } };
    },
    load(d) {
      base.load.call(this, d); this.lt = d.lt || null; this.wins = d.wins || {}; if (!this.lt) return;
      const t = this.now(), l = this.lt; l.t0 = t - l.t0; l.got = t; if (this.deadline) { l.fuse = this.deadline; if (kind(this) === "karisik" && this.phase === "letters") l.t0 = this.deadline - MIX.len * 1000; }
      if (this.paused) this.paused.at = t;
    }
  };

  function install(proto) {
    for (const k of Object.keys(methods)) {
      const d = Object.getOwnPropertyDescriptor(methods, k), old = Object.getOwnPropertyDescriptor(proto, k);
      if (d.get) { Object.defineProperty(proto, k, { configurable: true, get() { return this.letters ? d.get.call(this) : old.get.call(this); } }); continue; }
      const fn = d.value; base[k] = proto[k];
      proto[k] = k === "load" ? function (x) { return (x.settings?.letters ? fn : base.load).call(this, x); }
        : function (...a) { return this.letters ? fn.apply(this, a) : base[k] ? base[k].apply(this, a) : need(false, "Bu yalnızca Harf modunda var."); };
    }
  }
  return { install, DICT, COMMON, SEEDS, EASY, HARD };
};
Object.assign(module.exports, { clean, fits, sorted, MIX, SAME, COUNT });
