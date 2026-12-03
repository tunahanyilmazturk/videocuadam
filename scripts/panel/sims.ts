/**
 * Simulasyon turu kaydi. Her tur kendi ayar semasini ve config esleyicisini
 * saglar; panel bu semaya gore formu dinamik olarak cizer. Yeni bir tur
 * eklemek icin buraya bir giris eklemek yeterlidir (panel kodu degismez).
 */
import { DEFAULT_CONFIG, PALETTES } from "../../src/sims/marble-race/config";
import { COUNTRIES } from "../../src/sims/marble-race/countries";
import { SEGMENT_TYPES } from "../../src/sims/marble-race/config";

export type Field =
  | { key: string; label: string; type: "int" | "number"; min: number; max: number; step?: number; def: number; hint?: string; advanced?: boolean }
  | { key: string; label: string; type: "select"; options: { value: string; label: string }[]; def: string; hint?: string; advanced?: boolean }
  | { key: string; label: string; type: "bool"; def: boolean; hint?: string; advanced?: boolean }
  | { key: string; label: string; type: "seed"; def: string; hint?: string };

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

export const SIMS: SimDef[] = [
  {
    id: "marble-race",
    title: "Ülkelerin Top Yarışı",
    status: "ready",
    description: "Farklı ülke bayraklı toplar engelli bir parkurda yarışır. Kazanan fizik motoruyla belirlenir.",
    fields: [
      { key: "seed", label: "Seed", type: "seed", def: "", hint: "Aynı seed her zaman aynı yarışı verir." },
      { key: "duration", label: "Video süresi (sn)", type: "int", min: 20, max: 60, def: 34 },
      { key: "marbleCount", label: "Yarışçı sayısı", type: "int", min: 2, max: 40, def: DEFAULT_CONFIG.marbleCount },
      { key: "palette", label: "Renk paleti", type: "select", options: paletteOptions, def: "auto" },
      { key: "lengthScale", label: "Parkur uzunluğu çarpanı", type: "number", min: 0.6, max: 1.5, step: 0.05, def: 1, advanced: true, hint: "Büyük değer daha uzun parkur demektir." },
      { key: "gravity", label: "Yer çekimi", type: "number", min: 9.81, max: 30, step: 0.5, def: DEFAULT_CONFIG.physics.gravity, advanced: true, hint: "Gerçek değer 9.81; daha yüksek değer bilyeleri hızlandırır." },
      { key: "cameraDistance", label: "Kamera uzaklığı", type: "number", min: 0.8, max: 2.2, step: 0.05, def: DEFAULT_CONFIG.camera.distanceScale, advanced: true },
      { key: "shake", label: "Çarpışma sarsıntısı", type: "bool", def: true, advanced: true },
      { key: "musicVolume", label: "Arka plan müziği", type: "number", min: 0, max: 1, step: 0.05, def: DEFAULT_CONFIG.audio.music, advanced: true },
      { key: "sfxVolume", label: "Ses efektleri", type: "number", min: 0, max: 1.5, step: 0.05, def: DEFAULT_CONFIG.audio.master, advanced: true },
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
    }
  }
  if (simId === "marble-race" && out.palette !== "auto" && !(String(out.palette) in PALETTES)) throw new Error("Geçersiz renk paleti.");
  return out;
};

/** Ayarlardan produce.ts icin config nesnesi uretir. */
export const buildConfig = (simId: string, s: Record<string, unknown>) => {
  if (simId !== "marble-race") throw new Error("desteklenmeyen tur");
  return {
    video: { targetDuration: Number(s.duration) },
    "marble-race": {
      marbleCount: Number(s.marbleCount),
      palette: String(s.palette),
      track: { lengthScale: Number(s.lengthScale ?? 1) },
      physics: { gravity: Number(s.gravity ?? DEFAULT_CONFIG.physics.gravity) },
      camera: { distanceScale: Number(s.cameraDistance ?? DEFAULT_CONFIG.camera.distanceScale), shake: !!(s.shake ?? true) },
      audio: { music: Number(s.musicVolume ?? DEFAULT_CONFIG.audio.music), master: Number(s.sfxVolume ?? DEFAULT_CONFIG.audio.master) },
    },
  };
};

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9-_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");

export const QUALITY_LABELS: Record<string, string> = { taslak: "Taslak (hızlı)", standart: "Standart", yuksek: "Yüksek kalite" };

export const SEGMENT_LABELS = SEGMENT_TYPES;
export const COUNTRY_COUNT = COUNTRIES.length;
