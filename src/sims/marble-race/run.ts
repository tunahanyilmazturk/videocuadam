/**
 * Bake ciktisinin (run) formati ve ornekleme yardimcilari. Hem Node (kamera,
 * ses) hem de Remotion (render) tarafindan kullanilir; tarayici-guvenli kod.
 */
import type { Timeline } from "../../core/timeline";
import type { Palette } from "./config";
import type { Country } from "./countries";
import type { TrackSpec } from "./track/types";

export const REC_STRIDE = 8;
export const CAM_STRIDE = 7; // px py pz tx ty tz fov

export type RunData = {
  version: 1;
  simId: "marble-race";
  runId: string;
  seed: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  timeline: Timeline;
  palette: Palette;
  countries: Country[];
  marbleRadius: number;
  recordHz: number;
  records: number;
  finishTimes: (number | null)[];
  winner: number;
  winnerTime: number;
  leadChanges: { t: number; m: number }[];
  track: TrackSpec;
  /** sunum stili; eski run dosyalarinda yoktur (klasik kabul edilir) */
  style?: "klasik" | "gala";
  /** sabit satirda takip edilen yarisci (countries indeksi) */
  focus?: number;
  /** cevre dekoru (eski run dosyalarinda yok = studyo) */
  world?: "studyo" | "sehir" | "kanyon" | "japonya";
  files: { marbles: string; camera: string; audio: string };
  stats: Record<string, unknown>;
};

export type MarbleSample = {
  pos: Float32Array; // N*3
  quat: Float32Array; // N*4
  s: Float32Array; // N
};

export class MarbleSampler {
  readonly N: number;
  constructor(
    private data: Float32Array,
    N: number,
    private recordHz: number,
    private records: number,
  ) {
    this.N = N;
  }

  at(t: number, out?: MarbleSample): MarbleSample {
    const N = this.N;
    const o = out ?? { pos: new Float32Array(N * 3), quat: new Float32Array(N * 4), s: new Float32Array(N) };
    const f = Math.max(0, Math.min(this.records - 1, t * this.recordHz));
    const i0 = Math.floor(f);
    const i1 = Math.min(this.records - 1, i0 + 1);
    const k = f - i0;
    const d = this.data;
    for (let m = 0; m < N; m++) {
      const a = (i0 * N + m) * REC_STRIDE;
      const b = (i1 * N + m) * REC_STRIDE;
      for (let j = 0; j < 3; j++) o.pos[m * 3 + j] = d[a + j] + (d[b + j] - d[a + j]) * k;
      // nlerp (kisa yol)
      const dot = d[a + 3] * d[b + 3] + d[a + 4] * d[b + 4] + d[a + 5] * d[b + 5] + d[a + 6] * d[b + 6];
      const sg = dot < 0 ? -1 : 1;
      let qx = d[a + 3] + (sg * d[b + 3] - d[a + 3]) * k;
      let qy = d[a + 4] + (sg * d[b + 4] - d[a + 4]) * k;
      let qz = d[a + 5] + (sg * d[b + 5] - d[a + 5]) * k;
      let qw = d[a + 6] + (sg * d[b + 6] - d[a + 6]) * k;
      const l = Math.hypot(qx, qy, qz, qw) || 1;
      o.quat[m * 4] = qx / l;
      o.quat[m * 4 + 1] = qy / l;
      o.quat[m * 4 + 2] = qz / l;
      o.quat[m * 4 + 3] = qw / l;
      o.s[m] = d[a + 7] + (d[b + 7] - d[a + 7]) * k;
    }
    return o;
  }
}

/** Siralama: bitirenler bitis zamanina gore, digerleri ilerlemeye gore. */
export const rankAt = (s: ArrayLike<number>, finishTimes: (number | null)[], t: number): number[] => {
  const idx = Array.from({ length: s.length }, (_, i) => i);
  const fin = (m: number) => {
    const f = finishTimes[m];
    return f != null && f <= t ? f : null;
  };
  return idx.sort((a, b) => {
    const fa = fin(a);
    const fb = fin(b);
    if (fa != null && fb != null) return fa - fb || a - b;
    if (fa != null) return -1;
    if (fb != null) return 1;
    return s[b] - s[a] || a - b;
  });
};

/** liderin parkurun `frac` oranini gectigi ilk sim zamani (yoksa null) */
export const leaderReachT = (sampler: MarbleSampler, track: TrackSpec, finishTimes: (number | null)[], winT: number, frac: number): number | null => {
  const startS = track.segments[1]?.sStart ?? 0;
  const span = track.finishS - startS;
  for (let t = 0.5; t < winT; t += 0.05) {
    const s = sampler.at(t).s;
    let best = -Infinity;
    for (let m = 0; m < s.length; m++) best = Math.max(best, s[m]);
    if ((best - startS) / span >= frac) return t;
  }
  return null;
};

export const segmentAt =(track: TrackSpec, s: number) => {
  for (let i = track.segments.length - 1; i >= 0; i--) if (s >= track.segments[i].sStart) return track.segments[i];
  return track.segments[0];
};

/** yol uzerinde s noktasindaki konum ve teget */
export const pathAt = (track: TrackSpec, s: number): { p: [number, number, number]; t: [number, number, number] } => {
  const S = track.pathS;
  const P = track.path;
  let lo = 0;
  let hi = S.length - 1;
  s = Math.max(0, Math.min(S[hi], s));
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (S[mid] <= s) lo = mid;
    else hi = mid;
  }
  const k = S[hi] > S[lo] ? (s - S[lo]) / (S[hi] - S[lo]) : 0;
  const a = P[lo];
  const b = P[hi];
  const tx = b[0] - a[0];
  const ty = b[1] - a[1];
  const tz = b[2] - a[2];
  const l = Math.hypot(tx, ty, tz) || 1;
  return { p: [a[0] + tx * k, a[1] + ty * k, a[2] + tz * k], t: [tx / l, ty / l, tz / l] };
};
