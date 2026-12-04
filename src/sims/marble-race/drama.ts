/**
 * Gala stili gerilim zamanlamasi: HUD, kamera ve ses ayni anlari kullanir.
 * Tamamen bake verisinden turetilir; hicbir yarisciyi kayirmaz.
 *
 *  - lider vurusu: lider degisimlerinde (seyreltilmis) kisa kamera/isik vurgusu
 *  - final: lider parkurun %80'ini gectiginde ritim susar, kalp atisi baslar
 *  - kalp atislari: final -> yavas cekim arasi, giderek hizlanir
 */
import { type Timeline, videoTimesOf } from "../../core/timeline";
import { leaderReachT, type MarbleSampler } from "./run";
import type { TrackSpec } from "./track/types";

export const FINAL_FRAC = 0.8;

export type DramaTimes = {
  /** yaris (giris sonrasi) video baslangici */
  raceV: number;
  /** finale girisin video zamani (yoksa null) */
  finalV: number | null;
  /** yavas cekim baslangici (yoksa kutlama/bitis) */
  slowV: number;
  /** seyreltilmis lider degisimleri (video zamani) */
  leadVs: number[];
  /** kalp atislari (video zamani; her biri "lub", +0.17 sn "dub") */
  beats: number[];
};

export const dramaTimes = (o: {
  timeline: Timeline;
  sampler: MarbleSampler;
  track: TrackSpec;
  finishTimes: (number | null)[];
  leadChanges: { t: number; m: number }[];
}): DramaTimes => {
  const tl = o.timeline;
  const winT = Math.min(...o.finishTimes.filter((x): x is number => x != null));
  const vOf = (t: number) => videoTimesOf(tl, t)[0]?.videoT ?? null;
  const intro = tl.parts.find((p) => p.phase === "intro");
  const raceV = intro ? intro.videoEnd : 0;
  const slow = tl.parts.find((p) => p.phase === "slowmo");
  const cel = tl.parts.find((p) => p.phase === "celebration");
  const slowV = slow ? slow.videoStart : (vOf(winT) ?? cel?.videoStart ?? tl.duration);

  const fT = leaderReachT(o.sampler, o.track, o.finishTimes, winT, FINAL_FRAC);
  let finalV = fT != null ? vOf(fT) : null;
  // finale cok kisa kaliyorsa gerilim bolumu yok
  if (finalV != null && slowV - finalV < 1.4) finalV = null;

  const leadVs: number[] = [];
  let last = -9;
  for (const l of o.leadChanges) {
    if (l.t < 1.2 || l.t > winT || l.t - last < 1.6) continue;
    const v = vOf(l.t);
    if (v == null || v >= slowV - 0.2) continue;
    leadVs.push(v);
    last = l.t;
  }

  const beats: number[] = [];
  if (finalV != null) {
    const end = slowV - 0.25;
    for (let v = finalV + 0.1; v < end; ) {
      beats.push(v);
      const k = (v - finalV) / Math.max(0.5, end - finalV);
      v += 0.7 - 0.3 * k;
    }
  }
  return { raceV, finalV, slowV, leadVs, beats };
};

/** kalp atisi nabzi (0..1): HUD vinyeti ve kamera icin */
export const beatPulse = (beats: number[], vt: number) => {
  let p = 0;
  for (const b of beats) {
    for (const [off, a] of [
      [0, 1],
      [0.17, 0.6],
    ] as const) {
      const age = vt - b - off;
      if (age >= 0 && age < 0.35) p = Math.max(p, a * Math.exp(-age * 9));
    }
  }
  return p;
};

/** lider vurusu (0..1): degisimden hemen sonra yukselir, ~0.6 sn'de soner */
export const leadPunch = (leadVs: number[], vt: number) => {
  let p = 0;
  for (const v of leadVs) {
    const age = vt - v;
    if (age < 0 || age > 0.9) continue;
    p = Math.max(p, age < 0.08 ? age / 0.08 : Math.exp(-(age - 0.08) * 5));
  }
  return p;
};
