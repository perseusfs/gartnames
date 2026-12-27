const test = require("node:test"), assert = require("node:assert/strict");
const { Room } = require("../game.js"), { loadCategories } = require("../words.js"), L = require("../letters.js");
const Harf = require("../public/letters-data.js");
const cats = loadCategories();
function room(n = 3, set = {}) {
  let t = 1e6; const r = new Room("ABCD", cats, () => t); const p = Array.from({ length: n }, (_, i) => r.addPlayer("P" + i).id);
  r.configure(p[0], { letters: true, ...set });
  return { r, p, go: ms => { t += ms; }, to: () => { t = Math.max(t, r.nextAt); return r.timeout(); }, now: () => t };
}
const begin = x => { x.r.start(x.p[0]); assert.equal(x.r.phase, "ready"); x.to(); assert.equal(x.r.phase, "letters"); x.go(300); return x; };
const wordFor = (x, extra = () => true) => { const fs = require("fs"); const d = fs.readFileSync(__dirname + "/../data/sozluk/sozluk.txt", "utf8").split("\n"); return d.find(w => w.length > 2 && w.includes(x.r.lt.prompt) && !x.r.lt.said.includes(w) && extra(w)); };

test("mod seçimi: harf açılınca yarış ve tabu kapanır", () => {
  const { r, p } = room(2); assert.ok(r.letters); r.configure(p[0], { race: true }); assert.ok(r.race && !r.letters); r.configure(p[0], { letters: true }); assert.ok(!r.race && r.letters); r.configure(p[0], { tabu: true }); assert.ok(!r.letters && r.tabu);
  r.configure(p[0], { race: false, tabu: false, letters: false }); assert.ok(!r.race && !r.tabu && !r.letters);
});
test("iki kişiyle başlar, tek kişiyle başlamaz", () => { const a = room(1); assert.throws(() => a.r.start(a.p[0]), /en az 2/); begin(room(2)); });
test("karışık: harfler kelimenin aynısı, cevap sızmaz, ipuçları sırayla açılır", () => {
  const x = begin(room(3)), { r, p } = x, l = r.lt; assert.notEqual(l.letters, l.word); assert.equal(L.sorted(l.letters), L.sorted(l.word));
  const v = () => r.view(p[1]); assert.ok(!JSON.stringify(v().letters).includes(`"${l.word}"`)); assert.equal(v().letters.cat, null);
  x.to(); assert.equal(v().letters.cat, l.cat); assert.equal(v().letters.first, null); assert.equal(v().letters.worth, 2);
  x.to(); assert.equal(v().letters.first, l.word[0]); assert.equal(v().letters.worth, 1); assert.equal(r.phase, "letters");
  x.to(); assert.equal(r.phase, "reveal"); assert.equal(v().letters.result.id, null); assert.equal(v().letters.result.word, l.word); x.to(); assert.equal(r.phase, "letters"); assert.equal(l.n, 2);
});
test("karışık: ilk bilen puanı alır, hedefe ulaşan kazanır", () => {
  const x = begin(room(3, { letterGoal: 10 })), { r, p } = x;
  assert.ok(r.word(p[1], "zzzz").miss); x.go(300);
  for (let i = 0; i < 4; i++) { assert.ok(r.word(p[1], " " + r.lt.word.toLocaleUpperCase("tr")).right); assert.equal(r.phase, "reveal"); assert.throws(() => r.word(p[2], r.lt.word)); x.to(); x.go(300); }
  assert.equal(r.lt.scores[p[1]], 12); assert.equal(r.phase, "over"); assert.equal(r.view(p[0]).letters.winner.id, p[1]); assert.equal(r.view(p[0]).wins[0].n, 1);
  assert.ok(r.lt.purse[p[1]] < r.lt.purse[p[0]]); r.start(p[0]); assert.equal(r.lt.scores[p[1]], 0); r.skip(p[0]); r.toLobby(p[0]); assert.equal(r.phase, "lobby");
});
test("bomba: yanlış kelimeler geri döner, doğru kelime bombayı geçirir", () => {
  const x = begin(room(3, { letterKind: "bomba" })), { r, p } = x, l = r.lt, me = l.turn, other = p.find(i => i !== me);
  assert.equal(r.view(me).remaining, null, "fitil söylenmez"); assert.throws(() => r.word(other, "kart"), /sende değil/);
  assert.match(r.word(me, "xx").miss, /Türkçe/); x.go(300); l.prompt = "ar"; assert.match(r.word(me, "kedi").miss, /AR/); x.go(300); assert.match(r.word(me, "karta").miss, /Sözlükte yok/); x.go(300);
  const pr = l.prompt; assert.ok(r.word(me, "Karga").right); assert.notEqual(l.turn, me); assert.notEqual(l.prompt, pr); const b = l.turn; x.go(300); l.prompt = "ar"; assert.match(r.word(b, "karga").miss, /kullanıldı/);
});
test("bomba: patlayınca can gider, son kalan kazanır", () => {
  const x = begin(room(3, { letterKind: "bomba", lives: 2 })), { r } = x; let n = 0;
  while (r.phase !== "over" && n++ < 20) { const v = r.lt.turn, c = r.lt.lives[v]; x.go(r.lt.fuse - x.now()); assert.ok(r.timeout()); assert.equal(r.phase, "reveal"); assert.equal(r.lt.lives[v], c - 1); assert.ok(r.lt.result.ex.every(w => w.includes(r.lt.result.prompt))); x.to(); }
  assert.equal(r.phase, "over"); assert.equal(n, 3 + (r.lt.lives[r.lt.winner.id] === 1 ? 2 : 1)); assert.equal(r.lt.fell.length, 2); assert.equal(r.lt.lives[r.lt.winner.id] > 0, true);
});
test("bomba: hızlı geçişte alan en az süreyi bulur, süre her elde kısalır", () => {
  const x = begin(room(2, { letterKind: "bomba" })), { r } = x, l = r.lt; x.go(l.fuse - x.now() - 100); const gaps = [];
  for (let i = 0; i < 9; i++) { assert.ok(r.word(l.turn, wordFor(x)).right); gaps.push(l.fuse - x.now()); x.go(gaps.at(-1) - 100); }
  assert.equal(gaps[0], 5000); assert.equal(gaps[1], 4500); assert.equal(gaps.at(-1), 2000);
});
test("bomba: kopanın sırası geçer, çıkan oyuncu oyunu bozmaz", () => {
  const x = begin(room(3, { letterKind: "bomba" })), { r } = x, a = r.lt.turn, pl = r.players.get(a); pl.connected = false; pl.goneAt = x.now(); assert.ok(!r.nudge()); x.go(6000); assert.ok(r.nudge()); const b = r.lt.turn; assert.notEqual(a, b);
  r.removePlayer(b); assert.ok(r.players.has(r.lt.turn)); assert.equal(r.phase, "letters"); r.removePlayer(a); assert.equal(r.phase, "over");
});
test("aynı harfler: ortak kelime puansız, uzun kelime daha değerli", () => {
  const x = begin(room(2, { letterKind: "ayni" })), { r, p } = x, l = r.lt; l.letters = "kartalem"; const w = (i, t) => { x.go(300); return r.word(p[i], t); };
  assert.equal(w(0, "kart").pts, 2); assert.equal(w(1, "KART").pts, 2); assert.equal(w(0, "kartal").pts, 5); assert.match(w(0, "kartal").miss, /yazdın/); assert.match(w(0, "kitap").miss, /harflerle/); assert.match(w(0, "karata").miss, /harflerle/); assert.match(w(1, "ka").miss, /üç harf/); assert.ok(w(1, "ta rak").right); assert.match(w(1, "elam").miss, /Sözlükte/);
  const v = r.view(p[1]).letters; assert.ok(!JSON.stringify(v).includes("kartal\"")); assert.equal(v.counts[p[0]] >= 2, true);
  x.to(); assert.equal(r.phase, "reveal"); const row = l.result.rows.find(q => q.id === p[0]); assert.equal(row.list.find(q => q.w === "kart").p, 0); assert.equal(row.list.find(q => q.w === "kartal").p, 5);
});
test("aynı harfler: tur sayısı bitince en çok puan kazanır, eşitlikte sürer", () => {
  const x = begin(room(2, { letterKind: "ayni", rounds: 3 })), { r, p } = x; for (let i = 0; i < 3; i++) { x.to(); assert.equal(r.phase, "reveal"); x.to(); } assert.equal(r.phase, "letters"); assert.equal(r.lt.n, 4);
  x.go(300); assert.ok(r.word(p[1], r.lt.long).right); x.to(); x.to(); assert.equal(r.phase, "over"); assert.equal(r.lt.winner.id, p[1]);
});
test("aynı harfler: harfler bereketli", () => { for (let i = 0; i < 6; i++) { const { r } = begin(room(2, { letterKind: "ayni" })); assert.equal(r.lt.letters.length, 8); assert.ok(r.lt.can >= 20, r.lt.letters + r.lt.can); } });
test("puanlar", () => assert.deepEqual([2, 3, 4, 5, 6, 7, 8].map(Harf.points), [0, 1, 2, 3, 5, 8, 8]));
test("sabotaj: bedel, tek hak, kendine atılmaz, dondurma", () => {
  const x = begin(room(3)), { r, p } = x, l = r.lt; l.purse[p[0]] = 3; assert.throws(() => r.hit(p[0], "sis", p[1]), /başlasın/); x.go(2000);
  assert.throws(() => r.hit(p[0], "sis", p[0]), /Kendine/); assert.throws(() => r.hit(p[0], "yok", p[1])); assert.throws(() => r.hit(p[0], "constructor", p[1])); r.hit(p[0], "dondur", p[1]); assert.equal(l.purse[p[0]], 0);
  assert.throws(() => r.hit(p[0], "sis", p[2]), /attın/); assert.throws(() => r.hit(p[2], "sis", p[1]), /payını/); assert.match(r.word(p[1], l.word).miss, /Dondun/); assert.equal(r.view(p[1]).letters.eff.type, "dondur"); x.go(3100); assert.ok(r.word(p[1], l.word).right);
});
test("sabotaj: karıştır yalnızca hedefi etkiler, bombada harfi değiştirir", () => {
  const x = begin(room(3)), { r, p } = x; x.go(2000); const a = r.view(p[2]).letters.letters; r.hit(p[0], "karistir", p[1]); assert.equal(r.view(p[2]).letters.letters, a); assert.equal(r.view(p[1]).letters.eff.type, "karistir"); assert.equal(r.view(p[2]).letters.eff, null);
  const y = begin(room(3, { letterKind: "bomba" })), t = y.r.lt.turn, o = y.p.find(i => i !== t), pr = y.r.lt.prompt; y.go(800); assert.throws(() => y.r.hit(t, "sis"), /sendeyken/); y.r.hit(o, "karistir"); assert.notEqual(y.r.lt.prompt, pr);
  const o2 = y.p.find(i => i !== t && i !== o); assert.throws(() => y.r.hit(o2, "sis"), /payını/);
});
test("sabotaj kapalıysa atılmaz", () => { const x = begin(room(2, { letterSab: false })); x.go(3000); assert.throws(() => x.r.hit(x.p[0], "karistir", x.p[1]), /kapalı/); assert.equal(x.r.view(x.p[0]).letters.purse, null); });
test("bombada donan, çözülünce en az 3 saniye bulur", () => { const x = begin(room(2, { letterKind: "bomba" })), { r, p } = x, l = r.lt; x.go(l.fuse - x.now() - 500); const o = p.find(i => i !== l.turn); l.purse[o] = 6; r.hit(o, "dondur"); assert.equal(l.fuse - x.now(), 6000); });
test("durdurunca süre ve harfler donar", () => {
  for (const k of ["karisik", "bomba", "ayni"]) { const x = begin(room(2, { letterKind: k })), { r, p } = x, left = r.deadline - x.now(); r.pause(p[0]); x.go(50000); assert.equal(r.timeout(), false); const v = r.view(p[1]).letters; assert.equal(v.letters, null); assert.equal(v.prompt, null); assert.throws(() => r.word(r.lt.turn || p[1], "kart")); r.pause(p[0]); assert.equal(r.deadline - x.now(), left); }
});
test("kayıttan dönünce sürer, kayıtta oyun bozulmaz", () => {
  for (const k of ["karisik", "bomba", "ayni"]) {
    const x = begin(room(3, { letterKind: k })), { r } = x; x.go(4000); if (k === "bomba") r.word(r.lt.turn, wordFor(x));
    const d = JSON.parse(JSON.stringify(r.save())); let t = 5e6; const b = new Room("ABCD", cats, () => t); b.load(d); for (const q of b.players.values()) q.connected = true;
    assert.equal(b.phase, "letters"); assert.deepEqual(b.lt.scores, r.lt.scores); assert.equal(b.lt.prompt, r.lt.prompt); assert.equal(b.lt.word, r.lt.word); let n = 0; while (b.phase === "letters" && n++ < 9) { t = Math.max(t + 1, b.nextAt); b.timeout(); } assert.equal(b.phase, "reveal"); b.view([...b.players.keys()][0]);
  }
});
test("sonradan gelen: karışıkta oynar, bombada izler", () => {
  const x = begin(room(2)), y = begin(room(2, { letterKind: "bomba" })); const a = x.r.addPlayer("Yeni"); x.go(300); assert.ok(x.r.word(a.id, x.r.lt.word).right); const b = y.r.addPlayer("Yeni"); assert.equal(y.r.lt.lives[b.id], 0); y.go(800); y.r.hit(b.id, "karistir");
});
test("izleyen başlatınca oyuna girmez, oyun bitince eski takımlar döner", () => { const x = room(3), { r, p } = x; r.watch(p[2], true); r.players.get(p[0]).team = "blue"; r.start(p[0]); assert.deepEqual(new Set(r.lt.order), new Set([p[0], p[1]])); r.toLobby(p[0]); assert.equal(r.players.get(p[0]).team, "blue"); });
