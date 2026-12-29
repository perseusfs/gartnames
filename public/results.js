/* Oyun sonu: istatistikler, seri ve kupa */
const teamSay = { red: "kırmızı", blue: "mavi" };
/* [başlık, değer, en az]. Eşitlikte herkes yazılır. */
const LEADERS = [
  ["En çok doğru kart", s => s.good, 1],
  ["En çok yanlış kart", s => s.wrong, 1],
  ["En uzun hatasız seri", s => s.best, 2],
  ["En çok sabotaj", s => s.sab, 1]
];
let statScope = "stats";
function renderResults() {
  const box = $("results"), over = S.phase === "over" && !S.held; box.hidden = !over;
  if (!over) { statScope = "stats"; return; }
  if (S.race) return raceResults(box);
  if (!S.total) statScope = "stats";
  const list = S[statScope] || [], head = el("div", "res-head"); box.replaceChildren(head);
  head.append(el("h2", "", statScope === "total" ? "Seri istatistikleri" : "Oyun istatistikleri"));
  if (S.total) { const b = el("button", "link", statScope === "total" ? "Bu oyunu göster" : "Tüm seriyi göster"); b.type = "button"; b.onclick = () => { statScope = statScope === "total" ? "stats" : "total"; renderResults(); sleepStat(); }; head.append(b); }
  const lead = el("ul", "leaders");
  for (const [title, val, min] of S.tabu ? tabuLeaders() : LEADERS) {
    const vals = list.map(s => [s, val(s)]).filter(([, v]) => v >= min);
    if (!vals.length) continue;
    const top = Math.max(...vals.map(([, v]) => v)), who = vals.filter(([, v]) => v === top).map(([s]) => s);
    const li = el("li"); li.append(el("small", "", title));
    const names = el("b"); who.forEach((s, i) => { if (i) names.append(", "); names.append(el("span", s.team, s.name)); });
    li.append(names, el("em", "", top)); lead.append(li);
  }
  if (!lead.children.length) lead.append(el("li", "", S.tabu ? "Bu oyunda hiç kelime bilinmedi." : "Bu oyunda hiç kart açılmadı."));
  box.append(lead);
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
  if (alone()) return S.wins?.length ? (S.settings.race ? "Kazanılan yarışlar: " : "Kazanılan oyunlar: ") + S.wins.map(w => `${w.name} ${w.n}`).join(", ") : S.settings.race ? "Henüz yarış bitmedi" : "Henüz oyun bitmedi";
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
