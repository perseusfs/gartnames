/* Oyun sonu: istatistikler, seri ve kupa */
const teamSay = { red: "kırmızı", blue: "mavi" };
/* Ölçülebilir unvanlar: [başlık, değer, gösterim, en az]. Eşitlikte herkes yazılır. */
const LEADERS = [
  ["En çok doğru kart", s => s.good, v => v, 1],
  ["En uzun hatasız seri", s => s.best, v => `${v} kart`, 2],
  ["En yüksek isabet", s => (s.good + s.wrong >= 3 ? Math.round(100 * s.good / (s.good + s.wrong)) : 0), v => `%${v}`, 1],
  ["En çok yanlış kart", s => s.wrong, v => v, 1],
  ["Suikastçıyı açan", s => s.killer, v => (v > 1 ? `${v} kez` : ""), 1],
  ["En başarılı şef", s => (s.asked ? Math.round(100 * s.found / s.asked) : 0), v => `%${v} bulundu`, 1],
  ["En hızlı karar", s => (s.good + s.wrong >= 2 ? -s.ms / (s.good + s.wrong) / 1000 : null), v => `${Math.max(1, Math.round(-v))} sn`, -Infinity],
  ["En çok sabotaj atan", s => s.sab, v => v, 1],
  ["En çok sabote edilen şef", s => s.hit, v => `${v} kez`, 1],
  ["En çok ses atan", s => s.sound, v => v, 1]
];
let statScope = "stats";
function renderResults() {
  const box = $("results"), over = S.phase === "over" && !S.held; box.hidden = !over;
  if (!over) { statScope = "stats"; return; }
  if (!S.total) statScope = "stats";
  const list = S[statScope] || [], head = el("div", "res-head"); box.replaceChildren(head);
  head.append(el("h2", "", statScope === "total" ? "Seri istatistikleri" : "Oyun istatistikleri"));
  if (S.total) { const b = el("button", "link", statScope === "total" ? "Bu oyunu göster" : "Tüm seriyi göster"); b.type = "button"; b.onclick = () => { statScope = statScope === "total" ? "stats" : "total"; renderResults(); }; head.append(b); }
  const lead = el("ul", "leaders");
  for (const [title, val, fmt, min] of LEADERS) {
    const vals = list.map(s => [s, val(s)]).filter(([, v]) => v !== null && v >= min);
    if (!vals.length) continue;
    const top = Math.max(...vals.map(([, v]) => v)), who = vals.filter(([, v]) => v === top).map(([s]) => s);
    const li = el("li"); li.append(el("small", "", title));
    const names = el("b"); who.forEach((s, i) => { if (i) names.append(", "); names.append(el("span", s.team, s.name)); });
    li.append(names, el("em", "", fmt(top))); lead.append(li);
  }
  if (!lead.children.length) lead.append(el("li", "", "Bu oyunda hiç kart açılmadı."));
  const wrap = el("div", "table-wrap"), t = el("table"), tr = el("tr"); wrap.append(t);
  for (const h of ["Oyuncu", "Doğru", "Yanlış", "Hatasız seri", "İpucu isabeti", "Sabotaj"]) { const th = el("th", "", h); th.scope = "col"; tr.append(th); }
  t.append(tr);
  for (const s of [...list].sort((a, b) => b.good - a.good || a.wrong - b.wrong)) {
    const r = el("tr"), n = el("td"); n.append(el("span", s.team, s.name)); r.append(n);
    for (const v of [s.good, s.wrong, s.best, s.asked ? `${s.found}/${s.asked}` : "–", s.sab]) r.append(el("td", "", v));
    t.append(r);
  }
  box.append(lead); if (list.length) box.append(wrap);
}
const seriesNeed = () => Math.floor(S.settings.series / 2) + 1;
/* Takım başlığında seri noktaları */
function pips(t) {
  if (S.settings.series < 2) return null;
  const p = el("span", "pips"); p.setAttribute("aria-label", `Seride ${S.score[t]} galibiyet, ${seriesNeed()} gerekiyor`);
  for (let i = 0; i < seriesNeed(); i++) p.append(el("i", i < S.score[t] ? "won" : ""));
  return p;
}
function scoreText() {
  const n = S.settings.series, s = `Kırmızı ${S.score.red}, Mavi ${S.score.blue}`;
  return n > 1 ? `Seri: ${s}. ${seriesNeed()} alan kazanır` : `Skor: ${s}`;
}
let cupFor = null;
function maybeCup() {
  const id = S.champion && S.phase === "over" && !S.held ? `${S.code}:${S.games}:${S.champion}:${S.clues.at(-1)?.id}` : null;
  if (!id) { if ($("cup").open) $("cup").close(); cupFor = null; return; }
  if (cupFor === id) return;
  cupFor = id;
  const t = S.champion, names = S.players.filter(p => p.team === t).map(p => p.name).join(", ");
  $("cup").className = "cup " + t;
  $("cupTitle").textContent = `Kupa ${teamSay[t]} takımın`;
  $("cupText").textContent = `${S.settings.series} oyunluk seriyi ${S.score[t]}-${S.score[other(t)]} aldılar.`; $("cupNames").textContent = names;
  setTimeout(() => { if (cupFor === id && S && !$("cup").open) { $("cup").showModal(); Fx.play("cup"); } }, 1500);
}
$("cup").onclick = e => { if (e.target === $("cup")) $("cup").close(); };
