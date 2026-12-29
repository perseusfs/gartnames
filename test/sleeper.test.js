const test = require("node:test");
const assert = require("node:assert/strict");
const { Room } = require("../game.js");
const { loadCategories } = require("../words.js");
const Sleeper = require("../sleeper.js");
const need = (ok, m) => { if (!ok) throw new Error(m); };

test("uyuyan.txt okunur: ad, sözler, notlar, yorum ve BOM", () => {
  assert.deepEqual(Sleeper.parse("\uFEFF# x\r\nad: utk\r\n[sözler]\r\nA\r\n[notlar]\r\nB\r\nC\r\n"), { name: "utk", lines: ["A"], notes: ["B", "C"] });
  assert.equal(Sleeper.parse("ad:\n[notlar]\nB").name, "");
});
test("uyuyan: odada yokken görünür, aynı adla girince kaybolur, not sınırı ve kayıt", () => {
  let t = 1000; const r = new Room("T", loadCategories(), () => t), a = r.addPlayer("Cem").id, who = { name: "utk", lines: ["A"], notes: ["B", "C"] };
  const toss = (i, id = a) => Sleeper.toss(r, id, i, need, who);
  assert.equal(toss(0), true); assert.equal(toss(1), false, "çok sık"); t += 600; assert.equal(toss(1), true);
  for (const bad of [2, -1, "0", null, "__proto__"]) assert.throws(() => toss(bad), /not yok/);
  assert.deepEqual(Sleeper.view(r, who).last, [{ id: 1, text: "B", by: "Cem" }, { id: 2, text: "C", by: "Cem" }]);
  for (let i = 0; i < 20; i++) { t += 600; toss(0); } assert.equal(Sleeper.view(r, who).last.length, 7); assert.equal(Sleeper.view(r, who).n, 22);
  const q = new Room("T", loadCategories()); q.load(JSON.parse(JSON.stringify(r.save()))); assert.equal(q.sleep.n, 22);
  assert.equal(Sleeper.view(r, { ...who, name: "" }), null);
  const u = r.addPlayer(" UTK ").id; assert.equal(Sleeper.view(r, who), null); assert.throws(() => toss(0), /Uyuyan/);
  r.removePlayer(u); assert.ok(Sleeper.view(r, who));
  r.phase = "drawing"; assert.throws(() => toss(0), /lobide/);
});
