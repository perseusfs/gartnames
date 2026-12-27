const test = require("node:test");
const assert = require("node:assert/strict");
const { Room } = require("../game.js");
const { loadCategories } = require("../words.js");
const { loadCards, plain, near } = require("../tabu.js");
const Sabotage = require("../public/sabotage.js");

function tabu(n = 4, opts = {}) {
  let t = 1000; const r = new Room("TEST", loadCategories(), () => t), ids = [];
  for (let i = 0; i < n; i++) { ids.push(r.addPlayer("p" + i).id); r.seat(ids[i], i % 2 ? "blue" : "red", "agent"); }
  r.configure(ids[0], { tabu: true, clue: "word", ...opts }); r.start(ids[0]);
  const g = { r, ids, tick: ms => { t += ms; }, now: () => t, foe: () => (r.turn === "red" ? "blue" : "red"), chef: k => r.tb.chef[k || r.turn], team: (k, chef) => [...r.players.values()].filter(p => p.team === k && (chef || p.id !== r.tb.chef[k])).map(p => p.id),
    begin() { if (r.words) r.ready(g.chef()); else { g.tick(3001); r.timeout(); } }, tell: how => r.tell(how === "tabu" ? g.team(g.foe(), true)[0] : g.chef(), how, r.tb.card.id), end() { g.tick(1e6); r.timeout(); },
    ink: k => r.draw(r.tb.chef[k], r.tb.paper[k], { k: "b", c: 0, s: 1, p: [10, 10] }) };
  return g;
}
test("tabu: kartlar eksiksiz, her birinde beş farklı yasak", () => {
  const c = loadCards(); assert.ok(c.length >= 300); assert.equal(new Set(c.map(x => plain(x.word))).size, c.length);
  for (const x of c) { assert.equal(x.ban.length, 5, x.word); assert.equal(new Set(x.ban.map(plain)).size, 5, x.word); assert.ok(!x.ban.some(b => plain(b) === plain(x.word)), x.word); }
});
test("tabu: her takımda iki kişi gerekir", () => { assert.throws(() => tabu(3), /en az 2 kişi/); });
test("tabu kelimeli: kartı şef ve rakip görür, kendi ajanı görmez", () => {
  const g = tabu(), { r } = g, w0 = JSON.stringify(r.view(g.chef())); assert.equal(r.view(g.chef()).tabu.card, null); assert.ok(w0);
  assert.throws(() => r.ready(g.team(r.turn)[0]), /şef/); g.begin(); const c = r.tb.card;
  assert.equal(r.view(g.chef()).tabu.card.word, c.word); assert.equal(r.view(g.team(g.foe(), true)[0]).tabu.card.ban.length, 5);
  assert.ok(!JSON.stringify(r.view(g.team(r.turn)[0])).includes(JSON.stringify(c.word)));
});
test("tabu kelimeli: bildiler +1, tabu −1, üç pas; eski karta basış boşa gider", () => {
  const g = tabu(), { r } = g, t = r.turn; g.begin(); const old = r.tb.card.id, foe = g.team(g.foe(), true)[0];
  g.tell("iyi"); assert.equal(r.tb.pts[t], 1); r.tell(foe, "tabu", old); assert.equal(r.tb.pts[t], 1); // aynı anda basış
  g.tell("tabu"); assert.equal(r.tb.pts[t], 0); for (let i = 0; i < 3; i++) g.tell("pas"); assert.throws(() => g.tell("pas"), /Pas hakkın/);
  assert.throws(() => r.tell(foe, "iyi", r.tb.card.id), /şef/); assert.throws(() => r.tell(g.chef(), "tabu", r.tb.card.id), /rakip/); assert.throws(() => r.tell(g.team(t)[0], "tabu", r.tb.card.id));
  assert.equal(new Set(r.tb.list.map(x => x.word)).size, 5);
});
test("tabu kelimeli: oda sahibi son kelimeyi geri alır", () => {
  const g = tabu(), { r, ids } = g, t = r.turn; g.begin(); g.tell("tabu"); g.tell("iyi"); r.undoTell(ids[0]); assert.equal(r.tb.pts[t], -1); r.undoTell(ids[0]); assert.equal(r.tb.pts[t], 0); assert.throws(() => r.undoTell(ids[0]), /yok/);
  assert.ok([...r.stats.values()].every(s => !s.good && !s.wrong && !s.caught)); assert.throws(() => r.undoTell(ids[1]));
});
test("tabu kelimeli: takımlar sırayla, şefler dönerek anlatır", () => {
  const g = tabu(6), { r } = g, seen = []; let last;
  for (let i = 0; i < 6; i++) { assert.notEqual(r.turn, last); last = r.turn; seen.push(g.chef()); g.begin(); g.end(); assert.equal(r.phase, "reveal"); g.end(); }
  assert.equal(new Set(seen).size, 6);
});
test("tabu kelimeli: puana ulaşınca rakibin sırası beklenir, eşitlikte sürer", () => {
  const g = tabu(4, { tabuGoal: 10 }), { r } = g, a = r.turn, b = g.foe(); g.begin(); r.tb.pts[a] = 12; g.end(); g.end(); assert.equal(r.phase, "ready"); assert.equal(r.turn, b);
  g.begin(); r.tb.pts[b] = 12; g.end(); g.end(); assert.equal(r.phase, "ready"); g.begin(); g.tell("iyi"); g.end(); g.end(); g.begin(); g.end(); g.end();
  assert.equal(r.phase, "over"); assert.equal(r.winner, a); assert.equal(r.score[a], 1); assert.equal(r.view(g.ids[0]).stats.length, 4);
});
test("tabu çizimli: iki şefe aynı kelime, rakibin kâğıdı ve tahminleri görünmez", () => {
  const g = tabu(6, { clue: "draw" }), { r } = g, w = r.tb.card.word, a = g.team("red")[0], b = g.team("blue")[0];
  assert.equal(r.draw(g.chef("red"), r.tb.paper.red, { k: "b", c: 0, s: 1, p: [1, 1] }), null); // geri sayımda çizilmez
  g.begin(); for (const t of ["red", "blue"]) { assert.equal(r.view(g.chef(t)).tabu.card.word, w); assert.ok(g.ink(t)); }
  assert.equal(r.draw(g.chef("red"), r.tb.paper.blue, { k: "b", c: 0, s: 1, p: [1, 1] }), null); assert.equal(r.draw(a, r.tb.paper.red, { k: "b", c: 0, s: 1, p: [1, 1] }), null);
  assert.ok(!(r.tb.paper.blue in r.drawings(a))); assert.ok(r.tb.paper.red in r.drawings(a)); assert.equal(r.maySee(b, r.tb.paper.red), false);
  assert.equal(r.view(a).tabu.card, null); r.guess(a, "yanlışşş"); assert.equal(r.view(b).tabu.guesses.length, 0); assert.equal(r.view(g.chef("red")).tabu.guesses.length, 1); assert.ok(!JSON.stringify(r.view(b)).includes("yanlışşş"));
  assert.throws(() => r.guess(g.chef("blue"), w)); g.tick(400); assert.deepEqual(r.guess(b, "  " + w.toLocaleUpperCase("tr") + " "), { near: false, right: true });
  assert.equal(r.phase, "reveal"); assert.deepEqual(r.tb.pts, { red: 0, blue: 1 }); assert.equal(r.view(a).tabu.result.word, w); assert.ok(r.tb.paper.blue in r.drawings(a)); assert.throws(() => r.guess(a, w));
});
test("tabu çizimli: süre biterse puan yok, X'e ulaşan kazanır", () => {
  const g = tabu(4, { clue: "draw", tabuGoal: 10 }), { r } = g; g.begin(); g.end(); assert.deepEqual(r.tb.pts, { red: 0, blue: 0 }); const c = g.chef("red"); g.end(); assert.notEqual(g.chef("red"), c);
  r.tb.pts.red = 9; g.begin(); r.guess(g.team("red")[0], r.tb.card.word); g.end(); assert.equal(r.phase, "over"); assert.equal(r.winner, "red");
});
test("tabu: yazım farkları sayılmaz, tek harf hatası yakın der", () => {
  assert.equal(plain("Köpek Balığı"), plain("köpekbalığı")); assert.equal(plain("KOPEKBALIGI"), plain("köpekbalığı")); assert.equal(plain("ISIRMAK"), plain("ısırmak")); assert.equal(plain("İğne"), plain("igne"));
  assert.ok(near("penguen", "pengue")); assert.ok(near("penguen", "pengeun")); assert.ok(near("penguen", "bengüen".normalize("NFD").replace(/[^a-z]/g, ""))); assert.ok(!near("kedi", "kapi")); assert.ok(!near("at", "ot")); assert.ok(!near("penguen", "penguen"));
});
test("tabu sabotaj kelimeli: bekleyen takım atar, pas kilitlenir, süre silinir", () => {
  const g = tabu(8), { r } = g; r.hand = () => Object.keys(Sabotage.tell); const t = r.turn, f = g.foe(); g.begin(); const [a, b, c, d] = g.team(f, true), id = r.clue.id; r.purse[f] = 8; r.purse[t] = 8;
  assert.throws(() => r.sabotage(a, "sis", id), /başlasın/); g.tick(5001); assert.throws(() => r.sabotage(g.team(t)[0], "sis", id), /rakip/i);
  r.sabotage(a, "paskilit", id); assert.throws(() => g.tell("pas"), /kilitli/); assert.throws(() => r.sabotage(a, "sis", id), /attın/); r.sabotage(b, "sis", id); assert.throws(() => r.sabotage(c, "kedi", id), /sürüyor/); g.tick(13_000);
  r.purse[f] = 7; r.sabotage(c, "sure", id); assert.throws(() => r.sabotage(d, "deprem", id), /3 sabotajını/); assert.equal(r.deadline, g.now() + 5000); assert.equal(r.view(g.chef()).sab.endless.type, "paskilit"); r.pause(g.ids[0]); g.tick(99_999); r.pause(g.ids[0]); assert.equal(r.deadline, g.now() + 5000);
});
test("tabu sabotaj çizimli: rakip şefi vurur, kendi ekranına yansımaz", () => {
  const g = tabu(6, { clue: "draw" }), { r } = g; r.hand = () => Object.keys(Sabotage.draw); g.begin(); g.tick(5001); g.ink("blue"); const [a, a2] = g.team("red"), cid = r.tb.paper.red; r.purse.red = 8;
  assert.throws(() => r.sabotage(g.chef("red"), "kedi", cid), /Çizerken/); assert.throws(() => r.sabotage(a, "kalem", cid)); assert.throws(() => r.sabotage(a, "sure", cid));
  r.sabotage(a, "dondur", cid); assert.equal(g.ink("blue"), null); assert.ok(g.ink("red")); assert.equal(r.view(g.chef("blue")).sab.effect.type, "dondur"); assert.equal(r.view(a).sab.effect, null); assert.ok(r.view(a).sab.busy[0] > 0);
  r.purse.red = 8; r.sabotage(a2, "simetri", cid); assert.equal(r.view(g.chef("blue")).sab.endless.type, "simetri"); g.tick(10_001); assert.ok(g.ink("blue"));
});
test("tabu: şef çıkarsa sıra geçer, takım tek kalırsa maç biter, izleyen katılabilir", () => {
  const g = tabu(6), { r } = g, t = r.turn; g.begin(); r.removePlayer(g.chef()); assert.notEqual(r.turn, t); assert.equal(r.phase, "ready");
  const late = r.addPlayer("geç").id; r.seat(late, t, "agent"); assert.throws(() => r.seat(late, "blue" === t ? "red" : "blue", "agent")); assert.throws(() => r.seat(late, t, "spy"), /sırayla/);
  while (r.phase !== "over") r.removePlayer(g.team(t, true)[0]); assert.notEqual(r.winner, t); assert.equal(r.reason, "few");
});
test("tabu çizimli: çizen şef çıkarsa yerine başkası geçer", () => { const g = tabu(6, { clue: "draw" }), { r } = g; g.begin(); const c = g.chef("red"); r.removePlayer(c); assert.equal(r.phase, "drawing"); assert.ok(g.chef("red") && g.chef("red") !== c); assert.ok(g.ink("red")); });
test("tabu: kayıttan sürer, eski kayıt açılır, mod değişince takımlar kalır", () => {
  for (const clue of ["word", "draw"]) {
    const g = tabu(4, { clue }), { r, ids } = g; g.begin(); if (clue === "word") g.tell("iyi"); else g.ink("red");
    const s = JSON.parse(JSON.stringify(r.save())), q = new Room("TEST", loadCategories(), r.now); q.load(s); assert.deepEqual(q.tb.pts, r.tb.pts); assert.equal(q.tb.card.word, r.tb.card.word);
    if (clue === "word") { q.tell(q.tb.chef[q.turn], "iyi", q.tb.card.id); assert.equal(q.tb.pts[q.turn], 2); } else { assert.ok(q.missing.size === 2); assert.ok(q.restoreDrawing(r.tb.paper.red, r.drawings()[r.tb.paper.red])); q.guess(g.team("red")[0], q.tb.card.word); assert.equal(q.phase, "reveal"); }
    r.toLobby(ids[0]); r.configure(ids[0], { tabu: false }); assert.equal(r.players.get(ids[1]).team, "blue"); r.seat(ids[0], "red", "spy"); r.seat(ids[1], "blue", "spy"); r.start(ids[0]); assert.equal(r.cards.length, 25); assert.throws(() => r.guess(ids[2], "a"), /Yasak/);
    r.toLobby(ids[0]); r.configure(ids[0], { tabu: true }); r.configure(ids[0], { race: true }); assert.equal(r.settings.tabu, false);
  }
});
