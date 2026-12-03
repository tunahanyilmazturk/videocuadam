# Physics Video Engine – Marble Race

Remotion + Three.js (React Three Fiber) + Rapier ile **otomatik 3D fizik simülasyonu
videoları** üreten motor. Çıktı: 1080×1920, 9:16, 60 FPS, H.264 + AAC MP4
(Reels / TikTok / Shorts'a doğrudan yüklenebilir).

## Hızlı başlangıç

```bash
npm install                      # bayraklar public/flags altına otomatik kopyalanır
npm run produce -- --seed 42     # parkur + fizik + kamera + ses + render -> out/marble-race-42.mp4
```

Diğer kullanımlar:

```bash
npm run produce -- --seed 2026-12-03                    # günün videosu
npm run produce -- --batch 5 --seed haftalik            # 5 farklı video (haftalik-1..5)
npm run produce -- --seed 7 --config configs/ornek-kisa.json
npm run produce -- --seed 7 --preview                   # yarım çözünürlük hızlı kontrol
npm run produce -- --seed 7 --no-render                 # yalnızca bake (saniyeler sürer)
npm run produce -- --seed 7 --duration 40               # hedef video süresi
npm run studio                                          # Remotion Studio'da son bake'i önizle
npm run panel                                           # Physics Video Studio: http://localhost:4000
npm run produce -- --sim last-ball-standing --seed a1   # Hayatta Kalma Arenası (son kalan top kazanır)
npm run produce -- --sim durability-lab --seed lab-1    # Fizik Dayanıklılık Testleri (kızgın top vs malzemeler)
```

Simülasyon türleri: **marble-race** (ülke bayraklı top yarışı) ve **last-ball-standing**
(Hayatta Kalma Arenası: renk takımları, çöken zemin, tek kazanan) ve **durability-lab**
(Fizik Dayanıklılık Testleri: sıcak ağır cisim farklı malzemelerin üzerinde; ısı iletimi
+ plaka mekaniği modeliyle hesaplanan sonuçlar). Ayrıntılar
KULLANIM.md içinde.

Kontrol paneli (Physics Video Studio) yerel çalışır (yalnızca 127.0.0.1); yeni video
oluşturma, kuyruk, toplu üretim, kütüphane ve ayarlar için kullanılır. Ayrıntılar
için [KULLANIM.md](KULLANIM.md) dosyasına bakın. Süre aralığı 25–45 sn'dir.

Seed verilmezse bugünün tarihi kullanılır. **Aynı seed + aynı config = birebir aynı
parkur, aynı yarış, aynı kazanan.** (Rapier'in deterministik derlemesi kullanılır.)

## Nasıl çalışır

```
seed ─► parkur üretici ─► Rapier fizik bake ─► kamera yönetmeni ─► ses sentezi ─► Remotion render
         (track/)          (bake.ts, 240 Hz)    (camera.ts)         (audio.ts)      (video/)
                                 │
                 public/runs/<runId>/ run.json, marbles.bin, camera.bin, audio.wav
```

1. **Parkur** (`src/sims/marble-race/track/`): bölümler seed ile seçilip sıralanır,
   çakışma kontrolüyle yerleştirilir. Bölümler: rampa+pimler, viraj, spiral rampa,
   girdap hunisi, sarkaç çekiçler, dönen pervaneler, hareketli platformlar,
   cam tünel, plinko düşüşü, atlama/düşüş alanı, bitiş.
   Parkur tek bir veri yapısıdır (`TrackSpec`): fizik ve görüntü aynı kaynaktan kurulur;
   hareketli engellerin pozu `motion.ts` içindeki saf `t` fonksiyonudur.
2. **Fizik bake** (`bake.ts`): yarış Node'da bir kez, 240 Hz sabit adımla hesaplanır,
   120 Hz kaydedilir (yavaş çekim için). Kazanan önceden belirlenmez: tüm bilyeler
   özdeştir, başlangıç sırası seed ile karıştırılır, aynı kurallar herkese uygulanır
   (2.5 sn takılan bilyeye küçük itme, pistten çıkan bilye son kontrol noktasına).
   Yarış hedef süreye uymazsa parkur uzunluğu ayarlanıp deterministik olarak yeniden denenir.
3. **Kamera** (`camera.ts`): lideri ve yakın takipçileri izler, bölüme göre açı seçer
   (huni: tepeden, spiral: yörünge, plinko: pano karşısı…), kadrajı kapatan parkur
   parçalarından kaçınır, lider değişiminde zoom, sert çarpışmada mikro sarsıntı,
   finişte yandan sinematik "photo finish" yavaş çekimi.
4. **Ses** (`audio.ts`, `core/audio/synth.ts`): tüm sesler prosedürel (telifsiz):
   cam bilye tıkırtıları, pist "tok" sesleri, metal pim/çekiç çınlamaları, yuvarlanma
   dokusu, kapı, finiş zilleri, kutlama arpeji ve konfeti patlamaları, hafif ambiyans.
   Fizik olaylarına örnek-hassasiyetinde senkron, kameraya göre mesafe/pan uygulanır.
5. **Render** (`src/sims/marble-race/video/`): Remotion her kareyi veriden saf olarak
   çizer (render sırasında fizik çalışmaz → paralel ve tekrarlanabilir).
   HUD: canlı sıralama, bayraklar, ilerleme çubuğu, bölüm etiketi, lider bildirimi,
   GO!, photo finish; sonda 3D kupa, podyum, konfeti ve kutlama ekranı.

## Yapılandırma

Tüm alanlar `src/sims/marble-race/config.ts` içinde belgelenmiştir. JSON ile kısmen ezilebilir
(bkz. `configs/`): yarışçı sayısı, ülke listesi, palet (`candy|midnight|sunset|arctic|auto`),
zorunlu bölümler ve ağırlıklar, sabit bölüm sırası, parkur uzunluk çarpanı, fizik
parametreleri (yer çekimi, sürtünme, sekme, sönüm, adım frekansı), kamera mesafesi/FOV/sarsıntı,
yavaş çekim, kutlama süresi, ses seviyeleri ve video süresi aralığı (`video` anahtarı).

## Yeni simülasyon eklemek (domino, eleme yarışı, spiral kule…)

1. `src/sims/<yeni>/` altında `SimulationProducer` uygulayın (`src/core/types.ts`):
   seed + config → `public/runs/<runId>/` veri dosyaları.
2. Remotion kompozisyonunu yazıp `src/Root.tsx`'e kaydedin.
3. `scripts/registry.ts`'e üreticiyi ekleyin → `npm run produce -- --sim <id> --seed ...`

Ortak parçalar yeniden kullanılabilir: `core/rng.ts` (seed RNG), `core/timeline.ts`
(yavaş çekim / video↔simülasyon zaman eşlemesi), `core/audio/synth.ts` (ses sentezi),
`video/RaceScene.tsx` içindeki ortam, ışık, konfeti bileşenleri.

Yeni bir engel tipi eklemek için `track/segments.ts`'e bir builder fonksiyonu yazıp
`SEGMENT_BUILDERS`'a ve `config.ts`'deki `SEGMENT_TYPES` listesine ekleyin.
