const test = require("node:test");
const assert = require("node:assert/strict");
const { Room } = require("../game.js");
const { loadCategories, loadHard, parseCustom } = require("../words.js");
const { seal, open } = require("../seal.js");
const Sabotage = require("../public/sabotage.js");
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
test("çizim sabotajı: yalnızca rakip, çizim başlayınca, aynı anda bir tane, kişi başı bir, kasadan ödenir", () => {
  const g = setup(), id = g.r.clue.id, red = g.r.turn === "red", rs = g.p[red ? "bs" : "rs"], ra = g.p[red ? "ba" : "ra"], team = red ? "blue" : "red";
  const third = g.r.addPlayer("x").id, fourth = g.r.addPlayer("y").id; g.r.seat(third, team, "agent"); g.r.seat(fourth, team, "agent");
  const hit = (who, type) => g.r.sabotage(who, type, id);
  assert.throws(() => hit(rs, "ters"), /Çizmeye başlasın/); g.ink(); g.r.purse[team] = 5;
  assert.throws(() => hit(g.spy(), "ters"), /rakip/); assert.throws(() => hit(g.agent(), "ters"), /rakip/);
  for (const bad of ["__proto__", "constructor", null, {}, "korna", "sis"]) assert.throws(() => hit(rs, bad), /yok/);
  hit(rs, "gorme"); assert.equal(g.r.purse[team], 3); assert.equal(g.r.view(g.spy()).sab.effect.type, "gorme"); assert.equal(g.r.view(g.spy()).sab.mine, null);
  assert.throws(() => hit(ra, "kedi"), /sürüyor/); g.tick(Sabotage.DURATION); assert.equal(g.r.view(g.spy()).sab.effect, null);
  assert.throws(() => hit(rs, "dev"), /efektini attın/); assert.throws(() => hit(ra, "gorme"), /kullanıldı/);
  hit(ra, "don"); assert.equal(g.r.purse[team], 1); g.tick(Sabotage.DURATION);
  assert.throws(() => hit(third, "renk"), /yeterli puan/); assert.equal(g.r.purse[team], 1); hit(third, "kedi"); g.tick(Sabotage.DURATION);
  g.r.purse[team] = 6; assert.throws(() => hit(fourth, "dev"), /en çok üç/); assert.equal(g.r.purse[team], 6);
  g.r.submit(g.spy(), 1); assert.throws(() => hit(fourth, "dev")); assert.equal(g.r.view(ra).sab.effect, null);
});
test("kasa: doğru kart, sayıyı tamamlama, rakip hatası, geriden gelme, üst sınır", () => {
  const g = setup(), t = g.r.turn, o = g.other(); assert.deepEqual(g.r.purse, { red: 2, blue: 2 });
  g.give(2); g.open(t); assert.equal(g.r.purse[t], 3); g.open(t); assert.equal(g.r.purse[t], 5, "sayı tamamlanınca +2");
  g.open(t); assert.equal(g.r.purse[t], 6, "üst sınır, fazladan tahmin yalnızca +1"); assert.equal(g.r.turn, o);
  // t 6, o 8 kaldı: 2 kart geride, destek yok
  assert.equal(g.r.purse[o], 2); g.give(1); g.open("neutral"); assert.equal(g.r.purse[t], 6); assert.equal(g.r.purse[o], 2);
  g.give(1); g.open(t); g.r.pass(g.agent()); assert.equal(g.r.left(o) - g.r.left(t), 3); assert.equal(g.r.purse[o], 3, "3 geride: +1");
  g.give(-1); g.open(o); g.open(o); assert.equal(g.r.purse[o], 5, "sınırsız ipucunda ek yok"); g.r.purse[t] = 0;
  g.open(t); assert.equal(g.r.purse[t], 1, "rakip bizim kartı açtı"); 
  const s = JSON.parse(JSON.stringify(g.r.save())), n = new Room("TEST", loadCategories()); n.load(s); assert.deepEqual(n.purse, g.r.purse);
  delete s.purse; n.load(s); assert.deepEqual(n.purse, { red: 2, blue: 2 });
  g.r.toLobby(g.p.rs); g.r.start(g.p.rs); assert.deepEqual(g.r.purse, { red: 2, blue: 2 });
});
test("ses sabotajı: düşünme aşamasında, kişiye üç hak, bekleme süresi, kasadan düşmez", () => {
  const g = setup(), rival = () => (g.r.turn === "red" ? g.p.ba : g.p.ra), mate = () => (g.r.turn === "red" ? g.p.bs : g.p.rs);
  assert.throws(() => g.r.noise(rival(), "korna", g.r.clue.id)); g.give(2); const id = g.r.clue.id;
  assert.throws(() => g.r.noise(g.agent(), "korna", id)); assert.equal(g.r.noise(rival(), "korna", id).left, 2);
  assert.throws(() => g.r.noise(rival(), "sinek", id), /bekle/); assert.throws(() => g.r.noise(mate(), "sinek", id), /Takım arkadaşın/);
  for (let i = 0; i < 2; i++) { g.tick(3000); g.r.noise(rival(), "gaz", id); } g.tick(3000);
  assert.throws(() => g.r.noise(rival(), "gaz", id), /bitti/); g.r.noise(mate(), "gaz", id); assert.deepEqual(g.r.purse, { red: 2, blue: 2 });
});
test("sabotaj lobiden kapanır, eski kayıtta alan yoksa bozulmaz", () => {
  const g = setup(); g.ink(); const s = JSON.parse(JSON.stringify(g.r.save())); delete s.settings.sabotage; delete s.clue.sab;
  const n = new Room("TEST", loadCategories()); n.load(s); assert.equal(n.view(g.agent()).sab.teamLeft, 3);
  g.r.toLobby(g.p.rs); g.r.configure(g.p.rs, { sabotage: false }); g.r.start(g.p.rs); g.ink();
  assert.throws(() => g.r.sabotage(g.r.turn === "red" ? g.p.bs : g.p.rs, "ters", g.r.clue.id), /kapalı/); assert.equal(g.r.view(g.spy()).sab, null);
});
function wordGame(sabotage = true) {
  const g = setup(); g.r.toLobby(g.p.rs); g.r.configure(g.p.rs, { clue: "word", sabotage }); g.r.start(g.p.rs); return g;
}
test("klasik mod: tek kelime, tahtadaki kelime ve ekli hali olmaz, çizim kapalı", () => {
  const g = wordGame(); g.r.cards[0].word = "balık"; g.r.cards[1].word = "maden suyu"; g.r.cards[2].word = "kar";
  g.r.cards.slice(3).forEach((c, i) => { c.word = "zz" + "abcdefghijklmnoprstuvyz"[i]; });
  const say = w => g.r.submit(g.spy(), 2, w);
  for (const w of ["", " ", undefined, {}, "iki kelime", "abc1", "-", "x".repeat(25)]) assert.throws(() => say(w), /kelime|ipucu/, String(w));
  for (const w of ["balık", "BALIK", "Balıkçı", "maden", "suyu", "KAR", "madenci"]) assert.throws(() => say(w), /tahtada/, w);
  assert.equal(g.r.draw(g.spy(), g.r.clue.id, { k: "b", c: 0, s: 1, p: [1, 1] }), null);
  assert.equal(g.r.view(g.agent()).clue.word, null);
  say("kart"); assert.equal(g.r.phase, "guessing"); assert.equal(g.r.view(g.agent()).clue.word, "kart"); assert.equal(g.r.view(g.agent()).guessesLeft, 3);
});
test("klasik mod: açılmış kartın kelimesi serbest, süre dolunca sıra geçer, itiraz ipucundan sonra", () => {
  const g = wordGame(), team = g.r.turn, rival = team === "red" ? g.p.bs : g.p.rs;
  assert.throws(() => g.r.object(rival), /ipucu yok/); g.r.cards[0].word = "zurna"; g.r.cards[0].revealed = true;
  g.r.submit(g.spy(), 1, "zurna"); g.r.object(rival); g.r.answer(g.spy(), true); assert.notEqual(g.r.turn, team);
  g.tick(90_000); g.r.timeout(); assert.equal(g.r.turn, team); assert.match(g.r.last, /ipucu verilmedi/);
  const n = new Room("TEST", loadCategories()); n.load(JSON.parse(JSON.stringify(g.r.save()))); assert.equal(n.missing.size, 0); assert.equal(n.clues[0].word, "zurna");
});
test("klasik sabotaj: kendi listesi var, ilk beş saniye kapalı; sabotajsız modda hiç yok", () => {
  const g = wordGame(), rival = g.r.turn === "red" ? g.p.ba : g.p.ra, id = g.r.clue.id;
  assert.throws(() => g.r.sabotage(rival, "sis", id), /düşünsün/); g.tick(5000);
  assert.throws(() => g.r.sabotage(rival, "dev", id), /yok/); g.r.sabotage(rival, "sis", id); assert.equal(g.r.view(g.spy()).sab.effect.type, "sis");
  const h = wordGame(false); h.tick(6000); assert.equal(h.r.view(h.spy()).sab, null);
  assert.throws(() => h.r.sabotage(h.r.turn === "red" ? h.p.ba : h.p.ra, "sis", h.r.clue.id), /kapalı/);
});
test("seri: 3 oyunlukta 2 alan kazanır, sonraki başlangıçta sıfırlanır, başlayan takım değişir, şef döner", () => {
  const g = setup(); g.r.toLobby(g.p.rs); g.r.configure(g.p.rs, { series: 3 }); g.r.start(g.p.rs);
  const lose = team => { while (g.r.turn !== team) g.r.skip(g.p.rs); const spy = g.r.spy(team).id, ag = g.r.agents(team)[0].id;
    g.r.draw(spy, g.r.clue.id, { k: "b", c: 0, s: 1, p: [9, 9] }); g.r.submit(spy, 1); g.r.reveal(ag, g.find("assassin"), g.r.clue.id); };
  const s1 = g.r.starting; lose("blue"); assert.deepEqual(g.r.score, { red: 1, blue: 0 }); assert.equal(g.r.champion, null);
  assert.deepEqual(g.r.view(g.p.ra).next, ["ra", "ba"]); g.r.start(g.p.rs); assert.equal(g.r.spy("red").id, g.p.ra); assert.notEqual(g.r.starting, s1);
  assert.ok(g.r.view(g.p.rs).cards.every(c => !c.color), "eski şef ajan oldu, renkleri görmez");
  lose("red"); g.r.start(g.p.rs); lose("blue"); assert.equal(g.r.champion, "red"); assert.equal(g.r.view(g.p.ra).total.find(x => x.name === "ba").wrong, 2);
  g.r.start(g.p.rs); assert.deepEqual(g.r.score, { red: 0, blue: 0 }); assert.equal(g.r.champion, null); assert.equal(g.r.total.size, 0);
});
test("tek oyun: şampiyon ilan edilmez, skor birikir; şef sabit seçilirse dönmez", () => {
  const g = setup(); g.r.settings.rotate = false; const spies = [g.r.spy("red").id, g.r.spy("blue").id];
  g.give(1); g.open("assassin"); assert.equal(g.r.champion, null); g.r.start(g.p.rs); assert.deepEqual([g.r.spy("red").id, g.r.spy("blue").id], spies);
});
test("karıştır: dengeli takımlar, şeflik en az yapana gider", () => {
  const { r, p } = setup(); assert.throws(() => r.shuffleTeams(p.rs), /sürerken/); r.toLobby(p.rs);
  for (const n of ["e", "f", "g"]) r.addPlayer(n); assert.throws(() => r.shuffleTeams(p.ra), /oda sahibi/);
  for (let i = 0; i < 40; i++) {
    r.shuffleTeams(p.rs); const n = t => [...r.players.values()].filter(x => x.team === t).length;
    assert.equal(n("red") + n("blue"), 7); assert.ok(Math.abs(n("red") - n("blue")) === 1); assert.ok(r.spy("red") && r.spy("blue"));
    assert.ok(r.spy("red").spied === 0 && r.spy("blue").spied === 0); // rs ve bs zaten bir kez yaptı
  }
});
test("istatistik: doğru, yanlış, hatasız seri, sabotaj", () => {
  const g = setup(), t = g.r.turn, ag = g.agent();
  g.give(2); g.open(t); g.open(t); g.open(t); const s = g.r.stats.get(ag); assert.deepEqual([s.good, s.wrong, s.best], [3, 0, 3]);
  g.give(1); g.open("assassin"); assert.equal(g.r.view(ag).stats.find(x => x.wrong).wrong, 1); assert.equal(g.r.view(ag).total, undefined);
});
test("kalkan ve ayna: gizli kurulur, ilk efekti boşa düşürür ya da rakibin turuna yollar", () => {
  const g = setup(), t = g.r.turn, o = g.other(), rival = () => (g.r.turn === "red" ? g.p.ba : g.p.ra), mate = () => (g.r.turn === "red" ? g.p.bs : g.p.rs);
  assert.throws(() => g.r.raise(rival(), "kalkan", g.r.clue.id)); assert.throws(() => g.r.raise(g.agent(), "__proto__", g.r.clue.id)); assert.throws(() => g.r.raise(g.agent(), "ayna", g.r.clue.id), /puan/);
  g.r.raise(g.agent(), "kalkan", g.r.clue.id); assert.equal(g.r.purse[t], 0); assert.equal(g.r.view(rival()).sab.purse[t], 2); assert.equal(g.r.view(rival()).sab.shield, undefined); assert.equal(g.r.view(g.spy()).sab.purse[t], 0);
  g.ink(); g.r.sabotage(rival(), "kedi", g.r.clue.id); assert.equal(g.r.effect, null); assert.equal(g.r.view(rival()).sab.blocked.kind, "kalkan"); assert.equal(g.r.view(rival()).sab.purse[t], 0);
  g.r.purse[o] = 2; g.r.sabotage(mate(), "gorme", g.r.clue.id); assert.equal(g.r.effect.type, "gorme", "yalnızca ilki"); assert.throws(() => g.r.raise(g.agent(), "kalkan", g.r.clue.id), /kurdunuz/);
  g.r.submit(g.spy(), 1); g.open("neutral"); // sıra o'da
  g.r.purse = { red: 6, blue: 6 }; g.r.raise(g.agent(), "ayna", g.r.clue.id); g.ink(); g.r.sabotage(rival(), "don", g.r.clue.id); assert.equal(g.r.effect, null);
  g.r.submit(g.spy(), 1); g.open("neutral"); assert.equal(g.r.turn, t); assert.equal(g.r.effect, null); g.ink(); assert.equal(g.r.effect.type, "don"); assert.equal(g.r.pending[t].length, 0);
});
test("ajanlara görsel sabotaj: 5 saniye sonra, takıma iki, kasadan; tur bitince silinir", () => {
  const g = setup(), id = g.r.clue.id, rs = g.r.turn === "red" ? g.p.bs : g.p.rs, ra = g.r.turn === "red" ? g.p.ba : g.p.ra, team = g.other(); g.r.purse[team] = 6;
  g.ink(); g.r.sabotage(rs, "kedi", id); g.r.submit(g.spy(), 2); assert.throws(() => g.r.sabotage(rs, "sis", id), /düşünsün/); g.tick(5000);
  assert.throws(() => g.r.sabotage(rs, "dev", id), /yok/); g.r.sabotage(rs, "sis", id); assert.equal(g.r.purse[team], 3); assert.equal(g.r.view(g.agent()).sab.effect.where, "agent");
  g.tick(Sabotage.DURATION); assert.throws(() => g.r.sabotage(rs, "kedi", id), /efektini attın/); g.r.sabotage(ra, "kedi", id); g.tick(Sabotage.DURATION);
  const x = g.r.addPlayer("x").id; g.r.seat(x, team, "agent"); assert.throws(() => g.r.sabotage(x, "takla", id), /en çok iki/);
  const n = new Room("TEST", loadCategories()); n.load(JSON.parse(JSON.stringify(g.r.save()))); assert.equal(n.stats.get(rs).sab, 2); assert.equal(n.stageSab.length, 2);
  g.open("neutral"); assert.equal(g.r.effect, null);
});
test("süreyi sil: 5 puan, kalan süre 5 saniye, sınırsız sürede de işler, ayna geri yollar", () => {
  for (const drawTime of [90, 0]) {
    const g = setup(); g.r.settings.drawTime = drawTime; g.r.setDeadline(drawTime); const id = g.r.clue.id, t = g.r.turn, o = g.other(), rival = g.r.turn === "red" ? g.p.ba : g.p.ra;
    g.ink(); g.r.purse[o] = 4; assert.throws(() => g.r.sabotage(rival, "sure", id), /puan/); g.r.purse[o] = 6;
    g.r.sabotage(rival, "sure", id); assert.equal(g.r.purse[o], 1); assert.equal(g.r.view(g.spy()).remaining, 5000);
    g.tick(5000); assert.equal(g.r.timeout(), true); assert.equal(g.r.phase, "guessing"); assert.equal(g.r.turn, t);
  }
  const g = setup(), rival = g.r.turn === "red" ? g.p.ba : g.p.ra; g.ink(); g.tick(86_000); g.r.purse = { red: 6, blue: 6 };
  assert.throws(() => g.r.sabotage(rival, "sure", g.r.clue.id), /zaten/); assert.equal(g.r.purse[g.other()], 6);
  const w = wordGame(), t = w.r.turn, foe = t === "red" ? w.p.ba : w.p.ra; w.r.purse = { red: 6, blue: 6 }; w.r.raise(w.agent(), "ayna", w.r.clue.id); w.tick(5000);
  w.r.sabotage(foe, "sure", w.r.clue.id); assert.ok(w.r.view(foe).remaining > 80_000, "ayna korudu"); w.r.skip(w.p.rs);
  assert.notEqual(w.r.turn, t); assert.equal(w.r.view(foe).remaining, 9000, "tur başında duyuru payıyla");
});
test("süresiz sabotaj: aşama boyunca sürer, bir tane, üstüne süreli biner, aşama değişince biter", () => {
  const g = setup(), id = g.r.clue.id, team = g.other(), rs = g.r.turn === "red" ? g.p.bs : g.p.rs, ra = g.r.turn === "red" ? g.p.ba : g.p.ra;
  const x = g.r.addPlayer("x").id; g.r.seat(x, team, "agent"); g.ink(); assert.throws(() => g.r.sabotage(rs, "renk", id), /puan/); g.r.purse[team] = 6;
  g.r.sabotage(rs, "renk", id); assert.equal(g.r.purse[team], 3); assert.equal(g.r.view(g.spy()).sab.endless.type, "renk"); g.tick(60_000);
  assert.equal(g.r.view(g.spy()).sab.endless.type, "renk"); assert.throws(() => g.r.sabotage(ra, "dev", id), /süresiz/);
  g.r.sabotage(ra, "kedi", id); const v = g.r.view(g.spy()).sab; assert.deepEqual([v.endless.type, v.effect.type], ["renk", "kedi"]);
  const n = new Room("TEST", loadCategories()); n.load(JSON.parse(JSON.stringify(g.r.save()))); assert.equal(n.endless.type, "renk");
  g.r.submit(g.spy(), 1); assert.equal(g.r.view(g.agent()).sab.endless, null); g.r.purse[team] = 6; g.tick(5000);
  g.r.sabotage(rs, "fener", id); assert.equal(g.r.view(g.agent()).sab.endless.type, "fener"); g.open("neutral"); assert.equal(g.r.endless, null);
});
test("süresiz efekt aynadan dönünce rakibin turunda sürer", () => {
  const g = setup(), t = g.r.turn, foe = t === "red" ? g.p.ba : g.p.ra; g.r.purse = { red: 6, blue: 6 }; g.r.raise(g.agent(), "ayna", g.r.clue.id); g.ink(); g.r.sabotage(foe, "ters", g.r.clue.id);
  assert.equal(g.r.endless, null); g.r.skip(g.p.rs); assert.equal(g.r.endless, null); g.ink(); assert.equal(g.r.endless.type, "ters"); g.tick(40_000); assert.equal(g.r.endless.type, "ters");
});
test("durdurma: süre, efekt, çizim, tahmin ve sabotaj donar, kaldığı yerden sürer", () => {
  const g = setup(), rival = g.r.turn === "red" ? g.p.ba : g.p.ra, id = g.r.clue.id; assert.throws(() => g.r.pause(g.p.ra), /oda sahibi/);
  g.ink(); g.r.sabotage(rival, "kedi", id); g.tick(4000); g.r.pause(g.p.rs); g.tick(600_000); assert.equal(g.r.timeout(), false);
  assert.equal(g.ink(), null); assert.throws(() => g.r.submit(g.spy(), 1)); assert.throws(() => g.r.sabotage(rival, "dev", id)); assert.throws(() => g.r.raise(g.agent(), "kalkan", id)); assert.equal(g.r.canObject(g.p.bs), false);
  const v = g.r.view(g.p.ra); assert.ok(v.paused); assert.equal(v.remaining, 86_000);
  const n = new Room("TEST", loadCategories()); n.load(JSON.parse(JSON.stringify(g.r.save()))); assert.ok(n.paused); assert.equal(n.view(g.p.ra).remaining, 86_000);
  g.r.pause(g.p.rs); assert.equal(g.r.view(g.p.ra).remaining, 86_000); assert.equal(g.r.view(g.p.ra).sab.effect.remaining, 8000);
  g.r.submit(g.spy(), 1); g.r.pause(g.p.rs); assert.throws(() => g.open("neutral"), /durduruldu/); assert.throws(() => g.r.pass(g.agent())); g.r.skip(g.p.rs); assert.equal(g.r.paused, null);
});
test("kopan şefin yeri 5 dakika saklanır, lobiye dönünce silinmez", () => {
  const { r, p, tick } = setup(), s = r.players.get(p.rs); s.connected = false; s.goneAt = r.now();
  assert.throws(() => r.seat(p.ra, "red", "spy"), /saklanıyor/); assert.equal(r.view(p.ra).players.find(x => x.id === p.rs).hold, 300_000);
  tick(299_000); assert.throws(() => r.seat(p.ra, "red", "spy")); r.hostId = p.bs; r.toLobby(p.bs); assert.equal(r.spy("red").id, p.rs);
  tick(1000); r.seat(p.ra, "red", "spy"); assert.equal(r.spy("red").id, p.ra);
});
test("+N: önceki ipucu gerekir, tahmin hakkına eklenir, ek puan ikisini de ister", () => {
  const g = setup(), t = g.r.turn; g.ink(); assert.equal(g.r.view(g.spy()).owed, null); assert.throws(() => g.r.submit(g.spy(), 2, undefined, 1), /yokken/);
  g.r.submit(g.spy(), 3); g.open(t); g.r.pass(g.agent()); g.give(1); g.open("neutral");
  assert.equal(g.r.turn, t); assert.equal(g.r.view(g.spy()).owed, 2); assert.equal(g.r.view(g.agent()).owed, null);
  g.ink(); for (const bad of [-1, 1.5, "2", 10, null]) assert.throws(() => g.r.submit(g.spy(), 1, undefined, bad)); assert.throws(() => g.r.submit(g.spy(), -1, undefined, 1)); assert.throws(() => g.r.submit(g.spy(), 0, undefined, 1));
  g.r.submit(g.spy(), 1, undefined, 2); assert.equal(g.r.guessesLeft(), 4); assert.equal(g.r.view(g.agent()).clue.plus, 2); g.r.purse[t] = 0;
  g.open(t); assert.equal(g.r.purse[t], 1, "tek başına 1 tamam sayılmaz"); g.open(t); g.open(t); assert.equal(g.r.purse[t], 4); assert.equal(g.r.turn, t); g.open(t); assert.notEqual(g.r.turn, t);
  g.give(1); g.open("neutral"); assert.equal(g.r.view(g.spy()).owed, 0);
});
test("+N süre dolunca da taşınır", () => {
  const g = setup(), t = g.r.turn; g.give(2); g.open("neutral"); g.give(1); g.open("neutral"); assert.equal(g.r.turn, t); g.ink(); g.r.setDraft(g.spy(), 2, 2); g.tick(90_000); g.r.timeout(); assert.deepEqual([g.r.clue.number, g.r.clue.plus], [2, 2]);
});
test("birden çok kart işaretlenir, açılan kartın işareti herkesten kalkar", () => {
  const g = setup(); g.give(3); const a = g.agent(), x = g.r.addPlayer("x").id; g.r.seat(x, g.r.turn, "agent");
  const [c1, c2] = g.r.cards.map((c, i) => [c, i]).filter(([c]) => c.color === g.r.turn).map(([, i]) => i);
  g.r.mark(a, c1); g.r.mark(a, c2); g.r.mark(x, c1); assert.equal(g.r.view(a).marks.length, 3); g.r.mark(a, c2); g.r.mark(a, c2);
  g.r.reveal(x, c1, g.r.clue.id); assert.deepEqual(g.r.view(a).marks.map(m => m.card), [c2]);
});
test("oda sahibi rol verir: lobide şefler yer değiştirir, oyunda kurallar korunur, kopan şef beklenmez", () => {
  const { r, p } = setup(); const x = r.addPlayer("x").id;
  assert.throws(() => r.assign(p.ra, x, "red", "agent"), /oda sahibi/); r.assign(p.rs, x, "red", "agent"); assert.equal(r.players.get(x).team, "red");
  assert.throws(() => r.assign(p.rs, x, "blue", "agent"), /takım/); assert.throws(() => r.assign(p.rs, p.bs, "blue", "agent"), /ajan olamazsın/); assert.throws(() => r.assign(p.rs, x, "red", "spy"), /zaten/);
  const s = r.players.get(p.bs); s.connected = false; s.goneAt = r.now(); assert.throws(() => r.seat(p.ba, "blue", "spy"), /5 dakika/); r.assign(p.rs, p.ba, "blue", "spy"); assert.equal(r.spy("blue").id, p.ba); assert.equal(s.team, null);
  s.connected = true; r.toLobby(p.rs); r.assign(p.rs, x, "red", "spy"); assert.equal(r.spy("red").id, x); assert.equal(r.players.get(p.rs).team, "red"); assert.equal(r.players.get(p.rs).role, "agent");
  r.assign(p.rs, x, "blue", "spy"); assert.equal(r.spy("blue").id, x); assert.equal(r.spy("red").id, p.ba, "iki şef yer değiştirdi"); r.assign(p.rs, x, null); assert.equal(r.players.get(x).team, null);
  assert.throws(() => r.assign(p.rs, "yok", "red", "agent"), /bulunamadı/);
});
test("şefi dondur: 6 puan, 10 saniye çizim ve gönderme yok, süre işler", () => {
  for (const words of [false, true]) {
    const g = words ? wordGame() : setup(), id = g.r.clue.id, o = g.other(), foe = g.r.turn === "red" ? g.p.ba : g.p.ra; if (!words) g.ink(); g.tick(5000); g.r.purse[o] = 5; assert.throws(() => g.r.sabotage(foe, "dondur", id), /puan/); g.r.purse[o] = 6;
    g.r.sabotage(foe, "dondur", id); assert.equal(g.r.purse[o], 0); if (!words) assert.equal(g.ink(), null); assert.throws(() => g.r.submit(g.spy(), 1, "zurna"), /Donduruldun/);
    assert.equal(g.r.view(foe).remaining, 85_000); g.tick(10_000); if (!words) assert.equal(g.ink(), true); g.r.submit(g.spy(), 1, "zurna"); assert.equal(g.r.phase, "guessing");
  }
});
