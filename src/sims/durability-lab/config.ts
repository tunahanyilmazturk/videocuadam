/**
 * Fizik Dayaniklilik Testleri – yapilandirma.
 *
 * Tum testler AYNI cisim (kutle, sicaklik, sekil), AYNI birakma yuksekligi ve
 * AYNI destek ile yapilir; yalnizca test malzemesi degisir. Sonuclar seed'e
 * bagli degildir: fizik parametrelerinden hesaplanir. Seed yalnizca gorsel
 * rastgelelik (catlak desenleri, duman parcaciklari) icin kullanilir.
 */
import { OBJECT_MATERIALS, SHEET_MATERIALS, type SheetMaterial, SUPPORT_MATERIALS } from "./materials";

export type ObjectShape = "kure" | "silindir" | "kup";

export type MaterialSlot = {
  /** kutuphane anahtari (SHEET_MATERIALS) */
  id: string;
  /** mm; 0 = kutuphane varsayilani */
  thicknessMm: number;
  /** levha kenar uzunlugu (cm); 0 = otomatik (bardak + 4 cm) */
  sizeCm: number;
};

export type LabTheme = { id: string; name: string; background: string; wall: string; bench: string; accent: string; key: string; rim: string };

export const LAB_THEMES: Record<string, LabTheme> = {
  karanlik: { id: "karanlik", name: "Karanlık laboratuvar", background: "#07080a", wall: "#0d0f12", bench: "#121417", accent: "#ff8a3d", key: "#fff1e2", rim: "#6f8cff" },
  grafit: { id: "grafit", name: "Grafit (soğuk mavi)", background: "#06080c", wall: "#0b1016", bench: "#10151b", accent: "#5cc8ff", key: "#e8f2ff", rim: "#4f7dff" },
  bakir: { id: "bakir", name: "Sıcak bakır", background: "#0a0806", wall: "#120e0b", bench: "#16120f", accent: "#ffb15c", key: "#ffe8cc", rim: "#ff7a45" },
};

export type DurabilityConfig = {
  object: {
    shape: ObjectShape;
    material: keyof typeof OBJECT_MATERIALS | string;
    massKg: number;
    temperatureC: number;
    /** cismin alt yuzeyi ile levha arasindaki birakma yuksekligi (cm) */
    dropHeightCm: number;
  };
  materials: MaterialSlot[];
  /** kutuphane uzerine yazilan ozellikler: { kagit: { sigmaU: 30e6 }, ... } */
  overrides: Record<string, Partial<SheetMaterial>>;
  support: {
    type: keyof typeof SUPPORT_MATERIALS | string;
    /** ic cap (cm); 0 = otomatik (cismin sigabilecegi en kucuk standart cap, en az 15 cm) */
    innerDiameterCm: number;
    heightCm: number;
  };
  test: {
    /** her malzeme icin hesaplanan en uzun sure (simulasyon saniyesi) */
    maxSeconds: number;
    /** her testin video suresi (sn) */
    videoSecondsPerTest: number;
    /** temas ani agir cekim orani */
    slowMotionRate: number;
    /** en yuksek zaman sikistirma (x) */
    maxCompression: number;
    ambientC: number;
  };
  camera: { style: "sinematik" | "sabit"; shake: boolean };
  theme: string;
  audio: { master: number; ambience: number };
};

export const DEFAULT_CONFIG: DurabilityConfig = {
  object: { shape: "kure", material: "demir", massKg: 10, temperatureC: 1000, dropHeightCm: 0.2 },
  materials: [
    { id: "kagit", thicknessMm: 0.1, sizeCm: 0 },
    { id: "folyo", thicknessMm: 0.02, sizeCm: 0 },
    { id: "polikarbonat", thicknessMm: 2, sizeCm: 0 },
    { id: "kontrplak", thicknessMm: 5, sizeCm: 0 },
    { id: "aluminyum", thicknessMm: 3, sizeCm: 0 },
    { id: "seramik", thicknessMm: 10, sizeCm: 0 },
  ],
  overrides: {},
  support: { type: "cam-bardak", innerDiameterCm: 0, heightCm: 16 },
  test: { maxSeconds: 60, videoSecondsPerTest: 6.2, slowMotionRate: 0.25, maxCompression: 40, ambientC: 22 },
  camera: { style: "sinematik", shake: true },
  theme: "karanlik",
  audio: { master: 1, ambience: 0.35 },
};

// ------------------------------------------------------------------ cozumleme

export type ResolvedObject = {
  shape: ObjectShape;
  materialId: string;
  mass: number;
  T0: number;
  /** egrilik yaricapi (kure) */
  R: number;
  /** duz tabanli cisimlerde taban yaricapi (esdeger daire) */
  flatR: number;
  /** yatay en genis yari genislik */
  halfWidth: number;
  height: number;
  area: number;
  /** gorsel: kup kenari / silindir cap-yukseklik */
  size: number;
};

export const resolveObject = (cfg: DurabilityConfig): ResolvedObject => {
  const mat = OBJECT_MATERIALS[cfg.object.material];
  if (!mat) throw new Error(`Bilinmeyen cisim malzemesi: ${cfg.object.material}`);
  const V = cfg.object.massKg / mat.rho;
  const base = { shape: cfg.object.shape, materialId: mat.id, mass: cfg.object.massKg, T0: cfg.object.temperatureC };
  if (cfg.object.shape === "kure") {
    const R = Math.cbrt((3 * V) / (4 * Math.PI));
    return { ...base, R, flatR: 0, halfWidth: R, height: 2 * R, area: 4 * Math.PI * R * R, size: 2 * R };
  }
  if (cfg.object.shape === "silindir") {
    // cap = yukseklik
    const d = Math.cbrt((4 * V) / Math.PI);
    return { ...base, R: Infinity, flatR: d / 2, halfWidth: d / 2, height: d, area: Math.PI * d * d * 1.5, size: d };
  }
  const a = Math.cbrt(V);
  return { ...base, R: Infinity, flatR: a / Math.sqrt(Math.PI), halfWidth: (a / 2) * Math.SQRT2, height: a, area: 6 * a * a, size: a };
};

export type ResolvedSupport = {
  type: string;
  innerR: number;
  wall: number;
  height: number;
  bottom: number;
};

export const resolveSupport = (cfg: DurabilityConfig, obj: ResolvedObject): ResolvedSupport => {
  if (!SUPPORT_MATERIALS[cfg.support.type]) throw new Error(`Bilinmeyen destek turu: ${cfg.support.type}`);
  const need = obj.halfWidth * 1.1;
  const innerR = cfg.support.innerDiameterCm > 0 ? cfg.support.innerDiameterCm / 200 : Math.max(0.075, Math.ceil(need * 200) / 200);
  const steel = cfg.support.type === "celik-halka";
  return { type: cfg.support.type, innerR, wall: steel ? 0.006 : 0.004, height: cfg.support.heightCm / 100, bottom: steel ? 0 : 0.008 };
};

export const resolveSheet = (cfg: DurabilityConfig, slot: MaterialSlot, sup: ResolvedSupport) => {
  const base = SHEET_MATERIALS[slot.id];
  if (!base) throw new Error(`Bilinmeyen malzeme: ${slot.id}`);
  const ov = cfg.overrides?.[slot.id] ?? {};
  const mat: SheetMaterial = { ...base, ...ov, visual: { ...base.visual, ...(ov.visual ?? {}) } };
  const t = (slot.thicknessMm > 0 ? slot.thicknessMm : base.defaultThicknessMm) / 1000;
  const side = slot.sizeCm > 0 ? slot.sizeCm / 100 : 2 * (sup.innerR + sup.wall) + 0.04;
  return { mat, t, half: side / 2, overridden: Object.keys(ov) };
};

export const validateConfig = (cfg: DurabilityConfig) => {
  const o = cfg.object;
  const mat = OBJECT_MATERIALS[o.material];
  if (!mat) throw new Error(`Bilinmeyen cisim malzemesi: ${o.material}`);
  if (!(o.massKg >= 0.5 && o.massKg <= 50)) throw new Error("Cisim kütlesi 0.5–50 kg aralığında olmalı.");
  if (!(o.temperatureC >= 20 && o.temperatureC <= mat.meltC - 50))
    throw new Error(`${mat.name} için sıcaklık 20–${mat.meltC - 50} °C aralığında olmalı (ergime ${mat.meltC} °C).`);
  if (!(o.dropHeightCm >= 0 && o.dropHeightCm <= 50)) throw new Error("Bırakma yüksekliği 0–50 cm aralığında olmalı.");
  if (!cfg.materials.length || cfg.materials.length > 6) throw new Error("Malzeme sayısı 1–6 olmalı.");
  for (const s of cfg.materials) {
    if (!SHEET_MATERIALS[s.id]) throw new Error(`Bilinmeyen malzeme: ${s.id}. Mevcut: ${Object.keys(SHEET_MATERIALS).join(", ")}`);
    if (s.thicknessMm < 0 || s.thicknessMm > 30) throw new Error("Malzeme kalınlığı 0.01–30 mm aralığında olmalı.");
  }
  const obj = resolveObject(cfg);
  const sup = resolveSupport(cfg, obj);
  if (obj.halfWidth >= sup.innerR) throw new Error(`Cisim (${(obj.halfWidth * 200).toFixed(1)} cm) bardak ağzından (${(sup.innerR * 200).toFixed(1)} cm) geniş. İç çapı büyütün veya 0 (otomatik) bırakın.`);
  if (sup.height < obj.height * 0.6 || sup.height > 0.4) throw new Error("Bardak yüksekliği cisme göre çok kısa ya da 40 cm'den uzun.");
  for (const [k, v] of Object.entries(cfg.overrides ?? {})) {
    if (!SHEET_MATERIALS[k]) throw new Error(`Özellik düzenlemesinde bilinmeyen malzeme: ${k}`);
    for (const [p, x] of Object.entries(v)) {
      if (p === "visual" || p === "name" || p === "short") continue;
      if (typeof x === "number" && !(Number.isFinite(x) && x >= 0)) throw new Error(`${k}.${p} geçersiz.`);
    }
  }
  const t = cfg.test;
  if (!(t.maxSeconds >= 5 && t.maxSeconds <= 600)) throw new Error("Test süresi 5–600 sn olmalı.");
  if (!(t.videoSecondsPerTest >= 4 && t.videoSecondsPerTest <= 10)) throw new Error("Test başına video süresi 4–10 sn olmalı.");
  if (!LAB_THEMES[cfg.theme]) throw new Error(`Bilinmeyen tema: ${cfg.theme}`);
};
