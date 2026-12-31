/* Tombala'nın ortak sayıları. Sunucu kuralları, tarayıcı da görünümü buradan okur. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Tom = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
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
