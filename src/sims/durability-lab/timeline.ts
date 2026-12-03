/**
 * Video akisi: giris (~2.5 sn) -> her malzeme icin ~6 sn test -> karsilastirma.
 * Her test kendi simulasyon saatine sahiptir. Uzun fiziksel surecler zaman
 * sikistirmasiyla (HIZLANDIRILMIS etiketiyle) gosterilir; temas ve kirilma
 * anlari agir cekimdir. Segmentler yalnizca HESAPLANMIS sonuc zamanlarindan
 * kurulur; sonucu degistirmez.
 */
import type { DurabilityConfig } from "./config";
import type { Segment, StationRun } from "./run";

export const INTRO = 2.6;
export const FINAL = 5.6;

export const buildSegments = (stations: StationRun[], cfg: DurabilityConfig): { segments: Segment[]; duration: number } => {
  const segs: Segment[] = [];
  let v = 0;
  const push = (station: number, kind: Segment["kind"], dur: number, simStart: number, rate: number) => {
    if (dur <= 1e-4) return;
    segs.push({ station, kind, videoStart: v, videoEnd: v + dur, simStart, rate });
    v += dur;
  };
  push(-1, "intro", INTRO, 0, 0);
  const slow = cfg.test.slowMotionRate;
  const V = cfg.test.videoSecondsPerTest;
  for (const st of stations) {
    const i = st.index;
    const hazir = 0.7;
    const sonuc = 1.35;
    const c = st.contactTime;
    const early = st.failTime != null && st.failTime <= c + 0.6;
    if (early) {
      // temas + delinme/kirilma + dusus tek agir cekimde
      const endSlow = (st.landTime ?? st.failTime! + 0.2) + 0.25;
      const dSlow = endSlow / slow;
      push(i, "hazir", hazir, 0, 0);
      push(i, "agir", dSlow, 0, slow);
      const rest = Math.max(0.6, V - hazir - dSlow - sonuc);
      const span = Math.min(st.simEnd - endSlow - sonuc * 0.4, rest * 1.0);
      push(i, "normal", Math.max(0.3, span), endSlow, 1);
      push(i, "sonuc", sonuc, endSlow + Math.max(0.3, span), 0.35);
      continue;
    }
    const a1 = c + 0.22;
    const dA = a1 / slow;
    const tl0 = a1;
    const tl1 = st.failTime != null ? st.failTime - 0.12 : st.testEnd;
    const fallDur = st.failTime != null ? (st.landTime ?? st.failTime + 0.2) + 0.3 - (st.failTime - 0.12) : 0;
    const fallRate = 0.4;
    const dFall = fallDur / fallRate;
    let D = Math.max(1.0, V - hazir - dA - dFall - sonuc);
    const span = Math.max(0, tl1 - tl0);
    let rate = span / D;
    if (rate > cfg.test.maxCompression) {
      rate = cfg.test.maxCompression;
      D = span / rate;
    }
    if (rate < 1) {
      rate = 1;
      D = span;
    }
    push(i, "hazir", hazir, 0, 0);
    push(i, "agir", dA, 0, slow);
    push(i, rate > 1.05 ? "hizli" : "normal", D, tl0, rate);
    if (st.failTime != null) {
      push(i, "agir", dFall, tl1, fallRate);
      push(i, "sonuc", sonuc, tl1 + fallDur, 0.35);
    } else {
      push(i, "sonuc", sonuc, tl1, 0.5);
    }
  }
  push(-1, "final", FINAL, 0, 0);
  return { segments: segs, duration: v };
};
