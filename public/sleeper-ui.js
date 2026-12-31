/* Uyuyan koltuğu: lobide yatak ve üzerine atılan notlar, oyun sonunda bir satır. Ayarı: uyuyan.txt */
const NAP = { seen: null, room: null, open: false, line: 0 };
/* Notun yorgandaki yeri numarasından çıkar, herkeste aynı yere düşer */
const napSpot = id => ({ left: 27 + (id * 13) % 32, top: 20 + (id * 23) % 34, turn: (id * 29) % 25 - 12 });
function renderSleeper() {
  const z = S.sleeper, box = $("sleeper"); box.hidden = !z; if (!z) { NAP.seen = null; NAP.open = false; return; }
  const fresh = NAP.room === S.code && NAP.seen !== null ? NAP.seen : z.n; NAP.room = S.code; NAP.seen = z.n;
  $("napName").textContent = `${z.name} uyuyor`; napLine();
  $("napCount").textContent = z.n ? `Üzerinde ${z.n} not var` : "Üzerinde not yok";
  $("napOpen").setAttribute("aria-expanded", NAP.open); $("napPick").hidden = !NAP.open;
  const sig = z.notes.join("|");
  if ($("napPick").dataset.sig !== sig) {
    $("napPick").dataset.sig = sig;
    $("napPick").replaceChildren(...z.notes.map((t, i) => { const b = el("button", "slip", t); b.type = "button"; b.onclick = () => ask("toss", { i }); return b; }));
  }
  const pile = $("napPile"), have = new Map([...pile.children].map(x => [+x.dataset.id, x]));
  if (fresh === z.n && !have.size) pile.replaceChildren();
  for (const [id, x] of have) if (!z.last.some(l => l.id === id)) x.remove();
  for (const l of z.last) {
    if (have.has(l.id) && have.get(l.id).dataset.text === l.text) continue;
    have.get(l.id)?.remove();
    const s = napSpot(l.id), n = el("div", "slip stuck"); n.dataset.id = l.id; n.dataset.text = l.text; n.append(el("b", "", l.text), el("small", "", l.by));
    n.style.cssText = `left:${s.left}%;top:${s.top}%;rotate:${s.turn}deg`; pile.append(n);
    if (l.id > fresh) {
      Fx.play("flip");
      if (!matchMedia("(prefers-reduced-motion:reduce)").matches) {
        const a = $("napOpen").getBoundingClientRect(), b = n.getBoundingClientRect(), x = a.left + a.width / 2 - b.left - b.width / 2, y = a.top - b.top;
        n.animate([{ transform: `translate(${x}px,${y}px) rotate(-200deg) scale(.4)` }, { transform: `translate(${x / 2}px,${y / 2 - 50}px) rotate(-70deg) scale(1.15)`, offset: .55 }, { transform: "none" }], { duration: 520, easing: "ease-out" });
        $("napBed").animate([{ transform: "none" }, { transform: "translateY(3px)" }, { transform: "none" }], { duration: 180, delay: 480 });
      }
    }
  }
}
function napLine() { const z = S?.sleeper; if (z) $("napLine").textContent = z.lines.length ? z.lines[NAP.line % z.lines.length] : ""; }
setInterval(() => { NAP.line++; napLine(); }, 5000);
$("napOpen").onclick = () => { NAP.open = !NAP.open; renderSleeper(); };

/* Oyun sonu: hangi mod olursa olsun sonuç kutusunun altına bir satır */
function sleepStat() {
  document.querySelectorAll(".sleep-stat").forEach(x => x.remove());
  const z = S?.sleeper, box = S?.tombala ? $("tmResult") : S?.letters ? $("ltResult") : $("results"); if (!z || S.phase !== "over" || S.held || !box || box.hidden) return;
  const p = el("div", "sleep-stat"), t = el("div"), end = z.lines[(S.nap || 0) % (z.lines.length || 1)];
  t.append(el("b", "", `${z.name} uyuyordu`), el("small", "", `0 doğru, 0 yanlış${z.n ? `, üzerine ${z.n} not atıldı` : ""}.${end ? ` ${end}.` : ""}`));
  p.append(icon("moon", 26), t); box.append(p);
}
