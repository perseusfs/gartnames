# Gartnames

İki takım, 25 kelime, çizilerek verilen ipuçları. Node.js, Express ve Socket.IO ile çalışır; veritabanı gerekmez.

## Bilgisayarında çalıştır

Node.js 20 veya üzeri gerekir.

```bash
npm install
npm start      # http://localhost:3000
npm test       # kural testleri
```

Tek başına denemek için dört sekme aç: her sekme ayrı bir oyuncudur.

## Render'a yükle

1. Bu klasörün içeriğini bir GitHub reposuna yükle (`node_modules` hariç).
2. Render'da **New > Blueprint** seç, repoyu bağla ve onayla. Ayarlar `render.yaml` dosyasından okunur.
3. Verilen `https://....onrender.com` adresini aç.

`render.yaml` içindeki servis adı `gartnames`; adres genellikle `gartnames.onrender.com` olur, ad alınmışsa Render sonuna ek koyar.

Static Site olarak yükleme; oyun sunucu ister.

- Ücretsiz planda servis bir süre kullanılmayınca uyur, ilk açılış yaklaşık bir dakika sürebilir.
- Servis yeniden başlarsa ya da yeni sürüm yüklersen süren oyunlar kaldığı yerden devam eder: odanın şifreli kaydı oyuncuların açık sekmelerinde durur, sunucu geri gelince oradan kurulur. Bunun için en az bir oyuncunun sekmesi açık kalmalı. Kayıtlar 6 saat geçerlidir.
- Yeni sürüm yüklediğinde açık sekmeler kendini yeniler, süren oyun ve çizimler korunur.
- Kaydın şifresi `ROOM_SECRET` ortam değişkenidir. Blueprint ile kurarsan Render kendisi üretir. Servisi elle kurduysan **Environment** sayfasından uzun, rastgele bir değerle ekle; yoksa yeniden başlatma sonrası odalar açılamaz.
- Tek sunucu örneğiyle çalıştır. Birden çok örnek odaları birbirinden göremez.

## Kurallar

- En az 4 kişi: her takımda bir şef ve en az bir ajan. Fazlası ajan ya da izleyici olur.
- Başlayan takımın 9, diğerinin 8 kartı var. 7 kart tarafsız, 1 kart suikastçı.
- Dört mod var: **Çizim**, **Sabotajlı çizim**, **Klasik** (şef tek kelime yazar) ve **Sabotajlı klasik**. Oda sahibi lobide seçer.
- Klasikte tahtada kapalı duran kelimeler ve ekli halleri ipucu olamaz; sunucu reddeder. Gözden kaçan olursa rakip şef itiraz eder.
- Çizim modunda şef çizer (herkes canlı izler), kaç kart olduğunu seçer ve gönderir. Harf ve rakam çizmek yasaktır; bunu program değil rakip şef denetler.
- Ajanlar en fazla sayı + 1 kart açar. 0 ve ∞ sınırsız tahmin verir. En az bir kart açmadan tur bitirilemez.
- Tarafsız ya da rakip kart turu bitirir. Suikastçı oyunu kaybettirir. Bütün kartları ilk açılan takım kazanır.
- Doğru açılan her kart tahmin süresine 15 saniye ekler (lobiden değişir ya da kapanır).
- Rakip şef çizimde harf ya da rakam görürse ipucu başına bir kez itiraz eder. Süre durur. Çizen şef kabul ederse ya da 20 saniye yanıt vermezse sıra geçer; reddederse oyun sürer.
- Sabotajlı modlar: sırası olmayan takım, rakip şef ipucunu hazırlarken kalemini ya da tahtasını bozar. Her efekt 12 saniye sürer, ipucu başına kişi başı 1, takıma en çok 3 ve aynı efekt bir kez. Rakip ajanlar düşünürken ses atmak bedavadır, kişi başına 3 hak.
- Rakip ajanlar düşünürken ekranları da bozulur (takıma en çok 2 efekt). Sırası olan takım kalkan (2 puan, ilk sabotajı yok eder) ya da ayna (3 puan, rakibin sıradaki turuna yollar) kurabilir.
- ∞ işaretli efektler (3 puan) o aşama bitene kadar sürer; aşama başına bir tane atılır, üstüne süreli bir efekt binebilir. Hangileri olduğu `public/sabotage.js` içinde `endless: true` ile işaretli.
- **+N:** şef, önceki ipuçlarından bilinemeyen kartları ekler ("hayvan 3 +2"). Tahmin hakkı 3 + 2 + 1 olur.
- Oda sahibi oyunu durdurup sürdürebilir. Bağlantısı kopan şefin yeri 5 dakika saklanır; oda sahibi beklemeden başkasını şef yapabilir. Oda sahibi lobide ve menüde herkese rol verebilir.
- Sabotaj kasası: takım 2 puanla başlar, en çok 6 biriktirir. Kendi kartını açmak +1, ipucundaki sayının tamamını bilmek +1 ek, rakibin yanlış kart açması +1, tura en az 3 kart geride başlamak +1. Süreli efektler 1 ya da 2 puan. "Süreyi sil" 5 puandır, rakip şefin kalan süresini 5 saniyeye indirir. "Şefi dondur" 6 puandır, şef 10 saniye çizemez, yazamaz, gönderemez; süre işler. Bütün sayılar `public/sabotage.js` dosyasında.
- Seri 1, 3, 5 ya da 7 oyunluktur; yarıdan fazlasını alan kupayı kazanır. Seride başlayan takım her oyunda değişir. Tek oyunda skor oda boyunca birikir.
- Şef isteğe göre her oyunda değişir: takımda en az şeflik yapan sıradaki şeftir. "Takımları karıştır" da aynı kurala uyar ve seriyi sıfırlar.
- Oyun sonunda dört istatistik çıkar: en çok doğru, en çok yanlış, en uzun hatasız seri, en çok sabotaj.
- Çizim süresi dolarsa çizim olduğu gibi gönderilir (sayı seçilmediyse 1). Kâğıt boşsa sıra geçer.

## Yayıncı ayarı

Giriş ekranı, lobi ve menüden oda kodu gizlenebilir. Kod başlıkta ve adres çubuğunda da görünmez, davet bağlantısı yine kopyalanır. Ayar o tarayıcıda kalır.

## Kelimeler

`data/` içindeki her `.txt` bir kategoridir, her satır bir kelime. Yeni dosya eklersen lobide kendiliğinden görünür; görünen adını `words.js` içindeki `LABELS` listesine yazabilirsin.

Zorluk `data/zorluk/zor.txt` dosyasından gelir: oradaki kelimeler Kolay destede çıkmaz, Zor destede yalnızca onlar çıkar. Listeyi kendine göre düzenleyebilirsin.

## Açılış resmi

`public/img/acilis.png` (ya da jpg, webp) koyarsan açılışta örnek çizim yerine o görünür. HTML değiştirmek gerekmez.

## Dosyalar

| Dosya | Görevi |
| --- | --- |
| `game.js` | Bütün oyun kuralları, ağdan bağımsız |
| `server.js` | Odalar, bağlantılar, süre |
| `words.js` | Kelime dosyalarını okur |
| `seal.js` | Oda kayıtlarını şifreler |
| `public/sabotage.js` | Sabotaj listesi ve hakları |
| `public/sabotage-ui.js` | Sabotaj paneli ve efektler |
| `public/results.js` | İstatistik, seri ve kupa |
| `public/fx.js` | Ses efektleri |
| `public/ops.js` | Çizim komutları, sunucu ve tarayıcı ortak kullanır |
| `public/draw.js` | Tuval |
| `public/app.js` | Ekranlar |

Yazı tipi Sofia Sans, SIL Open Font License (`public/fonts/OFL.txt`).
