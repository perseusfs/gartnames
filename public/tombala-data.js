/* Tombala'nın ortak sayıları. Sunucu kuralları, tarayıcı da görünümü buradan okur. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Tom = factory();
})(typeof self !== "undefined" ? self : this, function () {
  /* Kağıtların renk temaları: kağıt numarasına göre sırayla */
  const THEMES = [["Kızıl", "#b5322f", "#f3d9d4", "star"], ["Çam", "#1f6b48", "#d3e6d8", "tree"], ["Gece", "#24538c", "#d5e0ef", "flake"], ["Altın", "#8f650b", "#f3e4bd", "bell"], ["Mürdüm", "#7d2f60", "#eed7e5", "star"],
    ["Buz", "#22748a", "#d2e9ef", "flake"], ["Kestane", "#7a482a", "#ecdccd", "bell"], ["Menekşe", "#5b4596", "#e0daf0", "star"], ["Zeytin", "#5d691c", "#e5e8c8", "tree"], ["Kömür", "#3d4a47", "#dbe0dd", "flake"]]
    .map(([name, main, soft, mark]) => ({ name, main, soft, mark }));
  const COUNT = 100;
  /* 1-100 numaralı sabit kağıtlar: 3 satır, 9 sütun, 15 sayı (satırda 5). Hep aynı çıkar, sunucu ile tarayıcı ayrı ayrı kurar. */
  const CARDS = (() => {
    let a = 20270101; const rnd = n => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
    const mix = l => { for (let i = l.length - 1; i > 0; i--) { const j = rnd(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    const all = [null];
    while (all.length <= COUNT) {
      const size = Array(9).fill(1); let left = 6; while (left) { const c = rnd(9); if (size[c] < 3) { size[c]++; left--; } }
      const card = Array(27).fill(0), load = [0, 0, 0];
      for (const c of mix([0, 1, 2, 3, 4, 5, 6, 7, 8]).sort((x, y) => size[y] - size[x])) { // kalabalık sütun önce, en boş satırlara
        const at = mix([0, 1, 2]).sort((x, y) => load[x] - load[y]).slice(0, size[c]).sort(), from = c ? c * 10 : 1, n = c === 8 ? 11 : c ? 10 : 9, nums = mix(Array.from({ length: n }, (_, i) => from + i)).slice(0, size[c]).sort((x, y) => x - y);
        at.forEach((r, k) => { card[r * 9 + c] = nums[k]; load[r]++; });
      }
      all.push(card);
    }
    return all;
  })();
  return {
    COUNT, CARDS, THEMES, theme: no => THEMES[(no - 1) % THEMES.length],
    ROUNDS: [1, 3, 5],
    PTS: { first: 1, second: 2, full: 5 },
    /* Düellolar: süre (ms), düello başlığı, ne yapılacağı */
    DUELS: {
      refleks: { len: 9000, name: "Refleks", how: "Yeşil yanınca bas. Erken basan yanar." },
      islem: { len: 9000, name: "İşlem", how: "Sonucu ilk bulan alır." },
      say: { len: 10000, name: "Say", how: "Kaç yıldız var?" },
      bul: { len: 10000, name: "Bul", how: "Sayıyı kalabalıkta ilk bulan alır." },
      durdur: { len: 11000, name: "Durdur", how: "Sayaç kararır. Hedefe en yakın basan alır." }
    }
  };
});
