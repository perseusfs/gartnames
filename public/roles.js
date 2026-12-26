/* Kaos modundaki roller. Sunucu ve tarayıcı aynı listeyi kullanır.
   who: "any" herkes, "spy" yalnızca şef, "agent" yalnızca ajan. clue: yalnızca bu ipucu türünde çıkar.
   kind: use hemen çalışır, arm kurulur ve sırası gelince çalışır, card bir kart seçtirir, auto kendiliğinden çalışır. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Roles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return {
    hirsiz:     { name: "Hırsız", icon: "mask", who: "any", kind: "use", text: "Rakip kasadan 1 puan çal", sen: "Sen Hırsız'sın" },
    saatci:     { name: "Saatçi", icon: "hourglass", who: "any", kind: "use", text: "Takımına 20 saniye ekle", sen: "Sen Saatçi'sin" },
    temizlikci: { name: "Temizlikçi", icon: "broom", who: "any", kind: "use", text: "Süren bir sabotajı sil", sen: "Sen Temizlikçi'sin" },
    korsan:     { name: "Korsan", icon: "skull", who: "any", kind: "arm", text: "Bir sabotajı bedava at", sen: "Sen Korsan'sın" },
    muhafiz:    { name: "Muhafız", icon: "guard", who: "any", kind: "use", text: "Takımına bedava kalkan kur", sen: "Sen Muhafız'sın" },
    casus:      { name: "Casus", icon: "spy", who: "agent", kind: "card", text: "Bir kartın rengine gizlice bak", sen: "Sen Casus'sun" },
    bombaci:    { name: "Bombacı", icon: "scissors", who: "agent", kind: "card", text: "Bir kartı yokla, bomba varsa sök", sen: "Sen Bombacı'sın" },
    avukat:     { name: "Avukat", icon: "scale", who: "agent", kind: "auto", text: "Tarafsız kart açılınca sıranız gitmez", sen: "Sen Avukat'sın" },
    kumarbaz:   { name: "Kumarbaz", icon: "club", who: "agent", kind: "arm", text: "Sıradaki riskli tahmini 4 puana çıkar", sen: "Sen Kumarbaz'sın" },
    ressam:     { name: "Ressam", icon: "palette", who: "spy", clue: "draw", kind: "use", text: "Mürekkebini yeniden doldur", sen: "Sen Ressam'sın" },
    sair:       { name: "Şair", icon: "feather", who: "spy", clue: "word", kind: "auto", text: "Bir kez iki kelimelik ipucu ver", sen: "Sen Şair'sin" }
  };
});
