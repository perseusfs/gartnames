const test = require("node:test");
const assert = require("node:assert/strict");
const { loadCategories, loadHard, norm } = require("../words.js");
const { Room } = require("../game.js");

test("kelime havuzu: en az 5000 farklı kelime, tekrarsız, karta sığacak boyda", () => {
  const all = loadCategories().flatMap(c => c.words), keys = new Set(all.map(norm));
  assert.ok(keys.size >= 5000, String(keys.size)); assert.equal(keys.size, all.length);
  for (const w of all) { assert.ok(w.length <= 20, w); assert.ok(!/[,:;\s]{2}|^\s|\s$/.test(w), w); }
  assert.ok(loadCategories().every(c => c.words.length >= 100 && !c.label.includes("_")));
});
test("kolay ve zor deste de geniş; zor listesindeki her kelime havuzda var", () => {
  const keys = new Set(loadCategories().flatMap(c => c.words).map(norm)), hard = loadHard();
  const lost = [...hard].filter(w => !keys.has(w)); assert.deepEqual(lost, []);
  assert.ok(hard.size > 1000 && keys.size - hard.size > 3500);
});
test("kayıt, çok oynanınca da küçük kalır", () => {
  const r = new Room("T", loadCategories()); for (const c of r.categories) c.words.forEach(w => r.used.add(norm(w)));
  assert.ok(JSON.stringify(r.save()).length < 25_000);
});
