# Uydur

Çizerek ya da yazarak verilen ipuçları, altı mod, bol sabotaj. Node.js, Express ve Socket.IO ile çalışır; veritabanı gerekmez.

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

`render.yaml` içindeki servis adı `uydur`; adres `uydur.onrender.com` olur, ad alınmışsa Render sonuna ek koyar. Render adresi servis kurulurken belirler, sonradan ad değiştirmek adresi değiştirmez.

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
| Sade | 25 (9 / 8 / 7 / 1) | Tek ipucu, birkaç kart. Sabotaj yok |
| Sabotaj | 25 | Kasa, sabotaj, kalkan, ayna, ses |
| Kaos | 36 (13 / 12 / 10 / 1) | Sabotaj modundaki her şey, bomba, can yeleği, takas, riskli tahmin, roller |
| Yarış | 25 (7 renkli / 1 siyah / 17 boş) | Takım yok, tek şef, 3 kişiden başlar. Gizli seçim ve kilit, X puana ilk ulaşan kazanır |
| Yasak | Kart yok | Kelimeli: şefler sırayla sesli anlatır, rakip yasakları yakalar. Çizimli: iki şef aynı kelimeyi aynı anda çizer, ilk bilen takım alır |
| Bomba | Kart yok | Takım yok, 2 kişiden başlar. İki Harf, Zincir, Yasak Harf ya da Kategori |
| Tombala | Sayı kartı | Takım yok, 2 kişiden başlar. Ortak sayıda düello |
| Harf | Kart yok | Takım yok, 2 kişiden başlar. Karışık ya da Aynı Harfler |

## Kurallar

- En az 4 kişi: her takımda bir şef ve en az bir ajan. Fazlası ajan ya da izleyici olur.
- Ajanlar en fazla sayı + 1 kart açar. 0 ve ∞ sınırsız tahmin verir. En az bir kart açmadan tur bitirilemez. Doğru kart tahmin süresine 15 saniye ekler (lobiden değişir).
- Tarafsız ya da rakip kart turu bitirir, siyah kart oyunu kaybettirir. Bütün kartları ilk açılan takım kazanır.
- **+N:** şef, önceki ipuçlarından bilinemeyen kartları ekler ("hayvan 3 +2"). Tahmin hakkı 3 + 2 + 1 olur.
- **Kelimeli:** tahtada kapalı duran kelimeler ve ekli halleri ipucu olamaz; sunucu reddeder.
- **Çizimli:** harf ve rakam yasak, bunu rakip şef denetler. Mürekkep sınırlıdır (Az, Normal, Sınırsız): çizginin uzunluğu kadar harcanır, geri alınca geri gelir, silgi harcamaz ve geri vermez. Miktarlar `public/ops.js` içindeki `INK`.
- **İtiraz:** rakip şef ipucu başına bir kez itiraz eder. İpucunu veren şef kabul ederse ya da 20 saniye yanıt vermezse sıra geçer.
- **Kasa:** Sabotaj modunda 2, Kaos'ta 4 puanla başlar, en çok 8 tutar. Doğru kart +1, ipucundaki sayının tamamını bilmek +1, rakibin yanlış kartı +1, tura en az 3 kart geride başlamak +1.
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

## Yarış

- Şef yedi renkli karttan 1-3 hedef seçer, tek ipucu verir. Diğerleri en çok hedef sayısı kadar kart seçip kilitler. Kilit değişmez, seçimler süre bitince ya da herkes kilitleyince birlikte açılır.
- Doğru +1, yanlış −1, siyah −3. Turun en iyisine +2, eşitse önce kilitleyene. Şef, her hedef için en az yarısı bulduysa +1, herkes bulduysa +2 alır.
- Her turda şef ve tahtadaki bütün kelimeler değişir. Seçilen puana (15, 20, 30, 40) ulaşan kazanır; başta eşitlik varsa bir tur daha oynanır.
- **Hayatta kal:** Herkes birer kez şef olunca sonuncu elenir. Üç kişi kalınca eleme durur. Elenen hayalet olur: turda bir bedava sabotaj, çizerken şefe, tahminde seçtiği bir kişiye. Bir turda toplam en çok üç sabotaj atılır.

## Yasak

- Her takımda en az iki kişi. Her turda şef değişir, seçilen puana (10, 15, 20, 30) önce ulaşan kazanır.
- **Kelimeli:** Konuşma oyunun dışında (Discord gibi) yapılır. Kelimeyi ve beş yasağı anlatan şef ile rakip görür. Bildiler +1, Yasak! −1, turda üç pas. Oda sahibi son kelimeyi geri alabilir. Maç iki takım eşit sayıda anlatınca biter.
- **Çizimli:** Takım yalnızca kendi şefini görür, tahminini yazar. Büyük harf, boşluk ve Türkçe harf farkı sayılmaz. İlk bilen takım +1.
- **Kartlar:** `data/tabu/kartlar.txt`, her satır `kelime: yasak, yasak, yasak, yasak, yasak`. Çizimlide lobideki kategoriler kullanılır.

## Uyuyan koltuğu

Ana klasördeki `uyuyan.txt`: ad, sözler ve atılabilecek notlar. O adla biri odada değilken lobide yatağı, oyun sonunda satırı görünür. Ad boşsa kapalıdır. Değişiklik, Render siteyi yeniden başlatınca geçerli olur.

## Yayıncı ayarı

Giriş ekranı, lobi ve menüden oda kodu gizlenebilir. Kod başlıkta ve adres çubuğunda da görünmez, davet bağlantısı yine kopyalanır. Ayar o tarayıcıda kalır.

## Kelimeler

28 kategoride 5.900'den fazla kelime ve 2.000'den fazla Yasak kartı var.

`data/` içindeki her `.txt` bir kategoridir, her satır bir kelime. Yeni dosya eklersen lobide kendiliğinden görünür; görünen adını `words.js` içindeki `LABELS` listesine yazabilirsin.

Zorluk `data/zorluk/zor.txt` dosyasından gelir: oradaki kelimeler Kolay destede çıkmaz, Zor destede yalnızca onlar çıkar. Listeyi kendine göre düzenleyebilirsin.

## Tombala

Takım yok, 2 kişiden başlar. Herkes 1-100 numaralı sabit kağıtlardan birini seçer (15 sayı, 10 renk teması), seçmeyene rastgele gelir. Torbadan 1-90 arası sayı çıkar; en çok her üç sayıdan biri kimsede yoktur. Çıkan sayı tek kişideyse kendi kapatır, kaçırırsa torbaya döner. Birden çok kişideyse o kişiler düelloya girer (refleks, işlem, say, bul, durdur): kazanan kapatır, kaybedenlerin sayısı torbaya döner. Birinci çinko +1, ikinci çinko +2, tombala +5. Kurallar `tombala.js`, ekran `public/tombala-ui.js`, puanlar ve düello süreleri `public/tombala-data.js` içinde.

Her sayıdan önce toplar döner (`SPIN`), çıkan top öne gelir (`FRONT`); süreler `tombala.js`'in başındadır. Tombala kalıcı bir moddur.

Yılbaşı görünümü (kar, ışıklar, şapka, giriş düğmesi) 20 Aralık - 6 Ocak arasında kendiliğinden açılır.

## Bomba modu

Bomba sendeyken doğru bir cevap yaz, sıradakine geçsin. Fitil gizlidir, kimde patlarsa canı gider, son kalan kazanır.

- **İki Harf:** verilen iki harf kelimede yan yana geçer.
- **Zincir:** kelime, öncekinin son iki harfiyle başlar. O harflerle yeterince kelime yoksa son harf yeter.
- **Yasak Harf:** en az dört harfli bir kelime. Her elde bir harf daha yasaklanır, patlayınca sıfırlanır.
- **Kategori:** konuya uyan, söylenmemiş bir cevap. Listede yoksa diğerleri "Sayılır" der (3 kişiye kadar bir, daha kalabalıkta iki onay).

Kategori cevapları `data/sozluk/kategoriler.txt` içinde: köşeli parantezde konu, altında virgülle ayrılmış cevaplar.

## Harf ve Bomba modunun sözlüğü

`data/sozluk/sozluk.txt` kabul edilen kelimelerdir. "Bu kelime var ama kabul etmiyor" derseniz sonuna ekleyin: küçük harf, satır başına bir kelime. Kaynaklar `data/sozluk/KAYNAK.txt` içinde.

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
| `tabu.js`, `public/tabu-ui.js` | Yasak modunun kuralları ve ekranları |
| `letters.js`, `public/letters-ui.js` | Harf ve Bomba modunun kuralları ve ekranları |
| `public/letters-data.js` | Harf ve Bomba modunun puanları ve sabotajları |
| `race.js`, `public/race-ui.js` | Yarış modunun kuralları ve ekranları |
| `public/icons.js` | Çizgi simgeler |
| `public/results.js` | İstatistik, seri ve kupa |
| `public/fx.js` | Ses efektleri |
| `public/ops.js` | Çizim komutları, sunucu ve tarayıcı ortak kullanır |
| `public/draw.js` | Tuval |
| `public/app.js` | Ekranlar |

Yazı tipi Barlow, SIL Open Font License (`public/fonts/OFL.txt`). Simgeler Lucide, ISC lisansı. Bütün kaynaklar ve lisans metinleri: `public/lisanslar.txt`.

Kaos başında süre, herkes rol kartını okuyana kadar bekler; 15 saniyede kendiliğinden başlar.
