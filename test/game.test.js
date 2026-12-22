const test = require("node:test");
const assert = require("node:assert/strict");
const { Room } = require("../game.js");
const { loadCategories, loadHard, parseCustom } = require("../words.js");
const { seal, open } = require("../seal.js");
const Ops = require("../public/ops.js");

function setup() {
  let t = 1000;
  const r = new Room("TEST", loadCategories(), () => t);
  const p = {};
  for (const [k, team, role] of [["rs", "red", "spy"], ["ra", "red", "agent"], ["bs", "blue", "spy"], ["ba", "blue", "agent"]]) {
    p[k] = r.addPlayer(k).id; r.seat(p[k], team, role);
  }
  r.start(p.rs);
  const g = {
    r, p, tick: ms => { t += ms; },
    spy: () => p[r.turn === "red" ? "rs" : "bs"], agent: () => p[r.turn === "red" ? "ra" : "ba"],
    other: () => (r.turn === "red" ? "blue" : "red"),
    find: c => r.cards.findIndex(x => x.color === c && !x.revealed),
    ink: () => r.draw(g.spy(), r.clue.id, { k: "b", c: 0, s: 1, p: [10, 10] }),
    give: n => { g.ink(); r.submit(g.spy(), n); },
    open: c => r.reveal(g.agent(), g.find(c), r.clue.id)
  };
  return g;
}
const count = (r, c) => r.cards.filter(x => x.color === c).length;

test("tahta 9-8-7-1 dağılır, kelimeler farklıdır", () => {
  const { r } = setup();
  assert.equal(count(r, r.starting), 9);
  assert.equal(count(r, r.starting === "red" ? "blue" : "red"), 8);
  assert.equal(count(r, "neutral"), 7); assert.equal(count(r, "assassin"), 1);
  assert.equal(new Set(r.cards.map(c => c.word)).size, 25);
});
test("gizli renkler ajanlara ve izleyicilere gitmez", () => {
  const { r, p } = setup();
  const guest = r.addPlayer("izleyici").id;
  for (const id of [p.ra, p.ba, guest]) assert.ok(r.view(id).cards.every(c => c.color === null));
  assert.ok(r.view(p.bs).cards.every(c => c.color));
});
test("boş çizimle ipucu verilmez, beyaz çizgi mürekkep sayılmaz", () => {
  const g = setup();
  assert.throws(() => g.r.submit(g.spy(), 2), /çiz/);
  g.r.draw(g.spy(), g.r.clue.id, { k: "b", c: 2, s: 1, p: [1, 1] });
  assert.throws(() => g.r.submit(g.spy(), 2), /çiz/);
  g.give(2); assert.equal(g.r.phase, "guessing");
});
test("sayı + 1 tahmin hakkı vardır", () => {
  const g = setup(), team = g.r.turn;
  g.give(1); g.open(team); assert.equal(g.r.turn, team);
  g.open(team); assert.notEqual(g.r.turn, team); assert.equal(g.r.phase, "drawing");
});
test("sınırsız ve 0 ipucunda hak bitmez", () => {
  for (const n of [0, -1]) {
    const g = setup(), team = g.r.turn;
    g.give(n); for (let i = 0; i < 8; i++) g.open(team);
    assert.equal(g.r.turn, team); assert.equal(g.r.phase, "guessing");
    g.open(team); assert.equal(g.r.phase, "over"); assert.equal(g.r.winner, team);
  }
});
test("tarafsız ve rakip kart turu bitirir", () => {
  for (const pick of ["neutral", "opp"]) {
    const g = setup(), team = g.r.turn;
    g.give(3); g.open(pick === "opp" ? g.other() : pick);
    assert.notEqual(g.r.turn, team);
  }
});
test("suikastçı oyunu kaybettirir", () => {
  const g = setup(), team = g.r.turn;
  g.give(1); g.open("assassin");
  assert.equal(g.r.phase, "over"); assert.notEqual(g.r.winner, team); assert.equal(g.r.reason, "assassin");
  assert.ok(g.r.view(g.p.ra).cards.every(c => c.color));
});
test("rakibin son kartını açmak rakibe kazandırır", () => {
  const g = setup(), opp = g.other();
  while (g.r.left(opp) > 1) g.r.cards[g.find(opp)].revealed = true;
  g.give(1); g.open(opp);
  assert.equal(g.r.phase, "over"); assert.equal(g.r.winner, opp);
});
test("en az bir tahmin yapılmadan geçilemez, sonra geçilir", () => {
  const g = setup(), team = g.r.turn;
  g.give(3); assert.throws(() => g.r.pass(g.agent()), /En az bir/);
  g.open(team); g.r.pass(g.agent()); assert.notEqual(g.r.turn, team);
});
test("sırası olmayan kart açamaz, şef tahmin edemez", () => {
  const g = setup(); g.give(2);
  const opp = g.r.turn === "red" ? g.p.ba : g.p.ra;
  assert.throws(() => g.r.reveal(opp, 0, g.r.clue.id)); assert.throws(() => g.r.reveal(g.spy(), 0, g.r.clue.id));
});
test("süre dolunca: boşsa sıra geçer, çizim varsa gönderilir", () => {
  const g = setup(), team = g.r.turn;
  assert.equal(g.r.timeout(), false);
  g.tick(90_000); assert.equal(g.r.timeout(), true); assert.notEqual(g.r.turn, team);
  g.ink(); g.r.setDraft(g.spy(), 3); g.tick(90_000); g.r.timeout();
  assert.equal(g.r.phase, "guessing"); assert.equal(g.r.clue.number, 3);
  g.tick(120_000); g.r.timeout(); assert.equal(g.r.turn, team);
});
test("oyun ortasında: şef ajan olamaz, takım değişmez, kopan şefin yeri alınır", () => {
  const { r, p } = setup();
  assert.throws(() => r.seat(p.rs, "red", "agent")); assert.throws(() => r.seat(p.ra, "blue", "agent"));
  assert.throws(() => r.seat(p.ra, "red", "spy"), /zaten/);
  r.seat(p.rs, null); assert.throws(() => r.seat(p.rs, "red", "agent"));
  assert.ok(r.view(p.rs).cards.every(c => c.color === null));
  r.seat(p.ra, "red", "spy"); assert.equal(r.spy("red").id, p.ra);
});
test("art arda oyunlarda kelimeler tekrar etmez", () => {
  const { r, p } = setup();
  const a = r.cards.map(c => c.word); r.toLobby(p.rs); r.start(p.rs);
  assert.equal(r.cards.filter(c => a.includes(c.word)).length, 0);
});
test("özel kelimeler ayrıştırılır", () => {
  assert.deepEqual(parseCustom(" Halı saha, halı saha\n\nİş;x"), ["Halı saha", "İş", "x"]);
});
test("çizim komutları doğrulanır", () => {
  const ops = [];
  for (const bad of [null, { k: "b", c: 99, s: 0, p: [1, 1] }, { k: "b", c: 0, s: 0, p: [NaN, 1] }, { k: "m", p: [1, 1] }, { k: "f", c: 0, p: [900, 1] }, { k: "b", c: 0, s: 0, p: [1, 1, 2] }])
    assert.equal(Ops.apply(ops, bad), false);
  assert.ok(Ops.apply(ops, { k: "b", c: 0, s: 0, p: [1, 1] })); assert.ok(Ops.apply(ops, { k: "m", p: [5, 5] }));
  Ops.apply(ops, { k: "c" }); assert.equal(Ops.hasInk(ops), false);
  Ops.apply(ops, { k: "u" }); assert.equal(Ops.hasInk(ops), true);
});
test("kart numarası tam sayı değilse reddedilir", () => {
  const g = setup(); g.give(2);
  for (const bad of ["__proto__", "length", "0", null, 1.5, -1, 25, [1]]) {
    assert.throws(() => g.r.mark(g.agent(), bad)); assert.throws(() => g.r.reveal(g.agent(), bad, g.r.clue.id));
  }
  assert.equal(g.r.clue.guesses.length, 0); assert.equal([].revealed, undefined);
});
test("itiraz: süre durur, kabul sırayı geçirir, ret oyunu sürdürür, ipucu başına bir kez", () => {
  const g = setup(), rival = () => (g.r.turn === "red" ? g.p.bs : g.p.rs);
  assert.throws(() => g.r.object(rival())); // boş kâğıda itiraz yok
  g.give(2); g.tick(20_000);
  assert.throws(() => g.r.object(g.agent())); assert.throws(() => g.r.object(g.spy()));
  g.r.object(rival());
  assert.throws(() => g.open("neutral"), /İtiraz/); assert.throws(() => g.r.answer(rival(), true));
  g.tick(10_000); g.r.answer(g.spy(), false);
  assert.equal(g.r.view(g.spy()).remaining, 100_000); assert.throws(() => g.r.object(rival()));
  const g2 = setup(), team = g2.r.turn; g2.ink(); g2.r.object(g2.r.turn === "red" ? g2.p.bs : g2.p.rs);
  assert.equal(g2.r.draw(g2.spy(), g2.r.clue.id, { k: "u" }), null);
  g2.r.answer(g2.spy(), true); assert.notEqual(g2.r.turn, team); assert.equal(g2.r.objection, null);
  g2.ink(); g2.r.object(g2.r.turn === "red" ? g2.p.bs : g2.p.rs); g2.tick(20_000); g2.r.timeout(); assert.equal(g2.r.turn, team);
});
test("doğru tahmin süre ekler, skor birikir ve sıfırlanır", () => {
  const g = setup(), team = g.r.turn;
  g.give(-1); g.open(team); assert.equal(g.r.view(g.spy()).remaining, 135_000);
  g.open("assassin"); const w = g.r.winner; assert.equal(g.r.score[w], 1);
  g.r.start(g.p.rs); assert.equal(g.r.score[w], 1); g.r.resetScore(g.p.rs); assert.equal(g.r.score[w], 0);
});
test("zorluk: kolay ve zor desteler ayrıktır, zor listedeki her kelime bir kategoride vardır", () => {
  const { r, p } = setup(); r.toLobby(p.rs);
  const pool = l => { r.configure(p.rs, { level: l }); return new Set(r.pool().keys()); };
  const e = pool("easy"), h = pool("hard"), m = pool("mixed");
  assert.equal(e.size + h.size, m.size); assert.equal(h.size, loadHard().size); assert.ok([...e].every(w => !h.has(w)));
});
test("kayıt: oda aynen geri kurulur, çizimler doğrulanarak eklenir", () => {
  const g = setup(); g.give(2); g.open(g.r.turn); const save = JSON.parse(JSON.stringify(g.r.save()));
  assert.ok(!JSON.stringify(save).includes('"ops"'));
  const n = new Room("TEST", loadCategories()); n.load(save);
  assert.deepEqual(n.cards, g.r.cards); assert.equal(n.phase, "guessing"); assert.equal(n.clue, n.clues[0]);
  const id = n.clue.id; assert.deepEqual(n.drawings(), {});
  assert.equal(n.restoreDrawing(id, [{ k: "s", c: 0, s: 1, p: [1, "x"] }]), false); assert.equal(n.restoreDrawing(999, []), false);
  assert.equal(n.restoreDrawing(id, g.r.clue.ops), true); assert.deepEqual(n.clue.ops, g.r.clue.ops); assert.equal(n.restoreDrawing(id, []), false);
});
test("kayıt şifrelidir, kurcalanırsa açılmaz", () => {
  const s = seal({ v: 1, x: "gizli" }); assert.ok(!Buffer.from(s, "base64").toString().includes("gizli"));
  assert.equal(open(s).x, "gizli"); const b = Buffer.from(s, "base64"); b[40] ^= 1; assert.equal(open(b.toString("base64")), null); assert.equal(open("x"), null);
});
