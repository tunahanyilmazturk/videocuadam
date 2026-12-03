/**
 * Uretim (Node) ve render (tarayici) arasindaki ortak veri bicimi.
 * Bu dosya tarayiciya da paketlenir: Node modulu ya da agir cozucu kodu ICERMEZ.
 * Onizleme ve final render ayni run.json + samples.bin dosyalarini okur.
 */

export const S = {
  t: 0,
  y: 1, // cismin alt noktasi: levha ust yuzeyinin altina inme (m); negatif = ustunde
  Tb: 2,
  w: 3, // levha merkez sehimi
  wp: 4, // kalici (plastik) sehim
  hole: 5, // isil delik yaricapi
  tear: 6, // yirtilma yaricapi (0 = yok)
  crack: 7, // gevrek kirilma (0/1)
  rc: 8, // temas yaricapi
  Tmax: 9, // ust yuzey en yuksek sicaklik
  smoke: 10,
  flame: 11,
  cupT: 12, // bardak agzi sicakligi
  cupState: 13, // 0 saglam, 1 catladi, 2 kirildi
  F: 14, // temas kuvveti (N)
  util: 15, // en yuksek kullanim orani (gerilme/dayanim)
  char: 16, // merkez kömür derinligi (m)
  cumSmoke: 17,
  cumFlame: 18,
  Tbot: 19, // alt yuzey en yuksek sicaklik
  sigTh: 20, // isil gerilme (MPa)
  cupWallT: 21,
} as const;
export const NS = 22;
/** kayitta radyal profil cozunurlugu (ust yuzey sicakligi + hasar) */
export const NR_OUT = 24;
export const STRIDE = NS + 2 * NR_OUT;
export const CAM_STRIDE = 7;

export type EventKind =
  | "birakma"
  | "temas"
  | "duman"
  | "tutusma"
  | "yumusama"
  | "komurlesme"
  | "akma"
  | "erime"
  | "catlak"
  | "yirtilma"
  | "delik"
  | "dusus"
  | "bardak-carpma"
  | "bardak-catlak"
  | "bardak-kirik"
  | "son";

export type SimEvent = { t: number; kind: EventKind; value?: number; note?: string };
export type ResultKind = "DAYANDI" | "DELİNDİ" | "KIRILDI" | "DEFORME OLDU";
export type CupKind = "SAĞLAM" | "ÇATLADI" | "KIRILDI";

export type StationRun = {
  index: number;
  materialId: string;
  name: string;
  short: string;
  category: string;
  mech: string;
  thicknessMm: number;
  sizeCm: number;
  half: number;
  t: number;
  visual: { base: string; kind: string; metal: number; rough: number; transmission?: number };
  ignitionC: number | null;
  softeningC: number | null;
  meltC: number | null;
  charC: number | null;
  result: ResultKind;
  resultDetail: string;
  failTime: number | null;
  fallStart: number | null;
  landTime: number | null;
  cup: CupKind;
  cupDetail: string;
  cupTime: number | null;
  contactTime: number;
  testEnd: number;
  simEnd: number;
  events: SimEvent[];
  stats: Record<string, number>;
  sampleOffset: number;
  sampleCount: number;
  overridden: string[];
  sources: string[];
};

export type SegmentKind = "intro" | "hazir" | "agir" | "hizli" | "normal" | "sonuc" | "final";
export type Segment = { station: number; kind: SegmentKind; videoStart: number; videoEnd: number; simStart: number; rate: number };

export type DlRun = {
  version: 1;
  simId: "durability-lab";
  runId: string;
  seed: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  brand: string;
  object: { shape: string; materialId: string; materialName: string; mass: number; T0: number; R: number; flatR: number; halfWidth: number; height: number; size: number };
  support: { type: string; name: string; glass: boolean; tint: string; innerR: number; wall: number; height: number; bottom: number };
  dropHeight: number;
  ambientC: number;
  maxSeconds: number;
  theme: { id: string; name: string; background: string; wall: string; bench: string; accent: string; key: string; rim: string };
  cameraStyle: string;
  spacing: number;
  stations: StationRun[];
  segments: Segment[];
  limits: string;
  files: { samples: string; camera: string; audio: string };
  stats: Record<string, unknown>;
};

export const stationX = (run: Pick<DlRun, "spacing" | "stations">, i: number) => (i - (run.stations.length - 1) / 2) * run.spacing;

/** istasyonun t anindaki durumu (dogrusal ara deger; ayrik alanlar alt ornekten). */
export const sampleStation = (all: Float32Array, st: StationRun, t: number, out = new Float32Array(STRIDE)): Float32Array => {
  const n = st.sampleCount;
  const base = st.sampleOffset;
  const tAt = (i: number) => all[(base + i) * STRIDE];
  if (t <= tAt(0)) {
    out.set(all.subarray(base * STRIDE, base * STRIDE + STRIDE));
    return out;
  }
  if (t >= tAt(n - 1)) {
    out.set(all.subarray((base + n - 1) * STRIDE, (base + n) * STRIDE));
    return out;
  }
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tAt(mid) <= t) lo = mid;
    else hi = mid;
  }
  const a = (base + lo) * STRIDE;
  const b = (base + hi) * STRIDE;
  const f = (t - all[a]) / (all[b] - all[a] || 1);
  for (let k = 0; k < STRIDE; k++) out[k] = all[a + k] + (all[b + k] - all[a + k]) * f;
  // ayrik durumlar
  out[S.crack] = all[a + S.crack];
  out[S.cupState] = all[a + S.cupState];
  out[S.tear] = all[a + S.tear];
  return out;
};

/** video zamaninda: aktif segment ve her istasyonun simulasyon zamani */
export const segmentAt = (run: DlRun, vt: number): Segment => {
  for (const s of run.segments) if (vt >= s.videoStart && vt < s.videoEnd) return s;
  return run.segments[run.segments.length - 1];
};

export const stationTimeAt = (run: DlRun, i: number, vt: number): number => {
  const st = run.stations[i];
  const segs = run.segments.filter((s) => s.station === i);
  if (!segs.length) return 0;
  if (vt < segs[0].videoStart) return 0;
  const last = segs[segs.length - 1];
  if (vt >= last.videoEnd) return Math.min(st.simEnd, last.simStart + (last.videoEnd - last.videoStart) * last.rate);
  for (const s of segs) if (vt >= s.videoStart && vt < s.videoEnd) return Math.min(st.simEnd, s.simStart + (vt - s.videoStart) * s.rate);
  return 0;
};

/** istasyonda bir simulasyon aninin video zamani (gorunmuyorsa en yakin segment sinirina sabitlenir) */
export const videoTimeOf = (run: DlRun, i: number, simT: number): number | null => {
  const segs = run.segments.filter((s) => s.station === i && s.rate > 0);
  for (const s of segs) {
    const end = s.simStart + (s.videoEnd - s.videoStart) * s.rate;
    if (simT >= s.simStart - 1e-9 && simT <= end + 1e-9) return s.videoStart + (simT - s.simStart) / s.rate;
  }
  return null;
};

export const RESULT_COLORS: Record<ResultKind, string> = {
  DAYANDI: "#35d07f",
  "DELİNDİ": "#ff5a3c",
  KIRILDI: "#ff3d6e",
  "DEFORME OLDU": "#ffb020",
};
export const CUP_COLORS: Record<CupKind, string> = { "SAĞLAM": "#7fd6ff", "ÇATLADI": "#ffb020", KIRILDI: "#ff5a3c" };
