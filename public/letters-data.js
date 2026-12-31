/* Harf modunun ortak sayıları. Sunucu kuralları, tarayıcı da görünümü buradan okur. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Harf = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
    KINDS: { karisik: "Karışık", bomba: "Bomba", ayni: "Aynı Harfler", tombala: "Tombala" },
    /* Bomba modunun oyunları */
    BOMBS: { iki: "İki Harf", zincir: "Zincir", yasak: "Yasak Harf", kategori: "Kategori" },
    /* 1 puanlık sabotaj Bomba'da soruyu değiştirir */
    TWIST: { iki: "Harfi değiştir", zincir: "Harfi değiştir", yasak: "Harf yasakla", kategori: "Konuyu değiştir" },
    GOALS: [10, 20, 30, 40], LIVES: [2, 3, 5], ROUNDS: [3, 5, 7],
    /* Aynı Harfler: uzun kelime daha çok puan */
    points: n => (n < 3 ? 0 : n >= 7 ? 8 : [1, 2, 3, 5][n - 3]),
    CAP: 6, START: 2,
    /* cost puan, ms süre. Karıştır, Bomba'da harfleri bir kez değiştirir. */
    SAB: {
      karistir: { cost: 1, ms: 8000, icon: "shuffle", name: "Karıştır", said: "harfleri karıştırdı" },
      sis: { cost: 2, ms: 6000, icon: "fog", name: "Sis", said: "sis indirdi" },
      ters: { cost: 2, ms: 8000, icon: "ab", name: "Ters harfler", said: "harfleri ters çevirdi" },
      dondur: { cost: 3, ms: 3000, icon: "snow", name: "Dondur", said: "dondurdu" }
    }
  };
});
