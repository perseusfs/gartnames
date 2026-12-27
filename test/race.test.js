const test = require("node:test");
const assert = require("node:assert/strict");
const { Room } = require("../game.js");
const { loadCategories } = require("../words.js");
const Sabotage = require("../public/sabotage.js");

function race(n = 4, opts = {}) {
  let t = 1000;
  const r = new Room("TEST", loadCategories(), () => t), ids = [];
  for (let i = 0; i < n; i++) ids.push(r.addPlayer("p" + i).id);
  r.configure(ids[0], { race: true, clue: "word", ...opts });
  r.start(ids[0]);
  const g = {
    r, ids, tick: ms => { t += ms; }, chef: () => r.rc.chef,
    run: () => r.rc.order.filter(i => i !== r.rc.chef && !r.rc.out.includes(i) && r.players.has(i)),
    reds: () => r.cards.map((c, i) => (c.color === "red" ? i : -1)).filter(i => i >= 0),
    grey: () => r.cards.map((c, i) => (c.color === "neutral" ? i : -1)).filter(i => i >= 0),
    black: () => r.cards.findIndex(c => c.color === "assassin"),
    give(k = 2) { const x = g.reds().slice(0, k); x.forEach(i => r.aimTarget(r.rc.chef, i)); r.submit(r.rc.chef, null, "zzqx"); return x; },
    pick(id, cards, lock = true) { cards.forEach(c => r.mark(id, c)); if (lock) r.lock(id, r.clue.id); },
    out() { while (r.phase === "guessing") { g.tick(1e6); r.timeout(); } },
    next() { g.tick(1e6); r.timeout(); }
  };
  return g;
}

test("yarış: en az üç kişi, 7 renkli 1 siyah kart, takım gerekmez", () => {
  const r = new Room("T", loadCategories()), a = r.addPlayer("a").id, b = r.addPlayer("b").id;
  r.configure(a, { race: true }); assert.throws(() => r.start(a), /3 kişi/);
  const c = r.addPlayer("c").id; r.watch(b, true); assert.throws(() => r.start(a), /3 kişi/); r.watch(b, false); r.start(a);
  assert.equal(r.cards.length, 25); assert.equal(r.cards.filter(x => x.color === "red").length, 7); assert.equal(r.cards.filter(x => x.color === "assassin").length, 1);
  assert.ok([a, b, c].includes(r.rc.chef));
});
test("yarış: renkleri ve hedefleri yalnızca şef görür", () => {
  const g = race(), { r } = g, [x] = g.run(); r.aimTarget(g.chef(), g.reds()[0]);
  assert.ok(r.view(g.chef()).cards.every(c => c.color)); assert.equal(r.view(g.chef()).race.targets.length, 1);
  assert.ok(r.view(x).cards.every(c => c.color === null)); assert.equal(r.view(x).race.targets, null);
});
test("yarış: hedef 1-3 renkli kart, hedefsiz ipucu gitmez", () => {
  const g = race(), { r } = g;
  assert.throws(() => r.submit(g.chef(), null, "zzqx"), /hedef/); assert.throws(() => r.aimTarget(g.chef(), g.grey()[0]), /renkli/); assert.throws(() => r.aimTarget(g.run()[0], g.reds()[0]));
  g.reds().slice(0, 3).forEach(i => r.aimTarget(g.chef(), i)); assert.throws(() => r.aimTarget(g.chef(), g.reds()[3]), /En çok/);
  r.aimTarget(g.chef(), g.reds()[0]); assert.equal(r.rc.targets.length, 2);
});
test("yarış: seçimler ve kilit süreleri açılana kadar kimseye gitmez, kilit değişmez", () => {
  const g = race(), { r } = g, [a, b, c] = g.run(), [x] = g.give();
  g.tick(3210); g.pick(a, [x]);
  assert.throws(() => r.mark(a, g.grey()[0]), /Kilitledin/); assert.throws(() => r.mark(g.chef(), x));
  for (const who of [b, c, g.chef()]) { const v = r.view(who); assert.deepEqual(v.marks, []); assert.equal(v.race.result, null); assert.deepEqual(v.race.locked, [a]); assert.ok(!JSON.stringify(v).includes("3210")); }
  assert.equal(r.view(a).marks.length, 1);
  g.pick(b, [x], false); assert.throws(() => { r.mark(b, g.grey()[0]); r.mark(b, g.grey()[1]); }, /En çok 2/);
});
test("yarış: herkes kilitleyince açılır; puanlar, en iyi ve şef ödülü", () => {
  const g = race(), { r } = g, [a, b, c] = g.run(), chef = g.chef(), [x, y] = g.give(2);
  g.tick(4000); g.pick(a, [x, y]); g.tick(1000); g.pick(b, [x, y]); g.pick(c, [x, g.black()]);
  assert.equal(r.phase, "reveal");
  assert.deepEqual([a, b, c].map(i => r.rc.scores[i]), [4, 2, -2]); // önce kilitleyen +2
  assert.equal(r.rc.scores[chef], 3); // x: hepsi +2, y: 2/3 +1
  assert.equal(r.view(b).race.result.rows[0].ms, 4000);
});
test("yarış: süre bitince kilitlemeyenin seçimi son anda kilitlenmiş sayılır", () => {
  const g = race(), { r } = g, [a, b] = g.run(), [x] = g.give(1);
  g.pick(a, [x], false); g.tick(60_000); g.pick(b, [], false); r.timeout();
  const row = r.rc.result.rows.find(q => q.id === a); assert.equal(row.locked, false); assert.equal(row.ms, 60_000); assert.equal(row.gain, 3);
  assert.equal(r.rc.scores[g.chef()], 0); // 1/3 yarıdan az
});
test("yarış: her turda şef de kelimeler de değişir, herkes sırayla şef olur", () => {
  const g = race(4, { elim: false }), { r } = g, seen = [], words = new Set();
  for (let i = 0; i < 4; i++) { seen.push(g.chef()); r.cards.forEach(c => words.add(c.word)); g.give(); g.out(); g.next(); }
  assert.equal(new Set(seen).size, 4); assert.equal(words.size, 100); assert.deepEqual(r.rc.out, []);
});
test("yarış: puana ulaşan kazanır, başta eşitlik varsa sürer", () => {
  const g = race(3, { goal: 15 }), { r, ids } = g;
  r.rc.scores[ids[0]] = r.rc.scores[ids[1]] = 16; g.give(); g.out(); g.next(); assert.equal(r.phase, "drawing");
  r.rc.scores[ids[1]] = 18; g.give(); g.out(); g.next(); assert.equal(r.phase, "over"); assert.equal(r.view(ids[0]).race.winner.id, ids[1]);
  assert.equal(r.view(ids[0]).wins[0].n, 1); r.start(ids[0]); assert.ok(Object.values(r.rc.scores).every(x => x === 0));
});
test("yarış: tur dolunca sonuncu elenir, üç kişide durur, hayalet ipucu vermez", () => {
  const g = race(4), { r, ids } = g; r.rc.scores[ids[2]] = -5;
  for (let i = 0; i < 4; i++) { g.give(); g.out(); g.next(); }
  assert.deepEqual(r.rc.out, [ids[2]]);
  for (let i = 0; i < 7; i++) { assert.notEqual(g.chef(), ids[2]); g.give(); g.out(); g.next(); if (r.phase === "over") return; }
  assert.equal(r.rc.out.length, 1); assert.throws(() => { g.give(); r.mark(ids[2], 0); });
});
test("yarış: hayalet turda bir sabotaj atar, yalnızca hedefi etkilenir", () => {
  const g = race(5, { clue: "draw" }), { r, ids } = g; r.hand = () => Object.keys(Sabotage[r.stage]);
  r.rc.out.push(ids[4]); r.skip(ids[0]); const [a, b] = g.run();
  r.aimTarget(g.chef(), g.reds()[0]); r.draw(g.chef(), r.clue.id, { k: "b", c: 0, s: 1, p: [10, 10] });
  assert.throws(() => r.sabotage(a, "kedi", r.clue.id), /elenenler/);
  r.submit(g.chef()); g.tick(6000);
  assert.throws(() => r.sabotage(ids[4], "sis", r.clue.id), /Kime/); assert.throws(() => r.sabotage(ids[4], "sis", r.clue.id, null, g.chef()), /Kime/); assert.throws(() => r.sabotage(ids[4], "dondur", r.clue.id, null, a));
  r.sabotage(ids[4], "sis", r.clue.id, null, a);
  assert.equal(r.view(a).sab.effect.type, "sis"); assert.equal(r.view(b).sab.effect, null); assert.equal(r.view(ids[4]).sab.mine.draw, 0);
  assert.throws(() => r.sabotage(ids[4], "deprem", r.clue.id, null, b), /attın/);
  r.pause(ids[0]); g.tick(50_000); r.pause(ids[0]); assert.equal(r.view(a).sab.effect.type, "sis"); g.tick(12_001); assert.equal(r.view(a).sab.effect, null);
});
test("yarış: hayalet çizerken şefi sabote eder", () => {
  const g = race(4, { clue: "draw" }), { r, ids } = g; r.hand = () => Object.keys(Sabotage[r.stage]);
  r.rc.out.push(ids[3]); r.skip(ids[0]); r.draw(g.chef(), r.clue.id, { k: "b", c: 0, s: 1, p: [10, 10] });
  r.sabotage(ids[3], "simetri", r.clue.id); assert.equal(r.view(g.chef()).sab.endless.type, "simetri");
});
test("yarış: durdurmak kilit süresini saymaz", () => {
  const g = race(3), { r, ids } = g, [a] = g.run(), [x] = g.give(); g.tick(2000); r.pause(ids[0]); g.tick(90_000); r.pause(ids[0]); g.tick(1000); g.pick(a, [x]); assert.equal(r.rc.locks[a], 3000);
});
test("yarış: ayrılan, kopan, geç gelen", () => {
  const g = race(4, { elim: false }), { r, ids } = g; const late = r.addPlayer("geç").id; assert.equal(r.rc.scores[late], 0); assert.ok(g.run().includes(late));
  const c0 = g.chef(); r.removePlayer(c0); assert.notEqual(g.chef(), c0); assert.equal(r.phase, "drawing");
  const [a, b, c] = g.run(), [x] = g.give(); g.pick(a, [x]); g.pick(b, [x]); const p = r.players.get(c); p.connected = false; p.goneAt = r.now();
  r.nudge(); assert.equal(r.phase, "guessing"); g.tick(5001); r.nudge(); assert.equal(r.phase, "reveal"); // yenileyen 5 sn beklenir
  r.removePlayer(a); r.removePlayer(b); assert.equal(r.phase, "over"); assert.equal(typeof r.view(ids[0]), "object");
});
test("yarış: elemeli oyunda geç gelen hayalet olur", () => { const g = race(4), id = g.r.addPlayer("geç").id; assert.ok(g.r.rc.out.includes(id)); assert.ok(g.r.view(id).sab.mine); });
test("yarış: ipucu verilmezse sıra geçer; hedef varken süre bitince çizim gönderilir", () => {
  const g = race(3, { clue: "draw" }), { r } = g, c = g.chef(); g.next(); assert.notEqual(g.chef(), c); assert.match(r.last, /ipucu veremedi/);
  r.aimTarget(g.chef(), g.reds()[0]); r.draw(g.chef(), r.clue.id, { k: "b", c: 0, s: 1, p: [10, 10] }); g.next(); assert.equal(r.phase, "guessing");
});
test("yarış: kayıttan aynen sürer, eski kayıt da açılır", () => {
  const g = race(4), { r, ids } = g, [a, b] = g.run(), [x] = g.give(); g.tick(1500); g.pick(a, [x]);
  const s = JSON.parse(JSON.stringify(r.save())), q = new Room("TEST", loadCategories(), r.now); q.load(s);
  assert.deepEqual(q.rc.locks, r.rc.locks); assert.deepEqual(q.rc.picks, r.rc.picks); g.tick(1000); q.mark(b, x); q.lock(b, q.clue.id); assert.equal(q.rc.locks[b], 2500);
  assert.equal(q.view(ids[0]).race.order.length, 4);
  delete s.rc; delete s.settings.race; delete s.wins; new Room("TEST", loadCategories()).load(s);
});
test("yarış: lobiye dönünce takımlar eski yerinde, takım modu bozulmaz", () => {
  const r = new Room("T", loadCategories()), id = ["a", "b", "c", "d"].map(n => r.addPlayer(n).id);
  [["red", "spy"], ["blue", "spy"], ["red", "agent"], ["blue", "agent"]].forEach(([t, k], i) => r.seat(id[i], t, k));
  r.configure(id[0], { race: true }); r.start(id[0]); r.toLobby(id[0]); assert.equal(r.players.get(id[1]).team, "blue"); assert.equal(r.players.get(id[0]).role, "spy");
  r.configure(id[0], { race: false }); r.start(id[0]); assert.equal(r.cards.filter(c => c.color === r.starting).length, 9); assert.equal(r.view(id[0]).race, undefined);
  assert.throws(() => r.aimTarget(id[0], 1), /Yarış/); assert.throws(() => r.lock(id[0], 1), /Yarış/);
});

test("yarış: mürekkep bitince hedef seçiliyse tahmin başlar, değilse 5 saniye kalır", () => {
  const drain = r => { r.draw(r.rc.chef, r.clue.id, { k: "b", c: 0, s: 1, p: [0, 0] }); for (let i = 1; i <= 20 && r.phase === "drawing" && r.inkLeft > 0; i++) r.draw(r.rc.chef, r.clue.id, { k: "m", p: [i % 2 ? 500 : 0, 0] }); };
  const a = race(4, { clue: "draw" }); a.reds().slice(0, 2).forEach(i => a.r.aimTarget(a.chef(), i)); drain(a.r); assert.equal(a.r.phase, "guessing"); assert.equal(a.r.clue.number, 2);
  const b = race(4, { clue: "draw" }); drain(b.r); assert.equal(b.r.phase, "drawing"); assert.equal(b.r.deadline, 6000); b.reds().slice(0, 2).forEach(i => b.r.aimTarget(b.chef(), i)); b.tick(5001); b.r.timeout(); assert.equal(b.r.phase, "guessing"); assert.equal(b.r.clue.number, 2);
});
