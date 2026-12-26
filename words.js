const fs = require("fs");
const path = require("path");

const LABELS = {
  insanlar_meslekler: "Meslekler", hayvanlar: "Hayvanlar", bitkiler_mantarlar: "Bitkiler", yiyecekler: "Yiyecekler",
  icecekler: "İçecekler", ev_esyalari: "Ev eşyaları", giyim_aksesuar: "Giyim", arac_gerec: "Araç gereç",
  teknoloji: "Teknoloji", ulasim: "Ulaşım", yerler_yapilar: "Yerler ve yapılar", cografya: "Coğrafya ve doğa",
  spor_oyun: "Spor ve oyun", bilim: "Bilim", tarih_mitoloji: "Tarih ve mitoloji", sanat_muzik: "Sanat ve müzik",
  medya_eglence: "Medya ve eğlence", duygular_karakter: "Duygular", soyut_kavramlar: "Soyut kavramlar",
  eylemler_durumlar: "Eylemler", dil_semboller: "Dil ve semboller", inanc_gelenek: "Gelenek ve inanç",
  ozel_adlar: "Özel adlar", diger: "Diğer eşyalar",
  saglik_vucut: "Sağlık ve vücut", okul_is: "Okul ve iş", para_alisveris: "Para ve alışveriş", hukuk_suc: "Hukuk ve suç"
};
const norm = w => w.toLocaleLowerCase("tr");

/* data/ içindeki her .txt bir kategoridir: satır başına bir kelime. */
function loadCategories(dir = path.join(__dirname, "data")) {
  return fs.readdirSync(dir).filter(f => f.endsWith(".txt")).sort().map(file => {
    const id = file.replace(/\.txt$/, "").replace(/^\d+_/, "");
    const words = fs.readFileSync(path.join(dir, file), "utf8").replace(/^\uFEFF/, "")
      .split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    return { id, label: LABELS[id] || id.replace(/_/g, " "), words };
  });
}
/* Çizmesi zor kelimeler: data/zorluk/zor.txt */
function loadHard(file = path.join(__dirname, "data", "zorluk", "zor.txt")) {
  if (!fs.existsSync(file)) return new Set();
  return new Set(fs.readFileSync(file, "utf8").split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith("#")).map(norm));
}
function parseCustom(text) {
  const seen = new Map();
  for (const raw of String(text || "").slice(0, 12000).split(/[\n,;]+/)) {
    const w = raw.trim().replace(/\s+/g, " ");
    if (w && w.length <= 24 && !seen.has(norm(w))) seen.set(norm(w), w);
  }
  return [...seen.values()].slice(0, 500);
}
module.exports = { loadCategories, loadHard, parseCustom, norm };
