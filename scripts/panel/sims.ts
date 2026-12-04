/**
 * Simulasyon turu kaydi. Her tur kendi ayar semasini ve config esleyicisini
 * saglar; panel bu semaya gore formu dinamik olarak cizer. Yeni bir tur
 * eklemek icin buraya bir giris eklemek yeterlidir (panel kodu degismez).
 */
import { DEFAULT_CONFIG, PALETTES } from "../../src/sims/marble-race/config";
import { COUNTRIES } from "../../src/sims/marble-race/countries";
import { SEGMENT_TYPES } from "../../src/sims/marble-race/config";
import { COLOR_SETS, DEFAULT_CONFIG as LBS, THEMES } from "../../src/sims/last-ball-standing/config";
import { DEFAULT_CONFIG as DL, type DurabilityConfig, LAB_THEMES, validateConfig as validateDurability } from "../../src/sims/durability-lab/config";
import { OBJECT_MATERIALS, SHEET_MATERIALS, SUPPORT_MATERIALS } from "../../src/sims/durability-lab/materials";

export type Field =
  | { key: string; label: string; type: "int" | "number"; min: number; max: number; step?: number; def: number; hint?: string; advanced?: boolean }
  | { key: string; label: string; type: "select"; options: { value: string; label: string }[]; def: string; hint?: string; advanced?: boolean }
  | { key: string; label: string; type: "bool"; def: boolean; hint?: string; advanced?: boolean }
  | { key: string; label: string; type: "seed"; def: string; hint?: string }
  | { key: string; label: string; type: "json"; def: string; hint?: string; advanced?: boolean };

export type SimDef = {
  id: string;
  title: string;
  status: "ready" | "planned";
  description: string;
  fields: Field[];
  /** planli turlar icin kisa aciklama */
  note?: string;
};

const paletteOptions = [
  { value: "auto", label: "Otomatik (seed'e göre)" },
  ...Object.keys(PALETTES).map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })),
];

const MAT_OPTIONS = Object.entries(SHEET_MATERIALS).map(([k, m]) => ({ value: k, label: m.name }));
const DL_MAX = 6;

/** Dayaniklilik testi alanlari: cisim, 6 malzeme yuvasi, destek, test, kamera, gorunum. */
function durabilityFields(): Field[] {
  const f: Field[] = [
    { key: "objShape", label: "Cisim şekli", type: "select", options: [{ value: "kure", label: "Küre" }, { value: "silindir", label: "Silindir" }, { value: "kup", label: "Küp" }], def: DL.object.shape },
    { key: "objMaterial", label: "Cisim malzemesi", type: "select", options: Object.entries(OBJECT_MATERIALS).map(([k, m]) => ({ value: k, label: m.name })), def: DL.object.material },
    { key: "massKg", label: "Kütle (kg)", type: "number", min: 0.5, max: 50, step: 0.5, def: DL.object.massKg },
    { key: "temperatureC", label: "Sıcaklık (°C)", type: "int", min: 20, max: 1400, step: 10, def: DL.object.temperatureC, hint: "Üst sınır cisim malzemesinin ergime noktasının 50 °C altıdır." },
    { key: "dropHeightCm", label: "Bırakma yüksekliği (cm)", type: "number", min: 0, max: 50, step: 0.1, def: DL.object.dropHeightCm, hint: "Tüm testlerde aynıdır. 0.2 cm: levhaya nazikçe bırakma." },
    { key: "materialCount", label: "Malzeme sayısı", type: "int", min: 1, max: DL_MAX, def: DL.materials.length },
  ];
  for (let i = 0; i < DL_MAX; i++) {
    const d = DL.materials[i] ?? DL.materials[i % DL.materials.length];
    f.push({ key: `mat${i + 1}`, label: `${i + 1}. malzeme`, type: "select", options: MAT_OPTIONS, def: d.id });
    f.push({ key: `mat${i + 1}Mm`, label: `${i + 1}. malzeme kalınlığı (mm)`, type: "number", min: 0.01, max: 30, step: 0.01, def: d.thicknessMm });
  }
  f.push(
    { key: "supportType", label: "Destek türü", type: "select", options: Object.entries(SUPPORT_MATERIALS).map(([k, m]) => ({ value: k, label: m.name })), def: DL.support.type },
    { key: "supportDiameterCm", label: "Destek iç çapı (cm)", type: "number", min: 0, max: 40, step: 0.5, def: DL.support.innerDiameterCm, hint: "0 = otomatik (cismin sığabileceği en küçük çap, en az 15 cm)." },
    { key: "supportHeightCm", label: "Destek yüksekliği (cm)", type: "number", min: 8, max: 40, step: 0.5, def: DL.support.heightCm },
    { key: "maxSeconds", label: "Test süresi (simülasyon sn)", type: "int", min: 5, max: 600, def: DL.test.maxSeconds, hint: "Her malzeme bu süre boyunca hesaplanır; dayanırsa DAYANDI sayılır." },
    { key: "videoSecondsPerTest", label: "Test başına video süresi (sn)", type: "number", min: 4, max: 10, step: 0.1, def: DL.test.videoSecondsPerTest },
    { key: "maxCompression", label: "En yüksek hızlandırma (x)", type: "int", min: 1, max: 200, def: DL.test.maxCompression, hint: "Uzun testler bu orana kadar hızlandırılır; ekranda “hızlandırılmış” etiketi görünür." },
    { key: "slowMotionRate", label: "Temas anı ağır çekim oranı", type: "number", min: 0.05, max: 1, step: 0.05, def: DL.test.slowMotionRate, advanced: true },
    { key: "ambientC", label: "Ortam sıcaklığı (°C)", type: "int", min: -10, max: 45, def: DL.test.ambientC, advanced: true },
    { key: "cameraStyle", label: "Kamera", type: "select", options: [{ value: "sinematik", label: "Sinematik (makro + yörünge)" }, { value: "sabit", label: "Sabit açı" }], def: DL.camera.style },
    { key: "theme", label: "Görsel tema", type: "select", options: Object.values(LAB_THEMES).map((t) => ({ value: t.id, label: t.name })), def: DL.theme },
    { key: "resolution", label: "Çözünürlük", type: "select", options: [{ value: "1080x1920", label: "1080×1920 (Full HD dikey)" }, { value: "720x1280", label: "720×1280 (HD dikey)" }, { value: "1440x2560", label: "1440×2560 (2K dikey)" }], def: "1080x1920" },
    { key: "fps", label: "FPS", type: "select", options: [{ value: "60", label: "60 fps" }, { value: "30", label: "30 fps" }], def: "60" },
    { key: "shake", label: "Darbe sarsıntısı", type: "bool", def: DL.camera.shake, advanced: true },
    { key: "sfxVolume", label: "Ses efektleri", type: "number", min: 0, max: 1.5, step: 0.05, def: DL.audio.master, advanced: true },
    { key: "ambienceVolume", label: "Ortam sesi", type: "number", min: 0, max: 1, step: 0.05, def: DL.audio.ambience, advanced: true },
    {
      key: "overrides",
      label: "Malzeme özelliklerini düzenle (JSON)",
      type: "json",
      def: "{}",
      advanced: true,
      hint: 'Kütüphane değerlerinin üzerine yazar. Örnek: {"kagit": {"sigmaU": 30e6, "ignitionC": 250}}. Anahtarlar: ' + Object.keys(SHEET_MATERIALS).join(", ") + ". Birimler SI (Pa, °C, kg/m³, W/mK).",
    },
  );
  return f;
}

export const SIMS: SimDef[] = [
  {
    id: "marble-race",
    title: "Ülkelerin Top Yarışı",
    status: "ready",
    description: "Farklı ülke bayraklı toplar engelli bir parkurda yarışır. Kazanan fizik motoruyla belirlenir.",
    fields: [
      { key: "seed", label: "Seed", type: "seed", def: "", hint: "Aynı seed her zaman aynı yarışı verir." },
      { key: "duration", label: "Video süresi (sn)", type: "int", min: 25, max: 45, def: 34 },
      { key: "marbleCount", label: "Yarışçı sayısı", type: "int", min: 2, max: 40, def: DEFAULT_CONFIG.marbleCount },
      {
        key: "style",
        label: "Sunum stili",
        type: "select",
        options: [
          { value: "gala", label: "Gala (Türkçe, giriş + geri sayım)" },
          { value: "klasik", label: "Klasik (İngilizce)" },
        ],
        def: "gala",
        hint: "Gala: 3-2-1 girişi, Türkiye sabit satırda, yarış içi olay kartları.",
      },
      {
        key: "world",
        label: "Dünya (çevre ve engeller)",
        type: "select",
        options: [
          { value: "rastgele", label: "Rastgele (her videoda farklı)" },
          { value: "sehir", label: "Neon Şehir (gece, binalar, tamponlar)" },
          { value: "kanyon", label: "Kızıl Kanyon (gün batımı, kayalar, basamaklar)" },
          { value: "studyo", label: "Stüdyo (sade sahne)" },
        ],
        def: "rastgele",
        hint: "Her dünyanın kendi renkleri, dekoru ve engel karışımı vardır. Rastgele seçim seed'e bağlıdır.",
      },
      {
        key: "focus",
        label: "Takip edilen ülke",
        type: "select",
        options: [{ value: "", label: "Yok (tüm ülkeler eşit)" }, ...COUNTRIES.map((c) => ({ value: c.iso2, label: c.tr }))],
        def: "",
        hint: "Seçilirse bu ülke sıralamada ayrı satırda gösterilir ve hakkında kartlar çıkar. Türkiye her yarışta yer alır.",
        advanced: true,
      },
      { key: "palette", label: "Renk paleti", type: "select", options: paletteOptions, def: "auto", hint: "Otomatik: dünyanın kendi paleti kullanılır." },
      { key: "lengthScale", label: "Parkur uzunluğu çarpanı", type: "number", min: 0.6, max: 1.5, step: 0.05, def: 1, advanced: true, hint: "Büyük değer daha uzun parkur demektir." },
      { key: "gravity", label: "Yer çekimi", type: "number", min: 9.81, max: 30, step: 0.5, def: DEFAULT_CONFIG.physics.gravity, advanced: true, hint: "Gerçek değer 9.81; daha yüksek değer bilyeleri hızlandırır." },
      { key: "cameraDistance", label: "Kamera uzaklığı", type: "number", min: 0.8, max: 2.2, step: 0.05, def: DEFAULT_CONFIG.camera.distanceScale, advanced: true },
      { key: "shake", label: "Çarpışma sarsıntısı", type: "bool", def: true, advanced: true },
      { key: "musicVolume", label: "Arka plan müziği", type: "number", min: 0, max: 1, step: 0.05, def: DEFAULT_CONFIG.audio.music, advanced: true },
      { key: "sfxVolume", label: "Ses efektleri", type: "number", min: 0, max: 1.5, step: 0.05, def: DEFAULT_CONFIG.audio.master, advanced: true },
    ],
  },
  {
    id: "last-ball-standing",
    title: "Hayatta Kalma Arenası",
    status: "ready",
    description: "Renkli takımlardan oluşan toplar mekanik bir arenada hayatta kalmaya çalışır. Zemin parça parça çöker; son kalan top kazanır.",
    fields: [
      { key: "seed", label: "Seed", type: "seed", def: "", hint: "Aynı seed her zaman aynı arenayı ve aynı sonucu verir." },
      { key: "duration", label: "Video süresi (sn)", type: "int", min: 25, max: 45, def: 35 },
      { key: "ballCount", label: "Top sayısı", type: "int", min: 8, max: 120, def: LBS.ballCount, hint: "Adil takımlar için takım sayısına tam bölünmeli (8 takım: 96 veya 104)." },
      { key: "teams", label: "Takım (renk) sayısı", type: "int", min: 2, max: 10, def: LBS.teams },
      {
        key: "colorSet",
        label: "Renk seti",
        type: "select",
        options: Object.keys(COLOR_SETS).map((k) => ({ value: k, label: k === "canli" ? "Canlı" : "Pastel" })),
        def: LBS.colorSet,
      },
      { key: "theme", label: "Görsel tema", type: "select", options: Object.entries(THEMES).map(([k, t]) => ({ value: k, label: t.name })), def: LBS.theme },
      {
        key: "difficulty",
        label: "Zorluk",
        type: "select",
        options: [
          { value: "kolay", label: "Kolay" },
          { value: "orta", label: "Orta" },
          { value: "zor", label: "Zor" },
        ],
        def: LBS.difficulty,
        hint: "Kol sayısı/hızı, çekiç sayısı, boşluk ve buz zemin miktarını belirler.",
      },
      {
        key: "arenaSize",
        label: "Arena boyutu",
        type: "select",
        options: [
          { value: "kucuk", label: "Küçük" },
          { value: "orta", label: "Orta" },
          { value: "buyuk", label: "Büyük" },
        ],
        def: LBS.arenaSize,
      },
      { key: "cameraMode", label: "Kamera", type: "select", options: [{ value: "sinematik", label: "Sinematik (takip + yakınlaşma)" }, { value: "genis", label: "Geniş (sabit tepe açısı)" }], def: LBS.camera.mode },
      { key: "arms", label: "Dönen kollar", type: "bool", def: true, advanced: true },
      { key: "hammers", label: "Sallanan çekiçler", type: "bool", def: true, advanced: true },
      { key: "ice", label: "Kaygan (buz) zeminler", type: "bool", def: true, advanced: true },
      { key: "tilt", label: "Eğilen arena", type: "bool", def: true, advanced: true },
      { key: "holes", label: "Başlangıç boşlukları", type: "bool", def: true, advanced: true },
      { key: "gravity", label: "Yer çekimi", type: "number", min: 9.81, max: 30, step: 0.5, def: LBS.physics.gravity, advanced: true, hint: "Gerçek değer 9.81; yüksek değer hareketi hızlandırır." },
      { key: "restitution", label: "Sekme (esneklik)", type: "number", min: 0.1, max: 0.8, step: 0.05, def: LBS.physics.restitution, advanced: true },
      { key: "friction", label: "Sürtünme", type: "number", min: 0.05, max: 1, step: 0.05, def: LBS.physics.friction, advanced: true },
      { key: "shake", label: "Çarpışma sarsıntısı", type: "bool", def: true, advanced: true },
      { key: "musicVolume", label: "Gerilim müziği", type: "number", min: 0, max: 1, step: 0.05, def: LBS.audio.music, advanced: true },
      { key: "sfxVolume", label: "Ses efektleri", type: "number", min: 0, max: 1.5, step: 0.05, def: LBS.audio.master, advanced: true },
    ],
  },
  {
    id: "durability-lab",
    title: "Fizik Dayanıklılık Testleri",
    status: "ready",
    description:
      "Aynı sıcak cisim (varsayılan 10 kg, 1000 °C demir top) farklı malzemelerin üzerine bırakılır. Sonuç ısı iletimi + plaka mekaniği modelinden hesaplanır; önceden belirlenmez.",
    fields: [
      { key: "seed", label: "Seed", type: "seed", def: "", hint: "Seed yalnızca görsel rastgeleliği (çatlak deseni, duman) değiştirir; sonuçlar fizik parametrelerinden hesaplanır." },
      ...durabilityFields(),
    ],
  },
  { id: "colored-balls", title: "Renkli Toplar", status: "planned", description: "Renk gruplarının yarışı.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "team-logo", title: "Takım ve Logo Yarışı", status: "planned", description: "Özel takım ve logo ile yarış.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "elimination", title: "Eleme Yarışı", status: "planned", description: "Son top kalana kadar eleme.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "spiral-tower", title: "Spiral Kule Yarışı", status: "planned", description: "Kuleden inen yarış.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "domino", title: "Domino Zinciri", status: "planned", description: "Zincirleme reaksiyon.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "geometry-loop", title: "Geometrik Döngüler", status: "planned", description: "Sonsuz döngü animasyonları.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "one-vs-thousand", title: "1 vs 1000", status: "planned", description: "Tek nesneye karşı binlerce nesne.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "destruction", title: "Ezilme ve Parçalanma", status: "planned", description: "Çarpışma ve parçalanma.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "fluid", title: "Renkli Sıvı", status: "planned", description: "Akışkan simülasyonu.", fields: [], note: "Henüz geliştirilmedi." },
  { id: "kinetic", title: "Mekanik ve Kinetik", status: "planned", description: "Tatmin edici mekanizmalar.", fields: [], note: "Henüz geliştirilmedi." },
];

export const readySims = () => SIMS.filter((s) => s.status === "ready");

export const simById = (id: string) => {
  const s = SIMS.find((x) => x.id === id);
  if (!s) throw new Error(`Bilinmeyen simülasyon türü: ${id}`);
  if (s.status !== "ready") throw new Error(`${s.title} henüz hazır değil.`);
  return s;
};

export const defaultSettings = (simId: string): Record<string, unknown> => {
  const s = simById(simId);
  const out: Record<string, unknown> = {};
  for (const f of s.fields) out[f.key] = f.def;
  return out;
};

/** Ayarlari dogrular; hata varsa Turkce mesaj firlatir. Temiz kopya dondurur. */
export const validateSettings = (simId: string, input: Record<string, unknown>, opts: { requireSeed: boolean }) => {
  const s = simById(simId);
  const out: Record<string, unknown> = { ...defaultSettings(simId), ...input };
  for (const f of s.fields) {
    const v = out[f.key];
    if (f.type === "seed") {
      const seed = String(v ?? "").trim();
      if (!seed) {
        if (opts.requireSeed) throw new Error("Seed boş olamaz. Rastgele seed üretebilirsin.");
        continue;
      }
      if (!/^[A-Za-z0-9._-]{1,40}$/.test(seed)) throw new Error(`Seed yalnızca harf, rakam, nokta, alt çizgi ve tire içerebilir: "${seed}"`);
      out[f.key] = seed;
    } else if (f.type === "int" || f.type === "number") {
      const n = Number(v);
      if (!Number.isFinite(n) || n < f.min || n > f.max) throw new Error(`${f.label} ${f.min}–${f.max} aralığında olmalı.`);
      out[f.key] = f.type === "int" ? Math.round(n) : n;
    } else if (f.type === "select") {
      const ok = f.options.some((o) => o.value === v);
      if (!ok) throw new Error(`${f.label} için geçersiz değer.`);
    } else if (f.type === "bool") {
      out[f.key] = !!v;
    } else if (f.type === "json") {
      const txt = typeof v === "string" ? v.trim() || "{}" : JSON.stringify(v ?? {});
      let parsed: unknown;
      try {
        parsed = JSON.parse(txt);
      } catch {
        throw new Error(`${f.label}: geçerli bir JSON değil.`);
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${f.label}: bir nesne olmalı ({ ... }).`);
      out[f.key] = txt;
    }
  }
  if (simId === "durability-lab") {
    // asil fizik dogrulamasi (ergime, bardak capi, ozellik araliklari) uretim sirasinda da yapilir
    validateDurability(buildConfig(simId, out)["durability-lab"] as DurabilityConfig);
  }
  if (simId === "marble-race" && out.palette !== "auto" && !(String(out.palette) in PALETTES)) throw new Error("Geçersiz renk paleti.");
  if (simId === "last-ball-standing" && Number(out.ballCount) % Number(out.teams) !== 0) {
    const t = Number(out.teams);
    const lo = Math.floor(Number(out.ballCount) / t) * t;
    throw new Error(`Adil takımlar için top sayısı takım sayısına tam bölünmeli (örnek: ${Math.max(t, lo)} veya ${lo + t}).`);
  }
  return out;
};

/** Ayarlardan produce.ts icin config nesnesi uretir. */
export const buildConfig = (simId: string, s: Record<string, unknown>) => {
  if (simId === "durability-lab") {
    const [w, h] = String(s.resolution ?? "1080x1920").split("x").map(Number);
    const n = Number(s.materialCount ?? DL.materials.length);
    const materials = Array.from({ length: n }, (_, i) => ({ id: String(s[`mat${i + 1}`]), thicknessMm: Number(s[`mat${i + 1}Mm`]), sizeCm: 0 }));
    const ov = typeof s.overrides === "string" ? JSON.parse(s.overrides.trim() || "{}") : (s.overrides ?? {});
    const cfg: DurabilityConfig = {
      object: { shape: String(s.objShape) as DurabilityConfig["object"]["shape"], material: String(s.objMaterial), massKg: Number(s.massKg), temperatureC: Number(s.temperatureC), dropHeightCm: Number(s.dropHeightCm) },
      materials,
      overrides: ov,
      support: { type: String(s.supportType), innerDiameterCm: Number(s.supportDiameterCm), heightCm: Number(s.supportHeightCm) },
      test: {
        maxSeconds: Number(s.maxSeconds),
        videoSecondsPerTest: Number(s.videoSecondsPerTest),
        slowMotionRate: Number(s.slowMotionRate),
        maxCompression: Number(s.maxCompression),
        ambientC: Number(s.ambientC),
      },
      camera: { style: String(s.cameraStyle) === "sabit" ? "sabit" : "sinematik", shake: !!s.shake },
      theme: String(s.theme),
      audio: { master: Number(s.sfxVolume), ambience: Number(s.ambienceVolume) },
    };
    return { video: { width: w, height: h, fps: Number(s.fps) }, "durability-lab": cfg };
  }
  if (simId === "last-ball-standing") {
    return {
      video: { targetDuration: Number(s.duration) },
      "last-ball-standing": {
        ballCount: Number(s.ballCount),
        teams: Number(s.teams),
        colorSet: String(s.colorSet),
        theme: String(s.theme),
        difficulty: String(s.difficulty),
        arenaSize: String(s.arenaSize),
        obstacles: { arms: !!s.arms, hammers: !!s.hammers, ice: !!s.ice, tilt: !!s.tilt, holes: !!s.holes },
        physics: { gravity: Number(s.gravity), restitution: Number(s.restitution), friction: Number(s.friction) },
        camera: { mode: String(s.cameraMode), shake: !!s.shake },
        audio: { music: Number(s.musicVolume), master: Number(s.sfxVolume) },
      },
    };
  }
  if (simId !== "marble-race") throw new Error("desteklenmeyen tur");
  const gala = String(s.style ?? "klasik") === "gala";
  const world = resolveWorld(String(s.world ?? "studyo"), String(s.seed ?? ""));
  const preset = WORLD_PRESETS[world];
  const palette = String(s.palette) !== "auto" ? String(s.palette) : world !== "studyo" ? preset.palette : gala ? "gala" : "auto";
  return {
    video: { targetDuration: Number(s.duration) },
    "marble-race": {
      marbleCount: Number(s.marbleCount),
      palette,
      world,
      presentation: gala ? { style: "gala", intro: 2.4, focus: String(s.focus ?? "") } : { style: "klasik", intro: 0, focus: String(s.focus ?? "") },
      track: { lengthScale: Number(s.lengthScale ?? 1), ...(preset.track ?? {}) },
      physics: { gravity: Number(s.gravity ?? DEFAULT_CONFIG.physics.gravity) },
      camera: { distanceScale: Number(s.cameraDistance ?? DEFAULT_CONFIG.camera.distanceScale), shake: !!(s.shake ?? true) },
      audio: { music: Number(s.musicVolume ?? DEFAULT_CONFIG.audio.music), master: Number(s.sfxVolume ?? DEFAULT_CONFIG.audio.master) },
    },
  };
};

/** Dunya hazir ayarlari: palet ve engel karisimi (fizik kurallari her dunyada aynidir). */
const WORLD_PRESETS: Record<"studyo" | "sehir" | "kanyon", { palette: string; track?: { required: string[]; weights: Record<string, number> } }> = {
  studyo: { palette: "gala" },
  sehir: {
    palette: "neon",
    track: {
      required: ["bumpers", "stairs", "funnel", "spiral", "spinners"],
      weights: { bumpers: 1.6, stairs: 1.4, spinners: 1.2, hammers: 0.8, pegDrop: 0.6, platforms: 0.6, tunnel: 0.8, jump: 1 },
    },
  },
  kanyon: {
    palette: "kanyon",
    track: {
      required: ["stairs", "jump", "hammers", "funnel", "pegDrop"],
      weights: { stairs: 1.5, jump: 1.4, hammers: 1.2, tunnel: 1, platforms: 1, bumpers: 0.8, spiral: 0.8 },
    },
  },
};

const resolveWorld = (w: string, seed: string): "studyo" | "sehir" | "kanyon" => {
  if (w === "sehir" || w === "kanyon" || w === "studyo") return w;
  // rastgele: seed'e bagli, ayni seed ayni dunyayi verir
  const h = [...seed].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return (["sehir", "kanyon", "studyo"] as const)[h % 3];
};

export const slugify =(s: string) => s.toLowerCase().replace(/[^a-z0-9-_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");

export const QUALITY_LABELS: Record<string, string> = { taslak: "Taslak (hızlı)", standart: "Standart", yuksek: "Yüksek kalite" };

export const SEGMENT_LABELS = SEGMENT_TYPES;
export const COUNTRY_COUNT = COUNTRIES.length;
