/**
 * Malzeme kutuphanesi (Fizik Dayaniklilik Testleri).
 *
 * Degerler TIPIK oda sicakligi degerleridir; uretici, kalite ve olcum
 * yontemine gore degisir. Her girdi kaynagini ve guven notunu tasir. Yeni
 * malzeme eklemek icin SHEET_MATERIALS'a bir giris eklemek yeterlidir
 * (panel listesi ve cozucu otomatik kullanir).
 *
 * Birimler: SI (kg, m, s, K / °C, Pa). Tablolar [sicaklik °C, carpan] ciftleri.
 */

export type Table = [number, number][];

/** Tablo uzerinde dogrusal ara deger (uclarda sabit). */
export const lerpTable = (tb: Table, x: number): number => {
  if (x <= tb[0][0]) return tb[0][1];
  for (let i = 1; i < tb.length; i++) {
    if (x <= tb[i][0]) {
      const [x0, y0] = tb[i - 1];
      const [x1, y1] = tb[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1);
    }
  }
  return tb[tb.length - 1][1];
};

/** Mekanik davranis sinifi: cozucude hangi hasar modelinin kullanilacagini belirler. */
export type MechKind =
  | "membran" // ince, egilme rijitligi ihmal edilebilir; yirtilma (kagit, folyo)
  | "sunek" // plastik akma + buyuk sehim + kopma uzamasi (metal levha, polikarbonat)
  | "gevrek" // dogrusal elastik, egilme gerilmesi > kirilma dayanimi -> kirilma (seramik)
  | "ahsap"; // gevrek egilme kirilmasi + kömürlesme ile etkin kalinlik kaybi

export type SheetMaterial = {
  id: string;
  name: string;
  /** kisa etiket (HUD) */
  short: string;
  category: "kagit" | "folyo" | "polimer" | "ahsap" | "metal" | "seramik";
  defaultThicknessMm: number;
  // ---- isil
  rho: number; // kg/m3
  c: number; // J/(kg K)
  k: number; // W/(m K)
  emissivity: number;
  // ---- mekanik
  mech: MechKind;
  E: number; // Pa
  nu: number;
  /** akma dayanimi (sunek) ya da cekme dayanimi (membran) [Pa] */
  sigmaY: number;
  /** cekme / egilme (MOR) dayanimi [Pa] */
  sigmaU: number;
  /** kopma uzamasi (-) */
  epsF: number;
  /** isil genlesme katsayisi 1/K (isil gerilme hesabi icin) */
  alpha: number;
  /** temas ezilme dayanimi [Pa] (yumusak malzemelerde temas yaricapi icin) */
  crushStrength: number;
  /** kalinlik yonundeki elastisite modulu (ahsap gibi anizotrop malzemeler) */
  Eperp?: number;
  /** dayanim carpani (sicakliga bagli) */
  strengthVsT: Table;
  /** elastisite modulu carpani (sicakliga bagli) */
  modulusVsT: Table;
  /** kopma uzamasi (sicakliga bagli, mutlak deger); yoksa epsF sabit */
  epsFVsT?: Table;
  // ---- isil bozunma / faz degisimi (°C)
  /** duman (piroliz) baslangici */
  smokeC?: number;
  /** kömürlesme sicakligi: bu sicakligi gecen katman tasiyicilik kaybeder */
  charC?: number;
  /** yanma (alev) baslangici: oksijene acik yuzeyde */
  ignitionC?: number;
  /** alevli yanmada bir halkanin tukenme suresi (s) */
  burnTime?: number;
  /** alevin komsu bolgeye ilettigi isi akisi (W/m2) */
  flameFlux?: number;
  /** nem (kutle orani); 100 °C'de buharlasma isisi (2.26 MJ/kg) olarak sogurulur */
  moisture?: number;
  /** piroliz / bozunma isisi (J/kg): kömurlesme ya da bozunma sicakliginda sogurulur */
  pyrolysisHeat?: number;
  /** kömür tabakasinin isil iletkenlik carpani */
  charKFactor?: number;
  /** oksijene acik yuzeyin tutusma sicakliginin ustunde kalmasi gereken sure (s) */
  ignitionDelay?: number;
  /** bozunma ile malzeme kaybi (polimer) */
  decompositionC?: number;
  /** yumusama (camsi gecis) */
  softeningC?: number;
  /** solidus / ergime baslangici */
  meltC?: number;
  /** likidus: malzeme akar, delik olusur */
  liquidC?: number;
  // ---- gorsel
  visual: { base: string; kind: "kagit" | "folyo" | "polikarbonat" | "kontrplak" | "aluminyum" | "seramik"; metal: number; rough: number; transmission?: number };
  sources: string[];
  notes: string;
};

export const SHEET_MATERIALS: Record<string, SheetMaterial> = {
  kagit: {
    id: "kagit",
    name: "Kağıt",
    short: "KAĞIT",
    category: "kagit",
    defaultThicknessMm: 0.1,
    rho: 800,
    c: 1340,
    k: 0.05,
    emissivity: 0.9,
    mech: "membran",
    E: 3e9,
    nu: 0.3,
    sigmaY: 30e6,
    sigmaU: 35e6,
    epsF: 0.02,
    alpha: 5e-6,
    crushStrength: 5e6,
    strengthVsT: [
      [20, 1],
      [150, 0.9],
      [200, 0.7],
      [250, 0.35],
      [300, 0.08],
      [350, 0],
    ],
    modulusVsT: [
      [20, 1],
      [200, 0.7],
      [300, 0.2],
      [350, 0.05],
    ],
    smokeC: 200,
    charC: 280,
    ignitionC: 233,
    ignitionDelay: 0.4,
    moisture: 0.05,
    pyrolysisHeat: 0.3e6,
    burnTime: 0.7,
    flameFlux: 30e3,
    visual: { base: "#f1efe8", kind: "kagit", metal: 0, rough: 0.9 },
    sources: [
      "Engineering ToolBox – thermal conductivity / specific heat of paper (k≈0.05 W/mK, c≈1.34 kJ/kgK)",
      "Kendiliğinden tutuşma: yaygın değer 233 °C (451 °F); yayınlanan aralık ≈218–246 °C, kağıt türüne bağlı",
      "Ofis kağıdı çekme dayanımı ~30–40 MPa, kopma uzaması %1.5–3 (tipik)",
    ],
    notes: "Lif yönü, nem ve gramaj dayanımı büyük ölçüde değiştirir. Piroliz ısısı (~0.3 MJ/kg) yaklaşık değerdir.",
  },
  folyo: {
    id: "folyo",
    name: "Alüminyum folyo",
    short: "AL FOLYO",
    category: "folyo",
    defaultThicknessMm: 0.02,
    rho: 2710,
    c: 900,
    k: 230,
    emissivity: 0.05,
    mech: "membran",
    E: 69e9,
    nu: 0.33,
    sigmaY: 40e6,
    sigmaU: 90e6,
    epsF: 0.03,
    alpha: 23.6e-6,
    crushStrength: 60e6,
    strengthVsT: [
      [20, 1],
      [100, 0.95],
      [200, 0.75],
      [300, 0.45],
      [400, 0.25],
      [500, 0.12],
      [600, 0.04],
      [645, 0],
    ],
    modulusVsT: [
      [20, 1],
      [300, 0.85],
      [500, 0.7],
      [645, 0.5],
    ],
    meltC: 645,
    liquidC: 657,
    visual: { base: "#d4d7db", kind: "folyo", metal: 1, rough: 0.28 },
    sources: [
      "8011-O / 1235-O folyo: yoğunluk 2.71 g/cm³, ergime aralığı ≈645–657 °C (üretici veri sayfaları)",
      "Parlak alüminyum yayıcılığı ≈0.03–0.09 (Engineering ToolBox – emissivity)",
      "İnce folyo çekme dayanımı ~60–110 MPa, uzama %1–4 (kalınlığa bağlı)",
    ],
    notes: "Yüksek sıcaklık dayanım çarpanları O temper alüminyum için yaklaşık değerlerdir.",
  },
  polikarbonat: {
    id: "polikarbonat",
    name: "Plastik levha (PC)",
    short: "PLASTİK",
    category: "polimer",
    defaultThicknessMm: 2,
    rho: 1200,
    c: 1250,
    k: 0.2,
    emissivity: 0.9,
    mech: "sunek",
    E: 2.3e9,
    nu: 0.37,
    sigmaY: 62e6,
    sigmaU: 65e6,
    epsF: 0.8,
    alpha: 65e-6,
    crushStrength: 80e6,
    strengthVsT: [
      [20, 1],
      [80, 0.8],
      [120, 0.55],
      [140, 0.3],
      [147, 0.12],
      [170, 0.03],
      [250, 0.01],
      [350, 0.004],
      [450, 0],
    ],
    modulusVsT: [
      [20, 1],
      [120, 0.8],
      [147, 0.2],
      [170, 0.005],
      [300, 0.002],
    ],
    epsFVsT: [
      [20, 0.8],
      [147, 1.2],
      [250, 0.9],
      [350, 0.4],
    ],
    smokeC: 330,
    charC: 450,
    decompositionC: 450,
    softeningC: 147,
    ignitionC: 580,
    ignitionDelay: 3,
    pyrolysisHeat: 0.5e6,
    burnTime: 4,
    flameFlux: 15e3,
    visual: { base: "#cfe3ee", kind: "polikarbonat", metal: 0, rough: 0.06, transmission: 0.85 },
    sources: [
      "Polikarbonat camsı geçiş ≈147 °C (NETZSCH DSC; Wikipedia: Polycarbonate)",
      "k≈0.19–0.22 W/mK, c≈1.2–1.3 kJ/kgK, ρ≈1.20–1.22 g/cm³ (NETZSCH, Wikipedia)",
      "Akma dayanımı ~60–65 MPa, E≈2.2–2.4 GPa (tipik ticari PC)",
    ],
    notes: "Tg üstünde viskoelastik akma (sünme) zamana bağlıdır; burada sıcaklığa bağlı akma dayanımıyla yaklaşık olarak temsil edilir. Bozunma ısısı (~0.5 MJ/kg) yaklaşıktır.",
  },
  kontrplak: {
    id: "kontrplak",
    name: "Ahşap (huş kontrplak)",
    short: "AHŞAP",
    category: "ahsap",
    defaultThicknessMm: 5,
    rho: 680,
    c: 1600,
    k: 0.15,
    emissivity: 0.9,
    mech: "ahsap",
    E: 9e9,
    Eperp: 0.5e9,
    nu: 0.3,
    sigmaY: 70e6,
    sigmaU: 70e6,
    epsF: 0.012,
    alpha: 5e-6,
    crushStrength: 8e6,
    // EN 1995-1-2 Ek B: cekme dayanimi 100 °C'de %65, 300 °C'de 0
    strengthVsT: [
      [20, 1],
      [100, 0.65],
      [300, 0],
    ],
    modulusVsT: [
      [20, 1],
      [100, 0.5],
      [300, 0],
    ],
    smokeC: 250,
    charC: 300,
    ignitionC: 350,
    ignitionDelay: 2,
    moisture: 0.08,
    pyrolysisHeat: 0.3e6,
    charKFactor: 0.6,
    burnTime: 0,
    flameFlux: 20e3,
    visual: { base: "#c99f6e", kind: "kontrplak", metal: 0, rough: 0.7 },
    sources: [
      "Kömür hattı ≈300 °C izotermi; sıcaklığa bağlı dayanım azalması EN 1995-1-2 Ek B",
      "USDA FPL Wood Handbook (FPL-GTR-282): ahşap ısıl özellikleri (k≈0.12–0.16 W/mK)",
      "Huş kontrplak eğilme dayanımı: karakteristik ≈50 MPa, ortalama ≈70 MPa varsayıldı",
      "Kontrplak kömürleşme hızı β0≈1.0 mm/dk (EN 1995-1-2 tablo değeri; doğrulanmadı, yalnız karşılaştırma için)",
    ],
    notes: "Kömür derinliği 300 °C izoterminden hesaplanır (yangın deneyi kömürleşme hızı kullanılmaz). Nem %8, piroliz ısısı ~0.3 MJ/kg ve kömür iletkenliği (×0.6) yaklaşık değerlerdir.",
  },
  aluminyum: {
    id: "aluminyum",
    name: "Alüminyum levha (5052)",
    short: "AL LEVHA",
    category: "metal",
    defaultThicknessMm: 3,
    rho: 2680,
    c: 900,
    k: 138,
    emissivity: 0.1,
    mech: "sunek",
    E: 70.3e9,
    nu: 0.33,
    sigmaY: 193e6,
    sigmaU: 228e6,
    epsF: 0.12,
    alpha: 23.8e-6,
    crushStrength: 200e6,
    strengthVsT: [
      [20, 1],
      [100, 0.98],
      [150, 0.86],
      [205, 0.6],
      [260, 0.28],
      [315, 0.16],
      [370, 0.1],
      [425, 0.065],
      [480, 0.04],
      [540, 0.02],
      [607, 0],
    ],
    modulusVsT: [
      [20, 1],
      [200, 0.9],
      [400, 0.75],
      [607, 0.55],
    ],
    epsFVsT: [
      [20, 0.12],
      [300, 0.3],
      [500, 0.45],
      [590, 0.2],
      [607, 0],
    ],
    meltC: 607,
    liquidC: 649,
    visual: { base: "#b9bec4", kind: "aluminyum", metal: 1, rough: 0.34 },
    sources: [
      "5052-H32: σy≈180–193 MPa, k≈138 W/mK, solidus ≈607 °C, likidus ≈649 °C (Protolabs, Gabrian, MakeItFrom veri sayfaları)",
      "Yüksek sıcaklıkta akma dayanımı azalması: ASM / Kaufman 'Properties of Aluminum Alloys' tipik eğrileri (yaklaşık)",
    ],
    notes: "Kısa süreli yüksek sıcaklık değerleri yaklaşıktır; sünme ihmal edildi.",
  },
  seramik: {
    id: "seramik",
    name: "Seramik (porselen karo)",
    short: "SERAMİK",
    category: "seramik",
    defaultThicknessMm: 10,
    rho: 2400,
    c: 850,
    k: 1.3,
    emissivity: 0.9,
    mech: "gevrek",
    E: 65e9,
    nu: 0.22,
    sigmaY: 45e6,
    sigmaU: 45e6,
    epsF: 0.0007,
    alpha: 6.5e-6,
    crushStrength: 2e9,
    strengthVsT: [
      [20, 1],
      [800, 1],
    ],
    modulusVsT: [
      [20, 1],
      [800, 1],
    ],
    visual: { base: "#e6e2dc", kind: "seramik", metal: 0, rough: 0.22 },
    sources: [
      "ISO 13006 BIa (porselen): eğilme dayanımı (MOR, ISO 10545-4) ≥35 N/mm²; tipik ≈45 N/mm²",
      "Isıl genleşme ISO 10545-8 beyan değeri ≈6–7×10⁻⁶ /K",
    ],
    notes: "Gerçek çekme dayanımı MOR'dan düşüktür ve kusur dağılımına bağlıdır (Weibull); deterministik eşik kullanıldı.",
  },
};

// ------------------------------------------------------------------ test cismi
export type ObjectMaterial = {
  id: string;
  name: string;
  rho: number;
  /** ozgul isi (J/kgK), sicakliga bagli */
  cOf: (T: number) => number;
  kOf: (T: number) => number;
  emissivity: number;
  /** ergime (solidus) °C */
  meltC: number;
  sources: string[];
};

/** EN 1993-1-2 §3.4.1.2 karbon celigi ozgul isisi (Curie/donusum tepesi dahil). */
const steelC = (T: number) => {
  if (T < 600) return 425 + 0.773 * T - 1.69e-3 * T * T + 2.22e-6 * T * T * T;
  if (T < 735) return 666 + 13002 / (738 - T);
  if (T < 900) return 545 + 17820 / (T - 731);
  return 650;
};
const steelK = (T: number) => Math.max(27.3, 54 - 0.0333 * T);

export const OBJECT_MATERIALS: Record<string, ObjectMaterial> = {
  demir: {
    id: "demir",
    name: "Demir",
    rho: 7870,
    cOf: steelC,
    kOf: steelK,
    emissivity: 0.7,
    meltC: 1538,
    sources: [
      "Yoğunluk 7.87 g/cm³ (saf demir)",
      "Özgül ısı ve ısıl iletkenlik: EN 1993-1-2 karbon çeliği bağıntıları (demir için yaklaşık)",
      "Yayıcılık 0.7 (EN 1993-1-2; oksitli yüzey 0.7–0.9)",
    ],
  },
  celik: {
    id: "celik",
    name: "Çelik",
    rho: 7850,
    cOf: steelC,
    kOf: steelK,
    emissivity: 0.7,
    meltC: 1425,
    sources: ["EN 1993-1-2 §3.4.1 (c, λ, ε = 0.7)", "Karbon çeliği solidus ≈1425 °C"],
  },
  bakir: {
    id: "bakir",
    name: "Bakır",
    rho: 8960,
    cOf: (T) => 385 + 0.085 * Math.max(0, T - 20),
    kOf: (T) => Math.max(330, 400 - 0.07 * T),
    emissivity: 0.65,
    meltC: 1085,
    sources: ["Bakır ρ=8.96 g/cm³, ergime 1085 °C", "Oksitli bakır yayıcılığı ≈0.6–0.8"],
  },
  aluminyum: {
    id: "aluminyum",
    name: "Alüminyum",
    rho: 2700,
    cOf: (T) => 900 + 0.45 * Math.max(0, T - 20),
    kOf: () => 170,
    emissivity: 0.1,
    meltC: 582,
    sources: ["6061 alüminyum ρ=2.70 g/cm³, solidus ≈582 °C"],
  },
};

// ------------------------------------------------------------------ destek (bardak)
export type SupportMaterial = {
  id: string;
  name: string;
  rho: number;
  c: number;
  k: number;
  E: number;
  nu: number;
  alpha: number;
  /** pratik cekme dayanimi (yuzey kusurlu, tavlanmis) Pa; Infinity = kirilmaz */
  strength: number;
  emissivity: number;
  glass: boolean;
  tint: string;
  sources: string[];
};

export const SUPPORT_MATERIALS: Record<string, SupportMaterial> = {
  "cam-bardak": {
    id: "cam-bardak",
    name: "Cam bardak (soda-kireç)",
    rho: 2500,
    c: 840,
    k: 1.0,
    E: 72e9,
    nu: 0.22,
    alpha: 9e-6,
    strength: 40e6,
    emissivity: 0.92,
    glass: true,
    tint: "#e4f1ea",
    sources: [
      "Soda-kireç camı α≈8.8–9.0×10⁻⁶ /K (MakeItFrom), ani ısıl şok dayanımı ≈40–55 K",
      "Tavlanmış cam pratik çekme dayanımı ≈40 MPa (yüzey kusurlarına bağlı)",
    ],
  },
  "borosilikat-beher": {
    id: "borosilikat-beher",
    name: "Borosilikat beher (3.3)",
    rho: 2230,
    c: 830,
    k: 1.2,
    E: 64e9,
    nu: 0.2,
    alpha: 3.3e-6,
    strength: 40e6,
    emissivity: 0.92,
    glass: true,
    tint: "#eef6f8",
    sources: ["Borosilikat 3.3: α≈3.3×10⁻⁶ /K, ısıl şok dayanımı ≈170–180 K (Wikipedia: Borosilicate glass)"],
  },
  "celik-halka": {
    id: "celik-halka",
    name: "Paslanmaz çelik halka",
    rho: 7900,
    c: 500,
    k: 16,
    E: 193e9,
    nu: 0.29,
    alpha: 17e-6,
    strength: Infinity,
    emissivity: 0.35,
    glass: false,
    tint: "#9aa0a6",
    sources: ["AISI 304: ρ=7.9 g/cm³, k≈16 W/mK"],
  },
};

export const MATERIAL_LIMITS =
  "Değerler tipik literatür değerleridir; gerçek malzemeler üretici, nem, yön ve kusurlara göre farklılık gösterir. " +
  "Model; eksenel simetrik ısı iletimi, toplu (lumped) top sıcaklığı, plak/membran yaklaşık mekaniği ve eşik tabanlı hasar kriterleri kullanır. " +
  "Bu bir 3D fizik simülasyonudur, gerçek laboratuvar deneyi değildir.";
