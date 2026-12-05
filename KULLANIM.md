# Marble Race – Kullanım Kılavuzu

Bu proje, seed (tohum) değerinden otomatik olarak 3D fizik yarışı videosu üretir.
Çıktı: 1080×1920, 60 FPS, H.264 + AAC MP4 (Reels / TikTok / Shorts için).

## 1. Bir kerelik kurulum (yeni bilgisayarda)

Gerekenler:
- **Node.js** (LTS sürümü) — https://nodejs.org
- **Git** — https://git-scm.com

Projeyi indir ve kur (PowerShell):

```powershell
git clone https://github.com/tunahanyilmazturk/videocuadam.git
cd videocuadam
npm install
```

`npm install` sırasında bayraklar otomatik olarak `public/flags` klasörüne kopyalanır.
Remotion ilk render'da kendi Chromium'unu indirir; bu biraz zaman alabilir.

## 2. İlk videoyu üret

```powershell
npm run produce -- --seed 42
```

Bu komut sırayla şunları yapar:
1. Seed'e göre parkuru üretir.
2. Fiziği hesaplar (yarış sonucu burada belirlenir).
3. Kamerayı ve sesi üretir.
4. Videoyu render eder.

Çıktı: **`out\marble-race-42.mp4`**

Ortalama süre: bu makinede yaklaşık 3 dakika (fizik birkaç saniye sürer, asıl süre render).

## 2b. Kontrol paneli (önerilen)

Komut yazmak istemezsen tarayıcıdan kullan (Physics Video Studio):

```powershell
npm run panel
```

Sonra tarayıcıda **http://localhost:4000** adresini aç.

Soldaki menü bölümleri:

- **Genel Bakış**: toplam video, kuyruk ve sistem durumu (CPU/RAM/disk gerçek değerlerdir).
- **Yeni Video Oluştur**: simülasyonu seç, ayarları doldur, tek video ya da toplu üretim başlat. Şablon olarak kaydedebilirsin.
- **Simülasyon Türleri**: hangi simülasyonların hazır olduğunu gösterir. Hazır olanlar: **Ülkelerin Top Yarışı**, **Hayatta Kalma Arenası**, **Fizik Dayanıklılık Testleri**.
- **Parkur Editörü**: şu an salt okunur parkur listesi. Görsel düzenleyici henüz yok.
- **Üretim Kuyruğu**: işleri izle, sırasını değiştir, iptal et, tekrar dene. Çalışan işte kalan süre tahmini görünür. **Kuyruğu duraklat** ile çalışan iş biter ama sıradaki başlamaz. **Bilgisayar yükü** buradan da değiştirilebilir. Kuyruk panel kapanıp açılsa da korunur.
- **Video Kütüphanesi**: ara, favorilere ekle, yeniden adlandır, kapak üret, sosyal medya metni al, klasörde göster, sil.
- **Hazır Şablonlar**: hazır ve kendi şablonların; bir şablonu forma uygulayabilirsin.
- **Marka Ayarları**: marka adı ve imza (sosyal metinlerde kullanılır).
- **Sistem Ayarları**: aynı anda çalışacak üretim sayısı (1–3) ve **bilgisayar yükü**:
  - **Düşük** (≈ çekirdek/6 işçi): render sürerken bilgisayar rahat kullanılır, render en uzun sürer. 8 GB RAM'li bilgisayarlarda önerilir.
  - **Normal** (≈ çekirdek/2 işçi, en fazla 8): komut satırı varsayılanıyla aynı.
  - **Hızlı** (çekirdek − 2 işçi): en hızlı, bu sırada bilgisayarı kullanmak zorlaşır.
  - Düşük ve Normal'de render süreci "normalin altında" öncelikle başlatılır; Chrome ve ffmpeg bu önceliği devralır. Ayar bir sonraki üretimden itibaren geçerlidir.

Notlar:

- Panel sadece bu bilgisayardan erişilir (127.0.0.1). Durdurmak için terminalde Ctrl+C.
- Kapak üretimi ve klasör açma için `ffmpeg` PATH'te olmalı (kapak için); video üretimi ffmpeg gerektirmez.
- Sosyal medya metinleri şablon tabanlıdır, yapay zeka ile üretilmez.
- **Fizik Dayanıklılık Testleri** formunda sağ üstte **Sonuç tahmini** kartı vardır: ayar değiştikçe (yaklaşık yarım saniyede) render etmeden hangi malzemenin dayanacağını, bardak durumunu ve tahmini video süresini gösterir. Video aynı hesabı kullanır; tahmin ile videodaki sonuç aynıdır. Geçersiz bir ayar burada hemen hata olarak görünür. Malzemeler tablo olarak düzenlenir; **Hazır setler** (ör. alüminyum veya ahşap kalınlık serisi) tek tıkla yüklenir.

### Ülke yarışı: Gala stili

**Ülkelerin Top Yarışı** formunda **Sunum stili** alanı vardır (varsayılan: Gala).

- **Gala**: Türkçe yayın görünümü. 2,4 sn'lik giriş ("16 ÜLKE / TEK KAZANAN", bayrak ızgarası) ve 3-2-1 geri sayım ile başlar. Solda ilk 5 sıralaması ve ▲▼ hareketleri görünür. Yarış sırasında kartlar çıkar: yeni lider, yarı yol (ilk üç), son düzlük. Sonda şampiyon, podyum ve yorum çağrısı gelir. Takip edilen ülke seçildiyse onun satırı ve sırası da gösterilir. Palet "Otomatik" ise gece/altın **Gala** paleti kullanılır.
  - **Heyecan katmanı** (yalnız Gala): yarış boyunca hızlanan ritim (118→142 BPM). Lider değişince altın kenar parlaması, kısa kamera yakınlaşması ve "vuş" sesi gelir. İki ülke liderlik için 1 sn'den uzun süre başa baş giderse "KAFA KAFAYA" kartı, bir ülke 2,5 sn içinde 4+ sıra yükselirse "ATAĞA KALKTI" kartı çıkar. Lider parkurun %80'ini geçince ritim susar, kalp atışı başlar. Ekran kenarı kırmızı nabızla atar, sağ üstte "FİNİŞE N m" sayacı belirir ve kamera yavaşça yaklaşır. Hepsi fizik verisinden çıkar ve her ülkeye aynı kurallarla uygulanır.
- **Klasik**: önceki İngilizce görünüm.

**Dünya** alanı yarışın geçtiği çevreyi ve engel karışımını seçer:

| Dünya | Görünüm | Öne çıkan engeller |
|---|---|---|
| Neon Şehir | Gece, ışıklı binalar, neon zemin ızgarası | Tampon alanı (pinball), basamaklar, döner kollar |
| Kızıl Kanyon | Gün batımı, katmanlı kaya kuleleri, kum | Basamaklar, büyük atlama, sarkaç çekiçler, plinko |
| Japonya | Alacakaranlık, sakura ağaçları, torii kapıları, pagodalar, yaprak yağmuru; girişte Fuji ve kırmızı güneş çizimi | Spiral, plinko, döner kollar, platformlar, huni |
| Stüdyo | Sade karanlık sahne | Klasik karışım |
| Rastgele (varsayılan) | Seed'e göre yukarıdakilerden biri | — |

**Takip edilen ülke** (gelişmiş ayar) varsayılan olarak **Yok**: hiçbir ülke ayrı satırda veya özel kartla öne çıkarılmaz, bayrak sırası da her yarışta karışır. Türkiye yine her yarışta yer alır. Bir ülke seçilirse o ülke sıralamada sabit satırda görünür.

Kazanan yine tamamen fizik motorundan gelir; stil ve dünya sonucu değiştirmez. Komut satırından: `npm run produce -- --seed neon-2 --config configs/neon-sehir.json --concurrency 4` (diğer hazır ayarlar: `configs/kizil-kanyon.json`, `configs/japonya.json`, `configs/gala-ulkeler.json`).

## 2c. Hayatta Kalma Arenası (Last Ball Standing)

Renkli takımlardan oluşan toplar dairesel, üç katmanlı mekanik bir arenaya düşer.
Dönen kollar, sallanan çekiçler, kaygan (buz) zeminler, eğilen arena ve başlangıç
boşlukları topları eler; zemin dilim dilim çöker ve arena küçülür. Son kalan top kazanır.

Panelde **Yeni Video Oluştur → Hayatta Kalma Arenası** seç. Komut satırından:

```powershell
npm run produce -- --sim last-ball-standing --seed arena-2 --duration 35
```

```powershell
npm run produce -- --sim last-ball-standing --seed arena-2 --no-render
```

Bilmen gerekenler:

- **Varsayılan 96 top, 8 takım (12'şer).** 100 top 8 renge eşit bölünmediği için adalet
  gereği 96 kullanılır. 100 top istersen 4, 5 veya 10 takım seç (25, 20 veya 10'ar top).
  Panel, eşit bölünmeyen sayıları açıklamalı bir hata ile reddeder.
- **Kazanan önceden belirlenmez.** Tüm toplar aynı fizik özelliklerine sahiptir, doğuş
  yerleri seed ile karıştırılır. Zorluk denetleyicisi yalnızca *toplam* hayatta kalan
  sayısına bakar (videonun ~35 sn'ye sığması için); hangi rengin kazandığına asla bakmaz.
- **Doğrulama:** her denemede tek kazanan oluşmalı ve kazanan zeminde kalmalı. Son iki
  topun aynı anda düşmesi, kazananın zeminden düşmesi veya topların sıkışıp süre
  dolması "GECERSIZ" olarak loglanır ve seed'den türetilmiş yeni bir arena varyantı
  denenir (en fazla 8). Hepsi geçersizse anlaşılır bir hata verir.
- Aynı seed + aynı ayarlar = birebir aynı arena, aynı yarış, aynı kazanan. Önizleme
  (taslak) ve final render aynı veriyi kullanır, sonuç değişmez.
- Ayarlanabilenler: top ve takım sayısı, renk seti (canlı/pastel), tema (antrasit,
  çelik, bakır), zorluk, arena boyutu, engel türleri (aç/kapat), yer çekimi, sekme,
  sürtünme, kamera modu, sarsıntı, müzik ve efekt sesi, süre, seed.

## 2d. Fizik Dayanıklılık Testleri (HAN PHYSICS AI)

Aynı sıcak cisim (varsayılan: 10 kg, 1000 °C demir küre, Ø ~13.4 cm) cam bardakların
ağzına konmuş 6 farklı levhanın üzerine aynı yükseklikten bırakılır. Her test
5–7 sn, uzun süreçler "hızlandırılmış" etiketiyle gösterilir; sonunda karşılaştırma
tablosu gelir. Sonuç (DAYANDI / DELİNDİ / KIRILDI / DEFORME OLDU) ve bardak durumu
ayrı ayrı raporlanır.

Panelde **Yeni Video Oluştur → Fizik Dayanıklılık Testleri** seç. Komut satırından:

```powershell
npm run produce -- --sim durability-lab --seed lab-1
```

```powershell
npm run produce -- --sim durability-lab --seed lab-1 --no-render
```

Bilmen gerekenler:

- **Sonuçlar önceden belirlenmez ve seed'e bağlı değildir.** Her malzeme için ayrı bir
  ısı + mekanik hesap yapılır; seed yalnızca çatlak deseni, duman gibi görsel
  rastgeleliği değiştirir. Aynı ayarlar her zaman aynı sonucu verir. Önizleme (taslak)
  ve final render aynı bake verisini kullanır.
- **Varsayılan örnek sonuçları (seed lab-1):** kağıt DELİNDİ, folyo DELİNDİ, PC DELİNDİ
  (~3.6 sn, yumuşayıp yırtılma), kontrplak DELİNDİ (~32 sn, kömürleşen kesit),
  alüminyum 3 mm DAYANDI (yüzey en çok ~207 °C), seramik 10 mm KIRILDI (temas ısıl
  şoku + eğilme). Bardaklar: alüminyum dışındakiler kırıldı (top içine düştü veya ısıl
  şok). Bu sonuçlar modelin çıktısıdır, gerçek deney sonucu değildir.
- **Panelden değiştirilebilenler:** cisim şekli (küre/silindir/küp), malzemesi (demir,
  çelik, bakır, alüminyum), kütle, sıcaklık, bırakma yüksekliği; malzeme sayısı (1–6),
  her yuvanın türü ve kalınlığı; destek türü (cam bardak, borosilikat beher, çelik
  halka), iç çap ve yükseklik; test süresi, test başına video süresi, en yüksek
  hızlandırma, ağır çekim oranı, ortam sıcaklığı; kamera (sinematik/sabit), tema,
  sarsıntı, ses seviyeleri; çözünürlük (720p/1080p/1440p dikey) ve FPS (30/60).
  **Gelişmiş → Malzeme özelliklerini düzenle (JSON)** ile kütüphane değerlerinin üzerine
  yazılabilir, ör. `{"kagit": {"sigmaU": 30e6, "ignitionC": 250}}` (SI birimleri).
- Geçersiz kombinasyonlar (cisim bardağa sığmıyor, sıcaklık ergime noktasına yakın,
  negatif özellik) üretime başlamadan Türkçe hata ile reddedilir.

### Model (ne hesaplanıyor)

- **Isı:** levhada eksenel simetrik r–z sonlu farklar (44 radyal hücre × kalınlık
  katmanları). Cisimden levhaya hava boşluğu iletimi (en az 30 µm) + görünüm faktörlü
  ışınım; yüzeylerde doğal taşınım ve ışınım kaybı. Cisim toplu (tek sıcaklık) kabul
  edilir; demir/çelik özgül ısısı EN 1993-1-2'ye göre sıcaklığa bağlıdır (~735 °C
  piki dahil).
- **Organik malzemeler:** nem buharlaşması, piroliz gizli ısısı, kömür iletkenliği,
  tutuşma sıcaklığı + gecikme, alev ısı akısı ve yanarak kesit kaybı.
- **Mekanik:** Roark dairesel plak eğilmesi + büyük sehimde membran sertleşmesi,
  plastik çökme yükü (pekleşmeli), membran yırtılması (gerilme/uzama), gevrek
  malzemede eğilme + ısıl gerilme ile kırılma, ısıl delik (erime/yanma) cismin
  yarıçapını aşınca düşme. Sıcaklıkla dayanım azalması tablolardan alınır.
- **Bardak:** ağız, duvar ve taban düğümleri; ısıl gerilme, ağız darbesi, düşen cismin
  tabana Hertz teması ve temas ısıl şoku (efüzivite ile temas sıcaklığı).

### Sınırlar (dürüstçe)

- Basitleştirilmiş bir mühendislik modelidir; **gerçek laboratuvar deneyi veya
  bilimsel olarak doğrulanmış kesin sonuç değildir.** Videoda da "Basitleştirilmiş
  fizik modeli · gerçek deney değildir" notu bulunur.
- Malzeme değerleri tipik literatür değerleridir (kaynaklar
  `src/sims/durability-lab/materials.ts` içinde her malzemenin `sources` alanında):
  Engineering ToolBox, EN 1993-1-2, EN 1995-1-2, USDA Wood Handbook, NETZSCH / PC veri
  sayfaları, 5052 üretici veri sayfaları, ISO 13006 / ISO 10545. Gerçek malzemeler
  üretici, nem, lif yönü ve kusurlara göre belirgin farklılık gösterir.
- İhmal edilenler / yaklaşık olanlar: sünme ve şekil değiştirme hızı etkileri, gevrek
  kırılmanın istatistiksel (Weibull) dağılımı, cismin iç sıcaklık dağılımı (toplu
  model), kontrplak kömürleşme hızı (doğrulanmadı), yüksek sıcaklık alüminyum
  dayanım eğrileri (yaklaşık), alevin gerçek CFD'si.
- Görsel tarafta parça hareketleri kinematiktir (çarpışmalı rijit cisim değil); sıcak
  hava dalgalanması gerçek kırılma (refraction) olarak uygulanmadı. Duman/alev/kıvılcım
  modelden gelen olay zamanlarına ve miktarlarına bağlıdır, abartılı patlama yoktur.

## 3. Günlük kullanım

Her gün farklı bir video için yeni bir seed kullan. Tarih iyi bir seed'dir:

```powershell
npm run produce -- --seed 2026-12-04
```

Seed verilmezse bugünün tarihi kullanılır.

**Önemli:** Aynı seed + aynı ayar = birebir aynı parkur, aynı yarış, aynı kazanan.
Aynı videoyu tekrar üretmek istersen aynı seed'i kullan.

## 4. Seçenekler

| Komut | Ne yapar |
|---|---|
| `npm run produce -- --seed 7` | Tek video üretir |
| `npm run produce -- --batch 5 --seed haftalik` | 5 farklı video üretir (`haftalik-1` … `haftalik-5`) |
| `npm run produce -- --seed 7 --preview` | Yarım çözünürlükte hızlı kontrol render'ı |
| `npm run produce -- --seed 7 --no-render` | Sadece fizik + kamera + ses, video render etmez (saniyeler sürer) |
| `npm run produce -- --seed 7 --duration 40` | Hedef video süresini değiştirir (saniye) |
| `npm run produce -- --seed 7 --config configs\ornek-kisa.json` | Ayar dosyası kullanır |
| `npm run produce -- --seed 7 --concurrency 4` | Render'da kullanılacak iş parçacığı sayısı |
| `npm run studio` | Remotion Studio'da son üretilen yarışı önizler |

Hazır ayar dosyaları `configs\` klasöründe:
- `ornek-kisa.json` — 12 ülke, kısa video, sunset paleti
- `ornek-sabit-parkur.json` — parkur bölüm sırası sabitlenmiş, midnight paleti

Kendi ayar dosyanı aynı formatta oluşturabilirsin; değiştirilebilir alanlar
`src\sims\marble-race\config.ts` içinde açıklanmıştır.

## 5. Çıktılar nerede?

| Dosya | Açıklama |
|---|---|
| `out\<runId>.mp4` | Sosyal medyaya yüklenecek video |
| `public\runs\<runId>\` | Ara veriler (fizik kaydı, kamera, ses, manifest) |
| `public\runs\latest.json` | En son üretilen yarışın kimliği |

`runId` şu biçimdedir: `marble-race-<seed>` (ör. `marble-race-42`).

## 6. Sorun giderme

- **"run bulunamadı" hatası (Studio veya render):** Önce `npm run produce -- --seed <seed>` çalıştır.
- **"Hedef sureye uygun yaris uretilemedi":** Başka bir seed dene (ör. `--seed 43`).
- **"N yarisci icin yeterli ulke yok":** `marbleCount` değerini 40'tan küçük tut
  veya `countries` listesini genişlet.
- **Render çok yavaş:** `--preview` kullan veya `--concurrency` değerini artır (CPU çekirdek sayısına göre).
- **Video siyah/boş çıktı:** `npm install` komutunu tekrar çalıştır; bayrak dosyaları eksik olabilir.
- **Temiz başlangıç:** `public\runs` ve `out` klasörlerini silip yeniden üretebilirsin; kaynak koda dokunmaz.

## 7. Yeni simülasyon türü eklemek

Domino, eleme yarışı gibi yeni türler için [README.md](README.md) dosyasındaki
"Yeni simülasyon eklemek" bölümüne bak.
