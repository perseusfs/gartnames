/* Sabotaj listesi. Sunucu kuralları, tarayıcı da görünümü buradan okur. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Sabotage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
    DURATION: 12000,     // bir efekt kaç ms sürer
    // endless: aşama bitene kadar sürer, aşama başına bir tane; üstüne süreli bir efekt binebilir
    FREEZE: 10000,       // "Şefi dondur" kaç ms sürer
    WIPE: 5000,          // "Süreyi sil" sonrası kalan ms
    START: 2,            // oyun başında takım kasası
    CAP: 6,              // kasa en çok bu kadar tutar
    BEHIND: 3,           // tura bu kadar kart geride başlayan +1 alır
    PER_CLUE: 3,         // bir ipucuna takımın atabileceği en çok efekt
    PER_GUESS: 2,        // düşünme aşamasında takımın atabileceği en çok efekt
    SHIELD: { kalkan: { icon: "🛡️", name: "Kalkan", cost: 2 }, ayna: { icon: "🪞", name: "Ayna", cost: 3 } },
    PER_PLAYER: 1,       // bir ipucuna kişi başına efekt
    WARMUP: 5000,        // kelimeli modda şefe tanınan ilk rahat süre
    SOUNDS: 3,           // bir düşünme aşamasında kişi başına ses
    SOUND_GAP: 3000,     // aynı kişinin iki sesi arası
    TEAM_GAP: 1200,      // takımın iki sesi arası
    draw: {
      dondur:  { cost: 6, icon: "🧊", name: "Şefi dondur", said: "şefi dondurdu" },
      sure:    { cost: 5, icon: "⏱️", name: "Süreyi sil", said: "süreyi sildi, son 5 saniye" },
      ters:   { cost: 3, endless: true, icon: "🙃", name: "Ters kalem", said: "kalemi ters çevirdi" },
      dev:    { cost: 3, endless: true, icon: "🖌️", name: "Dev fırça", said: "fırçayı devleştirdi" },
      titrek: { cost: 3, endless: true, icon: "🥶", name: "Titreyen el", said: "eli titretti" },
      don:    { cost: 2, icon: "🌀", name: "Dönen kâğıt", said: "kâğıdı döndürüyor" },
      gorme:  { cost: 2, icon: "👻", name: "Görünmez mürekkep", said: "mürekkebi görünmez yaptı" },
      renk:   { cost: 3, endless: true, icon: "🌈", name: "Çılgın renk", said: "renkleri karıştırdı" },
      kuru:   { cost: 3, endless: true, icon: "🏜️", name: "Kuruyan kalem", said: "kalemi kuruttu" },
      kedi:   { cost: 1, icon: "🐈‍⬛", name: "Kedi", said: "kediyi kâğıda saldı" }
    },
    word: {
      dondur:  { cost: 6, icon: "🧊", name: "Şefi dondur", said: "şefi dondurdu" },
      harf:    { cost: 3, endless: true, icon: "🔡", name: "Ters harfler", said: "harfleri ters çevirdi" },
      sure:    { cost: 5, icon: "⏱️", name: "Süreyi sil", said: "süreyi sildi, son 5 saniye" },
      tus:     { cost: 3, endless: true, icon: "⌨️", name: "Bozuk tuş", said: "A ve E tuşunu bozdu" },
      tersyaz: { cost: 3, endless: true, icon: "🙃", name: "Ters yazı", said: "yazıyı tersine çevirdi" },
      kacan:   { cost: 2, icon: "🏃", name: "Kaçan düğme", said: "gönder düğmesini kaçırdı" },
      sis:     { cost: 2, icon: "🌫️", name: "Sis", said: "tahtaya sis indirdi" },
      renksiz: { cost: 2, icon: "🫥", name: "Silinen renkler", said: "kart renklerini sildi" },
      takla:   { cost: 3, endless: true, icon: "🌀", name: "Ters tahta", said: "tahtayı baş aşağı çevirdi" },
      deprem:  { cost: 1, icon: "🫨", name: "Deprem", said: "tahtayı salladı" },
      kedi:    { cost: 1, icon: "🐈‍⬛", name: "Kedi", said: "kediyi tahtaya saldı" }
    },
    agent: { // düşünen ajanların ekranını bozar
      harf:    { cost: 3, endless: true, icon: "🔡", name: "Ters harfler", said: "harfleri ters çevirdi" },
      karisik: { cost: 3, endless: true, icon: "🔀", name: "Karışan kartlar", said: "kartların yerini karıştırdı" },
      fener:   { cost: 3, endless: true, icon: "🔦", name: "Fener", said: "ışıkları söndürdü" },
      sis:     { cost: 2, icon: "🌫️", name: "Sis", said: "tahtaya sis indirdi" },
      sesli:   { cost: 3, endless: true, icon: "🔤", name: "Eksik harfler", said: "sesli harfleri sildi" },
      ortu:    { cost: 1, icon: "🙈", name: "Örtülen ipucu", said: "ipucunun üstünü örttü" },
      takla:   { cost: 3, endless: true, icon: "🌀", name: "Ters tahta", said: "tahtayı baş aşağı çevirdi" },
      deprem:  { cost: 1, icon: "🫨", name: "Deprem", said: "tahtayı salladı" },
      kedi:    { cost: 1, icon: "🐈‍⬛", name: "Kedi", said: "kediyi tahtaya saldı" }
    },
    sound: {
      siren:   { icon: "🚨", name: "Siren" },
      kopek:   { icon: "🐕", name: "Köpek" },
      ordek:   { icon: "🦆", name: "Ördek" },
      bebek:   { icon: "👶", name: "Ağlayan bebek" },
      patlama: { icon: "💥", name: "Patlama" },
      alkis:   { icon: "👏", name: "Alkış" },
      trombon: { icon: "🎺", name: "Üzgün trombon" },
      yay:     { icon: "🪀", name: "Boing" },
      korna:   { icon: "📯", name: "Korna" },
      sinek:   { icon: "🪰", name: "Sinek" },
      horoz:   { icon: "🐓", name: "Horoz" },
      telefon: { icon: "☎️", name: "Telefon" },
      kapi:    { icon: "🚪", name: "Kapı" },
      gaz:     { icon: "💨", name: "Gaz" },
      kalp:    { icon: "💓", name: "Kalp atışı" },
      kahkaha: { icon: "🤣", name: "Kahkaha" }
    }
  };
});
