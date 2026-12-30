const test = require("node:test"), assert = require("node:assert/strict");
const { Room } = require("../game.js"), { loadCategories } = require("../words.js");
const fs = require("fs"), cats = loadCategories();
const DICT = fs.readFileSync(__dirname + "/../data/sozluk/sozluk.txt", "utf8").split(/\r?\n/).filter(Boolean);
function game(bombKind, n = 3, set = {}) {
  let t = 1e6; const r = new Room("ABCD", cats, () => t), p = Array.from({ length: n }, (_, i) => r.addPlayer("P" + i).id);
  r.configure(p[0], { letters: true, letterKind: "bomba", bombKind, ...set }); r.start(p[0]); t += 3000; r.timeout(); t += 300;
  return { r, p, l: r.lt, go: ms => { t += ms; }, say: w => { t += 300; return r.word(r.lt.turn, w); }, boom: () => { t = r.lt.fuse; assert.ok(r.timeout()); }, next: () => { t = r.deadline; assert.ok(r.timeout()); } };
}
test("bomba oyunu seçilir, bilinmeyen seçim yok sayılır", () => {
  const { r, p } = game("zincir"); assert.equal(r.settings.bombKind, "zincir"); r.toLobby(p[0]); r.configure(p[0], { bombKind: "constructor" }); assert.equal(r.settings.bombKind, "zincir"); r.configure(p[0], { bombKind: "yasak" }); assert.equal(r.settings.bombKind, "yasak");
});
test("zincir: son iki harf, olmuyorsa tek harf; kullanılan kelime geçmez", () => {
  const g = game("zincir"), { l } = g; l.prompt = "ki"; assert.match(g.say("araba").miss, /KI|Kİ/); const a = l.turn;
  assert.ok(g.say("kitap").right); assert.equal(l.prompt, "ap"); assert.notEqual(l.turn, a); assert.ok(g.say("apartman").right); assert.equal(l.prompt, "an"); assert.ok(g.say("anahtar").right); assert.equal(l.prompt, "ar");
  l.prompt = "pa"; assert.ok(g.say("park").right); assert.equal(l.prompt, "k", "rk ile kelime yok, k yeter"); l.prompt = "ki"; assert.match(g.say("kitap").miss, /kullanıldı/);
  for (const w of DICT) { l.said = []; const h = w.slice(0, 2); if (w.length < 3 || Math.random() > .02) continue; l.prompt = h; const x = g.say(w); assert.ok(x.right, w + JSON.stringify(x)); assert.ok(DICT.filter(d => d.startsWith(l.prompt)).length >= 20, `${w} sonrası ${l.prompt}`); }
});
test("yasak harf: her elde bir harf eklenir, patlayınca sıfırlanır, hep kelime kalır", () => {
  const g = game("yasak", 3), { r, l } = g; assert.equal(l.ban.length, 1); l.ban = ["a"]; l.prompt = "a"; assert.match(g.say("araba").miss, /A yasak/); assert.match(g.say("göl").miss, /dört/); assert.ok(g.say("çiçek").right); assert.equal(l.ban.length, 2);
  for (let i = 0; i < 40; i++) { const w = DICT.find(x => x.length > 3 && !l.said.includes(x) && ![...x].some(c => l.ban.includes(c))); assert.ok(w, "kelime kalmadı " + l.ban); assert.ok(g.say(w).right); }
  assert.ok(l.ban.length >= 6 && new Set(l.ban).size === l.ban.length, String(l.ban)); assert.deepEqual(r.view(g.p[0]).letters.ban, l.ban);
  g.boom(); assert.ok(l.result.ex.every(w => ![...w].some(c => l.ban.includes(c)))); g.next(); assert.equal(l.ban.length, 1);
});
test("kategori: listeden geçer, konu patlayana kadar aynı, söylenen tekrar olmaz", () => {
  const g = game("kategori"), { r, l } = g; l.prompt = "Hayvan"; assert.ok(g.say("Köpek Balığı").right); assert.equal(l.prompt, "Hayvan"); assert.match(g.say("köpekbalığı").miss, /söylendi/); assert.ok(g.say("KEDİ").right);
  g.boom(); assert.equal(l.result.prompt, "Hayvan"); assert.ok(l.result.ex.length === 3 && !l.result.ex.includes("kedi")); g.next(); assert.deepEqual(l.said, []); assert.equal(r.view(g.p[0]).letters.sub, "kategori");
  const seen = new Set(); for (let i = 0; i < 12; i++) { l.lives = Object.fromEntries(g.p.map(x => [x, 3])); seen.add(l.prompt); g.boom(); g.next(); } assert.ok(seen.size >= 11, "konular tekrar etmez");
});
test("kategori: listede olmayanı arkadaşlar onaylar", () => {
  const g = game("kategori", 4), { r, l, p } = g; l.prompt = "Hayvan"; const me = l.turn, o = p.filter(x => x !== me); assert.match(g.say("zümrüdüanka").miss, /Sayılır/);
  const c = r.view(o[0]).letters.claim; assert.deepEqual([c.text, c.left, c.mine], ["zümrüdüanka", 2, false]); assert.throws(() => r.vouch(me, c.id), /Kendi/); assert.equal(r.vouch(o[0], c.id), true); assert.equal(r.vouch(o[0], c.id), false, "iki kez sayılmaz"); assert.equal(l.turn, me);
  assert.equal(r.vouch(o[1], c.id - 1), false, "eski istek"); assert.equal(r.vouch(o[1], c.id), true); assert.notEqual(l.turn, me); assert.equal(l.claim, null); assert.match(g.say("Zümrüdüanka").miss, /söylendi/); assert.equal(l.saved.w, "zümrüdüanka");
  const k = game("kategori", 3); k.l.prompt = "Ülke"; k.say("atlantis"); const t = k.l.turn; k.r.vouch(k.p.find(x => x !== t), k.l.claim.id); assert.notEqual(k.l.turn, t, "üç kişide bir onay");
  k.say("narnia"); k.boom(); assert.equal(k.l.claim, null); assert.throws(() => k.r.vouch(k.p[0], 1));
});
test("bomba: sabotaj soruyu değiştirir, sıra atlanınca Zincir ve Kategori aynı kalır", () => {
  for (const b of ["iki", "zincir", "yasak", "kategori"]) {
    const g = game(b), { r, l } = g, was = l.prompt, n = l.ban.length; g.go(1000); r.hit(g.p.find(x => x !== l.turn), "karistir"); assert.notEqual(l.prompt, was, b); if (b === "yasak") assert.equal(l.ban.length, n + 1);
    const q = l.prompt; r.skip(g.p[0]); if (b !== "iki") assert.equal(l.prompt, q, b); const s = new Room("ABCD", cats); s.load(JSON.parse(JSON.stringify(r.save()))); assert.equal(s.lt.prompt, l.prompt); assert.deepEqual(s.lt.ban, l.ban);
  }
});
test("rastgele oynanan yüz oyun biter", () => {
  for (let i = 0; i < 100; i++) {
    const b = ["iki", "zincir", "yasak", "kategori"][i % 4], g = game(b, 2 + i % 7, { lives: 2 }), { r, l } = g; let n = 0;
    while (r.phase !== "over" && n++ < 900) { if (r.phase === "reveal") { g.next(); continue; } if (Math.random() < .25) { g.boom(); continue; }
      const ok = w => !l.said.includes(w) && w.length > 3 && (b === "iki" ? w.includes(l.prompt) : b === "zincir" ? w.startsWith(l.prompt) : ![...w].some(c => l.ban.includes(c))); const at = Math.floor(Math.random() * DICT.length);
      if (b === "kategori") { g.say("x" + n + "z"); r.vouch(g.p.find(x => x !== l.turn && r.players.has(x)), l.claim.id); if (l.claim) { r.vouch(g.p.filter(x => x !== l.turn)[1], l.claim.id); } } else { const w = DICT.slice(at).find(ok) || DICT.find(ok); if (!w) { g.boom(); continue; } assert.ok(g.say(w).right, w); } }
    assert.equal(r.phase, "over", b + n);
  }
});
