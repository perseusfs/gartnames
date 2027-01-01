const test = require("node:test"), assert = require("node:assert/strict");
const { Room } = require("../game.js"), { loadCategories } = require("../words.js"), cats = loadCategories();
function game(n = 3, set = {}) {
  let t = 1e6; const r = new Room("ABCD", cats, () => t), p = Array.from({ length: n }, (_, i) => { const x = r.addPlayer("P" + i); x.connected = true; return x.id; });
  r.configure(p[0], { letters: true, letterKind: "tombala", ...set }); r.start(p[0]);
  const g = { r, p, go: ms => { t += ms; }, next: () => { t = r.deadline; assert.ok(r.timeout()); }, at: x => { t = x; } };
  g.until = f => { for (let i = 0; i < 400; i++) { if (r.phase === "letters" && r.tm.ball && !r.tm.ball.done && f(r.tm.ball)) return r.tm.ball; g.next(); if (r.phase === "over") r.start(p[0]); } assert.fail("çıkmadı"); };
  return g;
}
const Tom = require("../public/tombala-data.js");
test("100 kağıt: 15 sayı, satırda beş, sütunlar onluk, hepsi farklı", () => {
  assert.equal(Tom.CARDS.length, 101); assert.equal(new Set(Tom.CARDS.slice(1).map(String)).size, 100); const seen = new Set();
  for (const c of Tom.CARDS.slice(1)) { assert.equal(new Set(c.filter(Boolean)).size, 15); for (const i of [0, 1, 2]) assert.equal(c.slice(i * 9, i * 9 + 9).filter(Boolean).length, 5); c.forEach((x, i) => { if (x) { seen.add(x); assert.equal(Math.min(8, Math.floor(x / 10)), i % 9); assert.ok(x >= 1 && x <= 90); } }); } assert.equal(seen.size, 90);
});
test("kağıt seçimi: tek kişinin olur, seçmeyene boş kağıt gelir, oyunda değişmez", () => {
  const r = new Room("ABCD", cats), p = [0, 1, 2].map(i => { const x = r.addPlayer("P" + i); x.connected = true; return x.id; }); r.configure(p[0], { letters: true, letterKind: "tombala" });
  r.slip(p[0], 42); assert.throws(() => r.slip(p[1], 42), /P0 aldı/); for (const bad of [0.5, 101, -1, "7", null, undefined]) assert.throws(() => r.slip(p[1], bad)); r.slip(p[1], 7); r.slip(p[1], 8); assert.deepEqual(r.view(p[2]).slips, { [p[0]]: 42, [p[1]]: 8 });
  r.start(p[0]); assert.deepEqual(r.tm.cards[p[0]], Tom.CARDS[42]); assert.equal(new Set(Object.values(r.tm.nos)).size, 3); assert.throws(() => r.slip(p[0], 50), /sürerken/); const s = new Room("ABCD", cats); s.load(JSON.parse(JSON.stringify(r.save()))); assert.equal(s.slips[p[0]], 42);
  r.toLobby(p[0]); assert.equal(r.slips[p[0]], 42); r.slip(p[0], 0); assert.equal(r.slips[p[0]], undefined); r.removePlayer(p[1]); r.slip(p[2], 8);
});
test("kimsede olmayan sayı da çıkar, bir kez çıkar, el onunla bitmez", () => {
  const { r, p, next } = game(2), none = []; for (let i = 0; i < 120 && r.phase !== "reveal"; i++) { next(); const b = r.tm.ball; if (r.phase === "letters" && b?.none && !b.done) { assert.ok(p.every(id => !r.tm.cards[id].includes(b.n))); assert.equal(r.view(p[0]).tombala.ball.none, undefined, "önceden belli olmaz"); none.push(b.n); const d = r.tm.dry; next(); assert.equal(r.tm.dry, d); assert.ok(b.done.none); } }
  assert.ok(none.length > 2); assert.equal(new Set(none).size, none.length);
});
test("tek kişinin sayısı: yalnızca sahibi kapatır, kaçırırsa torbaya döner", () => {
  const { r, p, until, next } = game(3), b = until(b => !b.duel && !b.none), own = p.find(id => r.tm.cards[id].includes(b.n) && !r.tm.done[id].includes(b.n)), oth = p.find(id => id !== own);
  assert.deepEqual(r.tap(oth, { ball: b.id, n: b.n }), { miss: true }); assert.ok(r.tap(own, { ball: b.id, n: b.n }).right); assert.ok(r.tm.done[own].includes(b.n)); assert.ok(r.tap(own, { ball: b.id, n: b.n }).late);
  const c = until(x => !x.duel && !x.none); next(); assert.equal(c.done.id, null); assert.ok(p.every(id => !r.tm.done[id].includes(c.n)));
});
test("ortak sayı: düelloyu kazanan kapatır, kaybedenin sayısı açık kalır", () => {
  const { r, p, until, at } = game(3), b = until(b => b.duel?.type === "islem"), d = b.duel, [x, y] = d.in; assert.ok(d.in.length > 1);
  assert.equal(r.view(x).tombala.ball.duel.right, null, "cevap önceden gitmez"); assert.ok(r.tap(x, { ball: b.id, v: d.right, ms: 5 }).late, "başlamadan cevap yok");
  at(d.from + 2000); assert.equal(r.tap(x, { ball: b.id, v: -5, ms: 2000 }).right, false); assert.ok(r.tap(x, { ball: b.id, v: d.right }).late, "ikinci hak yok"); assert.ok(r.tap(y, { ball: b.id, v: d.right, ms: 1900 }).right);
  if (!b.done) { at(r.deadline); r.timeout(); } assert.equal(b.done.id, y); assert.ok(r.tm.done[y].includes(b.n) && !r.tm.done[x].includes(b.n));
});
test("gecikme payı: sonra gelen ama daha hızlı basan kazanır", () => {
  const { r, until, at } = game(3), b = until(b => b.duel?.type === "bul"), [x, y] = b.duel.in, f = b.duel.from;
  at(f + 1500); r.tap(x, { ball: b.id, v: b.n, ms: 1480 }); at(f + 1700); if (!b.done) r.tap(y, { ball: b.id, v: b.n, ms: 1300 }); if (!b.done) { at(r.deadline); r.timeout(); } assert.equal(b.done.id, y);
});
test("refleks: erken basan yanar; durdur: hedefe en yakın alır", () => {
  const g = game(2), b = g.until(b => b.duel?.type === "refleks"), [x, y] = b.duel.in; g.at(b.duel.from + 500); assert.equal(g.r.tap(x, { ball: b.id, ms: 500 }).right, false); g.at(b.duel.from + b.duel.ask.go + 300); g.r.tap(y, { ball: b.id, ms: b.duel.ask.go + 300 }); assert.equal(b.done.id, y);
  const h = game(2), c = h.until(b => b.duel?.type === "durdur"), T = c.duel.ask.target, [u, v] = c.duel.in; h.at(c.duel.from + T - 400); h.r.tap(u, { ball: c.id, ms: T - 400 }); assert.equal(c.done, null); h.at(c.duel.from + T + 100); h.r.tap(v, { ball: c.id, ms: T + 100 }); assert.equal(c.done.id, v);
});
test("çinko ve tombala puanı, oyun sonu", () => {
  const { r, p, until, next } = game(2), l = r.tm, a = p[0], b = until(b => !b.duel && l.cards[a].includes(b.n)), row = Math.floor(l.cards[a].indexOf(b.n) / 9), all = l.cards[a].filter(Boolean), inRow = l.cards[a].slice(row * 9, row * 9 + 9).filter(Boolean);
  l.done[a] = inRow.filter(n => n !== b.n); r.tap(a, { ball: b.id, n: b.n }); assert.equal(l.scores[a], 1); assert.equal(l.first, a); next();
  const c = until(b => !b.duel && l.cards[a].includes(b.n)); l.done[a] = all.filter(n => n !== c.n); r.tap(a, { ball: c.id, n: c.n }); assert.equal(l.scores[a], 8); next(); assert.equal(r.phase, "reveal"); next(); assert.equal(r.phase, "over"); assert.equal(l.winner.id, a); assert.equal(r.view(a).tombala.card.length, 27);
});
test("durdurma, kayıt, ayrılma, sonradan gelen, mod değişimi", () => {
  const g = game(3), { r, p, until, go } = g, b = until(b => b.duel); r.pause(p[0]); assert.equal(r.tm.ball, null); assert.equal(r.view(p[0]).tombala.ball, null); assert.equal(r.timeout(), false); go(9e5); r.pause(p[0]); assert.equal(r.tm.ball, null); const q = r.view(p[0]).tombala; assert.ok(q.spin.remaining > 1000 && !q.ball, "toplar dönerken sayı belli değil"); g.next(); assert.notEqual(r.tm.ball.id, b.id);
  let t = 5e6; const s = new Room("ABCD", cats, () => t); s.load(JSON.parse(JSON.stringify(r.save()))); assert.ok(s.tombala && s.tm.cards[p[0]]); t = s.deadline; assert.ok(s.timeout()); if (!s.tm.ball) { t = s.deadline; s.timeout(); } assert.ok(s.tm.ball);
  const n = r.addPlayer("Yeni"); assert.equal(r.view(n.id).tombala.inn, false); r.removePlayer(n.id); r.removePlayer(p[2]); assert.equal(r.phase, "letters"); r.removePlayer(p[1]); assert.equal(r.phase, "over");
  r.configure(p[0], { letterKind: "bomba" }); assert.equal(r.phase, "lobby"); assert.equal(r.tm, null); r.configure(p[0], { race: true }); assert.equal(r.tombala, false);
});
