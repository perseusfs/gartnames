/* Sabotaj listesi. Sunucu kuralları, tarayıcı da görünümü buradan okur. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Sabotage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  /* cost puan. endless: aşama bitene kadar sürer. ms: süresi farklıysa. clue: yalnızca bu ipucu türünde.
     ink: yalnızca mürekkep sınırlıyken. pick: atan kişi yer ya da kart seçer. 6 ve üstü "ağır"dır, her zaman açıktır. */
  const kedi = { cost: 1, icon: "cat", name: "Kedi", said: "kediyi saldı" }, kediler = { cost: 4, icon: "paw", name: "Kedi sürüsü", said: "kedi sürüsünü saldı" };
  const dondur = { cost: 6, icon: "snow", name: "Şefi dondur", ms: 20000, said: "şefi dondurdu" }, sure = { cost: 7, icon: "timer", name: "Süreyi sil", ms: 5000, said: "süreyi sildi, son 5 saniye" };
  const harf = { cost: 3, endless: true, icon: "ab", name: "Ters harfler", said: "harfleri ters çevirdi" }, takla = { cost: 3, endless: true, icon: "turn", name: "Ters tahta", said: "tahtayı baş aşağı çevirdi" };
  const sis = { cost: 2, icon: "fog", name: "Sis", said: "tahtaya sis indirdi" }, deprem = { cost: 1, icon: "quake", name: "Deprem", said: "tahtayı salladı" };
  return {
    DURATION: 12000,     // bir efekt kaç ms sürer
    // endless: aşama bitene kadar sürer, aşama başına bir tane; üstüne süreli bir efekt binebilir
    WIPE: 5000,          // "Süreyi sil" sonrası kalan ms
    START: 2,            // oyun başında takım kasası
    CHAOS_START: 4,      // Kaos modunda
    CAP: 8,              // kasa en çok bu kadar tutar
    HAND: 6,             // her ipucunda kişiye çıkan sabotaj
    HEAVY: 6,            // bu puandan pahalılar elden bağımsız, hep açık
    BEHIND: 3,           // tura bu kadar kart geride başlayan +1 alır
    PER_CLUE: 3,         // bir ipucuna takımın atabileceği en çok efekt
    PER_GUESS: 2,        // düşünme aşamasında takımın atabileceği en çok efekt
    SHIELD: { kalkan: { icon: "shield", name: "Kalkan", cost: 2 }, ayna: { icon: "mirror", name: "Ayna", cost: 3 } },
    BOMB: 4, VEST: 8, SWAP: 4, RISK: 2, // Kaos güçleri
    PER_PLAYER: 1,       // bir ipucuna kişi başına efekt
    WARMUP: 5000,        // kelimeli modda şefe tanınan ilk rahat süre
    SOUNDS: 3,           // bir düşünme aşamasında kişi başına ses
    SOUND_GAP: 3000,     // aynı kişinin iki sesi arası
    TEAM_GAP: 1200,      // takımın iki sesi arası
    draw: {
      kedi, kediler, dondur, sure,
      dok:     { cost: 7, ink: true, icon: "spill", name: "Mürekkebi dök", ms: 3000, said: "mürekkebin yarısını döktü" },
      leke:    { cost: 2, pick: "paper", icon: "drop", name: "Mürekkep lekesi", ms: 3000, said: "kâğıda leke attı" },
      don:     { cost: 2, icon: "spin", name: "Dönen kâğıt", said: "kâğıdı döndürüyor" },
      gorme:   { cost: 2, icon: "ghost", name: "Görünmez mürekkep", said: "mürekkebi görünmez yaptı" },
      silgi:   { cost: 2, icon: "eraser", name: "Kalem silgi oldu", said: "kalemle silgiyi değiştirdi" },
      kayan:   { cost: 2, icon: "slide", name: "Kayan kâğıt", said: "kâğıdı kaydırıyor" },
      ters:    { cost: 3, endless: true, icon: "flip", name: "Ters kalem", said: "kalemi ters çevirdi" },
      dev:     { cost: 3, endless: true, icon: "brush", name: "Dev fırça", said: "fırçayı devleştirdi" },
      titrek:  { cost: 3, endless: true, icon: "shake", name: "Titreyen el", said: "eli titretti" },
      kuru:    { cost: 3, endless: true, icon: "dry", name: "Kuruyan kalem", said: "kalemi kuruttu" },
      yarim:   { cost: 3, endless: true, icon: "half", name: "Yarım kâğıt", said: "kâğıdın yarısını kapattı" },
      simetri: { cost: 3, endless: true, icon: "sym", name: "Simetri", said: "her çizgiye bir ayna koydu" },
      tekrenk: { cost: 3, endless: true, icon: "palette", name: "Tek renk", said: "renkleri aldı, tek renk bıraktı" },
      kalem:   { cost: 4, icon: "pen", name: "Rakip kalemi", ms: 5000, said: "kalemi kaptı, kâğıda çiziyor" }
    },
    word: {
      kedi, kediler, dondur, sure, harf, takla, sis, deprem,
      kacan:   { cost: 2, icon: "click", name: "Kaçan düğme", said: "gönder düğmesini kaçırdı" },
      renksiz: { cost: 2, icon: "nocolor", name: "Silinen renkler", said: "kart renklerini sildi" },
      tus:     { cost: 3, endless: true, icon: "keyoff", name: "Bozuk tuş", said: "A ve E tuşunu bozdu" },
      tersyaz: { cost: 3, endless: true, icon: "swap", name: "Ters yazı", said: "yazıyı tersine çevirdi" }
    },
    tell: { // kelimeli Yasak: anlatan şefin kartını bozar
      kedi, kediler, dondur, sure, harf, takla, sis, deprem,
      sesli:    { cost: 3, endless: true, icon: "type", name: "Eksik harfler", said: "sesli harfleri sildi" },
      kor:      { cost: 3, ms: 15000, icon: "eyeoff", name: "Kör yasak", said: "yasak kelimeleri gizledi" },
      paskilit: { cost: 2, endless: true, icon: "lock", name: "Pas kilidi", said: "pası kilitledi" }
    },
    agent: { // düşünen ajanların ekranını bozar
      kedi, kediler, harf, takla, sis, deprem,
      ortu:    { cost: 1, icon: "eyeoff", name: "Örtülen ipucu", said: "ipucunun üstünü örttü" },
      isaret:  { cost: 2, pick: "card", icon: "fake", name: "Sahte işaret", ms: 4000, said: "bir karta sahte işaret koydu" },
      not:     { cost: 2, pick: "cards", icon: "note", name: "Yapışkan not", ms: 20000, said: "üç kartın üstünü kapattı" },
      kacankart: { cost: 2, icon: "steps", name: "Kaçan kart", said: "kartları kaçırıyor" },
      piksel:  { cost: 2, clue: "draw", icon: "grid", name: "Pikselli ipucu", ms: 20000, said: "ipucunu piksellere böldü" },
      karisik: { cost: 3, endless: true, icon: "shuffle", name: "Karışan kartlar", said: "kartların yerini karıştırdı" },
      fener:   { cost: 3, endless: true, icon: "torch", name: "Fener", said: "ışıkları söndürdü" },
      sesli:   { cost: 3, endless: true, icon: "type", name: "Eksik harfler", said: "sesli harfleri sildi" }
    },
    sound: {
      siren:   { icon: "siren", name: "Siren" },
      kopek:   { icon: "dog", name: "Köpek" },
      bebek:   { icon: "baby", name: "Ağlayan bebek" },
      patlama: { icon: "bang", name: "Patlama" },
      korna:   { icon: "horn", name: "Korna" },
      horoz:   { icon: "bird", name: "Horoz" },
      gaz:     { icon: "wind", name: "Gaz" },
      kahkaha: { icon: "laugh", name: "Kahkaha" }
    }
  };
});
