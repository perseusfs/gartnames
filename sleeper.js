/* Lobide uyuyan kişi: adı ve sözleri uyuyan.txt dosyasından gelir. Dosya yoksa ya da ad boşsa kapalıdır. */
const fs = require("fs"), path = require("path");
const KEEP = 7;          // yatağın üstünde görünen son notlar
const GAP = 500;         // bir kişi en sık bu arayla atar
const plain = s => String(s || "").trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");

function parse(text) {
  const out = { name: "", lines: [], notes: [] }; let into = null;
  for (const raw of String(text).replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const l = raw.trim(); if (!l || l[0] === "#") continue;
    const ad = l.match(/^ad\s*[:=](.*)$/i), head = plain(l);
    if (ad) out.name = ad[1].trim().slice(0, 18);
    else if (head === "[sözler]") into = out.lines;
    else if (head === "[notlar]") into = out.notes;
    else if (into && into.length < 12) into.push(l.slice(0, 40));
  }
  return out;
}
let info = null;
try { info = parse(fs.readFileSync(path.join(__dirname, "uyuyan.txt"), "utf8")); } catch { /* dosya yok: kapalı */ }

const on = (room, who = info) => !!who?.name && ![...room.players.values()].some(p => plain(p.name) === plain(who.name));
function view(room, who = info) {
  return on(room, who) ? { name: who.name, lines: who.lines, notes: who.notes, n: room.sleep.n, last: room.sleep.last } : null;
}
function toss(room, id, i, need, who = info) {
  const p = room.players.get(id);
  need(on(room, who), "Uyuyan kimse yok."); need(room.phase === "lobby", "Not yalnızca lobide atılır.");
  need(p && Number.isInteger(i) && who.notes[i], "Böyle bir not yok.");
  const t = room.now(); if (t - (p.tossedAt ?? -Infinity) < GAP) return false;
  p.tossedAt = t;
  room.sleep.last = [...room.sleep.last, { id: ++room.sleep.n, text: who.notes[i], by: p.name }].slice(-KEEP);
  return true;
}
module.exports = { parse, view, toss };
