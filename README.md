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

## Modlar

Her mod hem **çizimli** hem **kelimeli** oynanır. Oda sahibi lobide seçer.

| Mod | Kart | İçinde |
| --- | --- | --- |
| Sade | 25 (9 / 8 / 7 / 1) | Bildiğiniz Codenames |
| Sabotajlı | 25 | Kasa, sabotaj, kalkan, ayna, ses |
| Kaos | 36 (13 / 12 / 10 / 1) | Sabotajlının hepsi, bomba, can yeleği, takas, riskli tahmin, roller |

## Kurallar

- En az 4 kişi: her takımda bir şef ve en az bir ajan. Fazlası ajan ya da izleyici olur.
- Ajanlar en fazla sayı + 1 kart açar. 0 ve ∞ sınırsız tahmin verir. En az bir kart açmadan tur bitirilemez. Doğru kart tahmin süresine 15 saniye ekler (lobiden değişir).
- Tarafsız ya da rakip kart turu bitirir, siyah kart oyunu kaybettirir. Bütün kartları ilk açılan takım kazanır.
- **+N:** şef, önceki ipuçlarından bilinemeyen kartları ekler ("hayvan 3 +2"). Tahmin hakkı 3 + 2 + 1 olur.
- **Kelimeli:** tahtada kapalı duran kelimeler ve ekli halleri ipucu olamaz; sunucu reddeder.
- **Çizimli:** harf ve rakam yasak, bunu rakip şef denetler. Mürekkep sınırlıdır (Az, Normal, Sınırsız): çizginin uzunluğu kadar harcanır, geri alınca geri gelir, silgi harcamaz ve geri vermez. Miktarlar `public/ops.js` içindeki `INK`.
- **İtiraz:** rakip şef ipucu başına bir kez itiraz eder. İpucunu veren şef kabul ederse ya da 20 saniye yanıt vermezse sıra geçer.
- **Kasa:** Sabotajlıda 2, Kaos'ta 4 puanla başlar, en çok 8 tutar. Doğru kart +1, ipucundaki sayının tamamını bilmek +1, rakibin yanlış kartı +1, tura en az 3 kart geride başlamak +1.
- **Sabotaj:** her ipucunda, şefe ve ajanlara ayrı ayrı, herkese rastgele 6 sabotaj çıkar (en az ikisi ucuz). Kişi başı 1; şefe takımca 3, ajanlara 2. 6 ve üstü puanlıklar elden bağımsız hep açıktır. `endless: true` olanlar aşama bitene kadar sürer.
- **Kalkan ve ayna:** sırası olan takım kurar, rakip görmez. Sabotaj gelmezse yanar.
- **Bomba (4):** sırasını bekleyen şef, tarafsız bir karta gizlice koyar. Kim açarsa sonraki ipucu sırasını kaybeder.
- **Can yeleği (8, oyunda bir kez):** siyah kart açılınca yalnızca sıra geçer.
- **Takas (4, oyunda bir kez):** sırası gelen şef, bir kartını tarafsız bir kartla değiştirir. Bomba hep tarafsız kartta kalır.
- **Riskli tahmin:** sayı bittikten sonraki ek kart doğruysa 2 puan, yanlışsa rakibe 2 puan.
- **Roller:** oyun başında dağıtılır, takımda tekrar etmez, oyunda bir kez kullanılır. Liste `public/roles.js` dosyasında.
- Oda sahibi oyunu durdurur, sırayı geçer, herkese rol verir. Bağlantısı kopan şefin yeri 5 dakika saklanır.
- Seri 1, 3, 5 ya da 7 oyunluktur. Seride başlayan takım her oyunda değişir. Şef isteğe göre her oyunda değişir.
- Çizim süresi dolarsa çizim olduğu gibi gönderilir (sayı seçilmediyse 1). Kâğıt boşsa sıra geçer.

Bütün fiyat ve süreler `public/sabotage.js` dosyasında.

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
| `public/roles.js` | Kaos rolleri |
| `public/icons.js` | Çizgi simgeler |
| `public/results.js` | İstatistik, seri ve kupa |
| `public/fx.js` | Ses efektleri |
| `public/ops.js` | Çizim komutları, sunucu ve tarayıcı ortak kullanır |
| `public/draw.js` | Tuval |
| `public/app.js` | Ekranlar |

Yazı tipi Barlow, SIL Open Font License (`public/fonts/OFL.txt`). Simgeler Lucide, ISC lisansı.
