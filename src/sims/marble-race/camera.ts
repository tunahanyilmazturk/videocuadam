/**
 * Otomatik kamera yonetmeni. Her video karesi icin kamera konumu, hedefi ve
 * FOV degerini onceden hesaplar (deterministik). Kurallar:
 *  - lideri ve yakin takipcileri kadrajda tutar
 *  - bolum tipine gore kamera acisi secer (huni: tepeden, spiral: yorunge,
 *    plinko: pano karsisi, cekicler: on cephe ...)
 *  - parkurun diger parcalari kadraji kapatiyorsa alternatif aci dener
 *  - lider degisiminde hafif zoom, sert carpismalarda mikro sarsinti
 *  - bitise yaklasinca bitis cizgisini yandan gosteren sinematik kadraj
 */
import { noise1 } from "../../core/rng";
import { simTimeAt, type Timeline } from "../../core/timeline";
import type { ImpactEvent } from "./bake";
import type { MarbleRaceConfig, SegmentType } from "./config";
import { CAM_STRIDE, MarbleSampler, pathAt, rankAt, segmentAt } from "./run";
import type { TrackSpec } from "./track/types";

type V = [number, number, number];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): V => mul(a, 1 / (len(a) || 1));

/** along: ileri(+)/geri(-), up: yukari, side: sag(+)/sol(-) */
type Preset = { along: number; up: number; side: number; fov: number; look: number };
const PRESETS: Record<SegmentType, Preset> = {
  start: { along: -3.2, up: 4.4, side: 2.2, fov: 46, look: 2.5 },
  ramp: { along: 4.6, up: 3.6, side: 2.4, fov: 42, look: 0.6 },
  turn: { along: 3.8, up: 4.4, side: 2.4, fov: 42, look: 0.8 },
  hammers: { along: 5.2, up: 3.0, side: 1.3, fov: 42, look: 0.3 },
  spinners: { along: 4.4, up: 4.4, side: 1.2, fov: 42, look: 0.5 },
  platforms: { along: 4.4, up: 4.0, side: 2.0, fov: 42, look: 0.6 },
  tunnel: { along: 3.6, up: 2.8, side: 3.2, fov: 42, look: 0.8 },
  jump: { along: 1.6, up: 1.8, side: 6.4, fov: 44, look: 2.0 },
  spiral: { along: 0, up: 5.5, side: 6.5, fov: 44, look: 0 },
  funnel: { along: 0, up: 8.5, side: 0, fov: 50, look: 0 },
  pegDrop: { along: -7.5, up: 0, side: 0, fov: 46, look: 0 },
  bumpers: { along: 4.2, up: 4.8, side: 1.5, fov: 42, look: 0.5 },
  stairs: { along: 2.4, up: 2.8, side: 5.4, fov: 42, look: 0.9 },
  finish: { along: 1.2, up: 2.2, side: 5.5, fov: 36, look: 0 },
};

export const computeCamera = (opts: {
  track: TrackSpec;
  sampler: MarbleSampler;
  finishTimes: (number | null)[];
  leadChanges: { t: number; m: number }[];
  impacts: ImpactEvent[];
  timeline: Timeline;
  fps: number;
  frames: number;
  cfg: MarbleRaceConfig;
}): Float32Array => {
  const { track, sampler, finishTimes, timeline, fps, frames, cfg } = opts;
  const N = sampler.N;
  const out = new Float32Array(frames * CAM_STRIDE);
  const ds = cfg.camera.distanceScale;
  const finishPos = track.finishPos as V;
  const finT = track.finishTangent as V;
  const finL = track.finishLateral as V;
  const winnerT = Math.min(...finishTimes.filter((x): x is number => x != null));

  let camPos: V | null = null;
  let camTgt: V = [0, 0, 0];
  let heading: V = [1, 0, 0];
  let presetVec: Preset = PRESETS.start;
  let fov = PRESETS.start.fov;
  const dtv = 1 / fps;
  const smooth = (tau: number) => 1 - Math.exp(-dtv / tau);

  // sarsinti kaynaklari: guclu metal/marble darbeleri
  const shakes = opts.impacts.filter((e) => e.dv > 4 && (e.kind === "metal" || e.kind === "marble"));

  // tikanma testi: kamera->hedef dogrusuna yakin yol noktasi var mi
  const occluded = (cam: V, tgt: V, focusS: number): number => {
    let hits = 0;
    const d = sub(tgt, cam);
    const L = len(d);
    const dir = mul(d, 1 / L);
    for (let i = 0; i < track.path.length; i += 2) {
      const sp = track.pathS[i];
      if (Math.abs(sp - focusS) < 5) continue;
      const p = track.path[i] as V;
      const rel = sub(p, cam);
      const k = rel[0] * dir[0] + rel[1] * dir[1] + rel[2] * dir[2];
      if (k < 0.5 || k > L - 1.5) continue;
      const perp = sub(rel, mul(dir, k));
      if (len(perp) < 1.6) hits++;
    }
    return hits;
  };

  let lastSide = 1;
  let prevMode = "";
  for (let f = 0; f < frames; f++) {
    const vt = f / fps;
    const { t, part } = simTimeAt(timeline, vt);
    const smp = sampler.at(t);
    const order = rankAt(smp.s, finishTimes, t);
    const P = (m: number): V => [smp.pos[m * 3], smp.pos[m * 3 + 1], smp.pos[m * 3 + 2]];

    // --- odak: lider + yakin takipciler (bitirenler haric)
    const racing = order.filter((m) => finishTimes[m] == null || finishTimes[m]! > t);
    const lead = racing[0] ?? order[0];
    const leadS = smp.s[lead];
    let focus = P(lead);
    const close = racing.slice(1, 4).filter((m) => leadS - smp.s[m] < 5);
    if (close.length) {
      let c: V = [0, 0, 0];
      close.forEach((m) => (c = add(c, P(m))));
      focus = lerp(focus, mul(c, 1 / close.length), 0.35);
    }
    if (t < 1.6) {
      let c: V = [0, 0, 0];
      for (let m = 0; m < N; m++) c = add(c, P(m));
      c = mul(c, 1 / N);
      focus = lerp(c, focus, Math.max(0, (t - 0.6) / 1.0));
    }

    // --- bolum ve on-ayar
    const seg = segmentAt(track, leadS);
    const nearFinish = leadS > track.finishS - 9 || t >= winnerT - 1;
    const type: SegmentType = nearFinish ? "finish" : seg.type;
    // plinko cikisi: kanal panonun altindan arkaya cikar; lider kanala inince
    // kamera cikisin otesine gecip geriye bakar. Bu cekim plinko bittikten sonra
    // da 2.5 m surer (takip kamerasi henuz panonun arkasinda kalacakti).
    const segIdx = track.segments.indexOf(seg);
    const segNext = track.segments[segIdx + 1];
    const segPrev = track.segments[segIdx - 1];
    const pegSeg = type === "pegDrop" ? seg : !nearFinish && segPrev?.type === "pegDrop" && leadS - seg.sStart < 2.5 ? segPrev : null;
    const pegExit = !!pegSeg?.anchor && (pegSeg !== seg || leadS > (segNext?.sStart ?? track.finishS) - 4.6);
    const mode = pegExit ? "pegExit" : type;
    // plinko'ya giris/cikista sert kesme: kamera panodan/kutudan gecmez,
    // yeni bolumun ayarlari karisim olmadan hemen uygulanir
    const cut = (prevMode === "pegDrop" || prevMode === "pegExit") && mode !== prevMode;
    prevMode = mode;
    const pr = PRESETS[type];
    const k = cut ? 1 : smooth(type === "finish" ? 0.5 : 0.9);
    presetVec = {
      along: presetVec.along + (pr.along - presetVec.along) * k,
      up: presetVec.up + (pr.up - presetVec.up) * k,
      side: presetVec.side + (pr.side - presetVec.side) * k,
      fov: presetVec.fov + (pr.fov - presetVec.fov) * k,
      look: presetVec.look + (pr.look - presetVec.look) * k,
    };

    // --- yatay yol yonu (ileriye bakarak ortalama)
    let hd: V = [0, 0, 0];
    for (let a = 0; a <= 6; a += 1.5) hd = add(hd, pathAt(track, leadS + a).t as V);
    hd[1] = 0;
    hd = norm(hd);
    heading = norm(lerp(heading, hd, f === 0 ? 1 : smooth(type === "spiral" ? 1.4 : 0.7)));
    const side: V = [-heading[2], 0, heading[0]];

    let desiredPos: V;
    let desiredTgt: V;
    if (pegExit && pegSeg) {
      // cikis kanalinin ustunden, ileriden geriye bakan yuksek aci: panonun alt
      // kenari gorus cizgisinin ustunde kalir
      const c = pegSeg.anchor as V;
      const yaw = pegSeg.yaw ?? 0;
      const hx: V = [Math.cos(yaw), 0, -Math.sin(yaw)];
      // lider yaklastikca kamera onunde geri cekilir (lider kameranin altindan gecmesin)
      const a = (focus[0] - c[0]) * hx[0] + (focus[2] - c[2]) * hx[2];
      const ex = add(c, mul(hx, Math.max(5.6, a + 3.2)));
      desiredPos = [ex[0], focus[1] + 5, ex[2]];
      desiredTgt = focus;
    } else if (type === "finish") {
      const sl = part.phase === "slowmo" ? 0.72 : 1;
      desiredPos = add(add(add(finishPos, mul(finL, -pr.side * sl * ds)), [0, pr.up * sl * ds, 0]), mul(finT, pr.along * ds));
      desiredTgt = lerp(finishPos, focus, part.phase === "slowmo" ? 0.55 : 0.7);
    } else if (type === "spiral" && seg.anchor) {
      const c = seg.anchor as V;
      let radial: V = [focus[0] - c[0], 0, focus[2] - c[2]];
      radial = norm(radial);
      desiredPos = add(add(focus, mul(radial, pr.side * ds)), [0, pr.up * ds, 0]);
      desiredTgt = lerp(focus, [c[0], focus[1] - 0.5, c[2]], 0.25);
    } else if (type === "funnel" && seg.anchor) {
      const c = seg.anchor as V;
      desiredPos = add(c, [heading[0] * -2.2, pr.up * ds, heading[2] * -2.2]);
      desiredTgt = lerp(c, focus, 0.35);
    } else if (type === "pegDrop" && seg.anchor) {
      const c = seg.anchor as V;
      const yaw = seg.yaw ?? 0;
      const h: V = [Math.cos(yaw), 0, -Math.sin(yaw)];
      desiredPos = add(add(c, mul(h, pr.along * ds)), [0, 1.2, 0]);
      desiredTgt = lerp(c, focus, 0.45);
    } else {
      // aday acilar: varsayilan, ayna, daha yuksek; parkurun diger parcalari
      // tarafindan en az kapatilani sec (aci degistirmeye ceza: titreme olmasin)
      const pv = presetVec;
      const cands: { pos: V; score: number; sideSign: number }[] = [];
      for (const [sideSign, upMul] of [
        [lastSide, 1],
        [-lastSide, 1],
        [lastSide, 1.6],
        [-lastSide, 1.6],
      ] as const) {
        const pos = add(add(add(focus, mul(heading, pv.along * ds)), [0, pv.up * upMul * ds, 0]), mul(side, pv.side * sideSign * ds));
        const occ = occluded(pos, focus, leadS);
        cands.push({ pos, sideSign, score: occ * 10 + (sideSign !== lastSide ? 6 : 0) + (upMul > 1 ? 3 : 0) });
      }
      cands.sort((a, b) => a.score - b.score);
      lastSide = cands[0].sideSign;
      desiredPos = cands[0].pos;
      desiredTgt = add(focus, mul(heading, pv.look));
    }

    // --- yumusatma
    if (!camPos || cut) {
      camPos = desiredPos;
      camTgt = desiredTgt;
    } else {
      const fast = part.phase === "slowmo" ? 0.5 : type === "finish" ? 0.45 : 0.32;
      camPos = lerp(camPos, desiredPos, smooth(fast));
      camTgt = mode === "pegExit" ? lerp(camTgt, desiredTgt, smooth(0.05)) : lerp(camTgt, desiredTgt, smooth(0.14));
    }

    // --- lider degisimi zoom'u ve sarsinti
    let fovNow = presetVec.fov;
    for (const lc of opts.leadChanges) {
      const dtc = t - lc.t;
      if (dtc >= 0 && dtc < 0.9) fovNow -= 4 * Math.sin((dtc / 0.9) * Math.PI);
    }
    if (part.phase === "slowmo") fovNow -= 4;
    fov = f === 0 ? fovNow : fov + (fovNow - fov) * smooth(0.12);

    let shake: V = [0, 0, 0];
    if (cfg.camera.shake && part.phase !== "celebration") {
      for (const e of shakes) {
        const age = t - e.t;
        if (age < 0 || age > 0.35) continue;
        const dist = len(sub(e.p as V, focus));
        if (dist > 5) continue;
        const a = Math.min(0.09, e.dv * 0.012) * (1 - age / 0.35) * (1 - dist / 5);
        shake = add(shake, [noise1(1, vt * 40) * a, noise1(2, vt * 40) * a, noise1(3, vt * 40) * a]);
      }
    }
    // hafif nefes alan el kamerasi
    const breathe: V = [noise1(11, vt * 0.35) * 0.08, noise1(12, vt * 0.3) * 0.06, noise1(13, vt * 0.33) * 0.08];
    const pos = add(add(camPos, shake), breathe);
    const tgt = add(camTgt, mul(shake, 0.5));
    out.set([pos[0], pos[1], pos[2], tgt[0], tgt[1], tgt[2], fov], f * CAM_STRIDE);
  }
  return out;
};
