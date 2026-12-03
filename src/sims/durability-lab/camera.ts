/**
 * Kamera yonetmeni (Node): her kare icin konum, hedef ve FOV uretir.
 * Segment turune gore cekim secer (giris dolly, hazir orta plan, temas makro,
 * hizlandirilmis yorunge, dusus, sonuc, karsilastirma) ve yay yumusatmasiyla
 * gecis yapar. Sert darbede (yuksek temas kuvveti) kisa mikro sarsinti.
 */
import { noise1 } from "../../core/rng";
import { CAM_STRIDE, type DlRun, segmentAt, stationTimeAt, stationX } from "./run";

type V3 = [number, number, number];

export const computeCamera = (run: DlRun, frames: number, seed: number, shake: boolean): Float32Array => {
  const out = new Float32Array(frames * CAM_STRIDE);
  const fps = run.fps;
  const n = run.stations.length;
  const H = run.support.height;
  const xs = run.stations.map((_, i) => stationX(run, i));
  const xFirst = xs[0];
  const xLast = xs[n - 1];
  const sinematik = run.cameraStyle !== "sabit";
  const objTop = (i: number) => H + run.stations[i].t + run.dropHeight + run.object.height;

  const shot = (vt: number): { p: V3; tg: V3; fov: number; w: number } => {
    const seg = segmentAt(run, vt);
    const k = Math.max(0, Math.min(1, (vt - seg.videoStart) / Math.max(1e-3, seg.videoEnd - seg.videoStart)));
    const e = k * k * (3 - 2 * k);
    if (seg.kind === "intro") {
      const p0: V3 = [xFirst - 0.7, 1.05, 1.3];
      const p1: V3 = [xLast + 0.95, 0.62, 1.5];
      const t0: V3 = [xFirst + 0.1, H + 0.05, 0];
      const t1: V3 = [(xFirst + xLast) * 0.15, H + 0.02, 0];
      return { p: lerp3(p0, p1, e), tg: lerp3(t0, t1, e), fov: 33 - 3 * e, w: 30 };
    }
    if (seg.kind === "final") {
      const p: V3 = [xLast + 1.0 + 0.08 * e, 0.95 + 0.05 * e, 1.75];
      return { p, tg: [(xFirst + xLast) * 0.2, H - 0.02, 0], fov: 32, w: 3.2 };
    }
    const i = seg.station;
    const st = run.stations[i];
    const x = xs[i];
    const yS = H + st.t;
    const t = stationTimeAt(run, i, vt);
    const fallen = st.fallStart != null && t >= st.fallStart;
    if (!sinematik) {
      return { p: [x + 0.25, yS + 0.25, 0.95], tg: [x, yS - 0.01, 0], fov: 30, w: 4 };
    }
    switch (seg.kind) {
      case "hazir":
        return { p: [x + 0.4, yS + 0.3, 1.1], tg: [x, (yS + objTop(i)) / 2 - 0.07, 0], fov: 28, w: 4.2 };
      case "agir": {
        if (fallen || (st.failTime != null && t > st.failTime - 0.2 && seg.simStart > 0)) {
          return { p: [x + 0.26, yS + 0.05, 0.9], tg: [x, yS * 0.3, 0], fov: 30, w: 5 };
        }
        // temas makrosu: levha seviyesine yakin, hafif yukaridan
        return { p: [x + 0.2, yS + 0.075, 0.5], tg: [x, yS - 0.004, 0], fov: 27, w: 5.5 };
      }
      case "hizli":
      case "normal": {
        if (fallen) return { p: [x + 0.32, yS + 0.12, 1.0], tg: [x, yS * 0.22, 0], fov: 30, w: 4 };
        const ang = 0.3 + 0.45 * e;
        const d = 0.98;
        return { p: [x + Math.sin(ang) * d, yS + 0.22, Math.cos(ang) * d], tg: [x, yS - 0.03, 0], fov: 28, w: 3.5 };
      }
      case "sonuc":
        return { p: [x - 0.1, yS + 0.42, 1.25], tg: [x, fallen ? yS * 0.05 : yS - 0.12, 0], fov: 30, w: 3.5 };
    }
    return { p: [x, yS + 0.2, 0.5], tg: [x, yS, 0], fov: 30, w: 3 };
  };

  // yay yumusatma
  let p = shot(0).p.slice() as V3;
  let tg = shot(0).tg.slice() as V3;
  let fov = shot(0).fov;
  const vp: V3 = [0, 0, 0];
  const vtg: V3 = [0, 0, 0];
  const dt = 1 / fps;
  // sarsinti zamanlari: buyuk temas kuvvetleri
  const hits: { vt: number; amp: number }[] = [];
  for (const st of run.stations) {
    const pk = st.stats.peakForce ?? 0;
    if (pk < 800) continue;
    const vt = videoContact(run, st.index);
    if (vt != null) hits.push({ vt, amp: Math.min(1, Math.log10(pk / 800 + 1)) * 0.0025 });
  }
  for (let f = 0; f < frames; f++) {
    const vt = f / fps;
    const s = shot(vt);
    const w = s.w;
    for (let a = 0; a < 3; a++) {
      const acc = w * w * (s.p[a] - p[a]) - 2 * w * vp[a];
      vp[a] += acc * dt;
      p[a] += vp[a] * dt;
      const acc2 = w * w * (s.tg[a] - tg[a]) - 2 * w * vtg[a];
      vtg[a] += acc2 * dt;
      tg[a] += vtg[a] * dt;
    }
    fov += (s.fov - fov) * Math.min(1, dt * w * 0.8);
    let sx = 0;
    let sy = 0;
    if (shake) {
      for (const h of hits) {
        const age = vt - h.vt;
        if (age < 0 || age > 0.5) continue;
        const env = Math.exp(-age * 9) * h.amp;
        sx += noise1(seed, vt * 40) * env;
        sy += noise1(seed + 7, vt * 40) * env;
      }
    }
    const o = f * CAM_STRIDE;
    out[o] = p[0] + sx;
    out[o + 1] = p[1] + sy;
    out[o + 2] = p[2];
    out[o + 3] = tg[0] + sx * 0.5;
    out[o + 4] = tg[1] + sy * 0.5;
    out[o + 5] = tg[2];
    out[o + 6] = fov;
  }
  return out;
};

const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

const videoContact = (run: DlRun, i: number) => {
  const st = run.stations[i];
  const seg = run.segments.find((s) => s.station === i && s.kind === "agir");
  if (!seg) return null;
  return seg.videoStart + (st.contactTime - seg.simStart) / seg.rate;
};
