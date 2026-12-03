/**
 * Kamera yonetmeni (Node). Her video karesi icin konum, hedef ve FOV uretir;
 * render bunu yalnizca okur. Kurallar:
 *  - basta tum arenayi gosteren genis, yuksek aci
 *  - hayatta kalan toplarin yayilimina gore kademeli yakinlasma
 *  - dusen toplara ve zemin cokusune hafif dikkat kaydirma
 *  - son toplarda alcak, sinematik aci; ag. cekimde kazanana odak
 *  - kutlamada kazananin etrafinda yavas tur
 * Tum yumusatma kare kare, sirali ve deterministiktir.
 */
import { noise1 } from "../../core/rng";
import { simTimeAt, type Timeline } from "../../core/timeline";
import type { ArenaSpec, V3 } from "./arena";
import type { DropEvent, Elimination, Impact } from "./bake";
import type { LastBallConfig } from "./config";
import { CAM_STRIDE, type PoseSampler } from "./run";

const ASPECT = 1080 / 1920;
const FOV = 46;

type In = {
  arena: ArenaSpec;
  balls: PoseSampler;
  timeline: Timeline;
  fps: number;
  frames: number;
  eliminations: Elimination[];
  drops: DropEvent[];
  impacts: Impact[];
  winner: number;
  winnerTime: number;
  cfg: LastBallConfig;
  seed: number;
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Kritik sonumlu yay (kare basina). */
class Spring {
  v = 0;
  constructor(public x: number) {}
  step(target: number, dt: number, omega: number) {
    const f = 1 + 2 * dt * omega;
    const oo = omega * omega;
    const hoo = dt * oo;
    const hhoo = dt * hoo;
    const det = 1 / (f + hhoo);
    const x = (f * this.x + dt * this.v + hhoo * target) * det;
    this.v = (this.v + hoo * (target - this.x)) * det;
    this.x = x;
    return x;
  }
}

export const computeCamera = (inp: In): Float32Array => {
  const { arena, balls, timeline, fps, frames, cfg } = inp;
  const out = new Float32Array(frames * CAM_STRIDE);
  const halfH = Math.tan(((FOV / 2) * Math.PI) / 180);
  const halfW = halfH * ASPECT;
  const cinematic = cfg.camera.mode !== "genis";
  const N = cfg.ballCount;
  const fullR = arena.r3 + 0.6;

  const fx = new Spring(0);
  const fy = new Spring(0.2);
  const fz = new Spring(0);
  const rad = new Spring(fullR);
  const elev = new Spring(56);
  let az = -Math.PI / 2 + (noise1(inp.seed, 3.1) * 0.6);
  let shake = 0;
  const dtv = 1 / fps;
  const celStart = timeline.parts.find((p) => p.phase === "celebration")?.videoStart ?? Infinity;
  let impactCursor = 0;
  const bigImpacts = inp.impacts.filter((e) => (e.kind === "hammer" || e.kind === "arm") && e.dv > 3.5);
  const elimSorted = inp.eliminations;
  let winnerPos: V3 = [0, arena.tiers[0], 0];

  for (let f = 0; f < frames; f++) {
    const vt = f / fps;
    const { t, part } = simTimeAt(timeline, Math.min(vt, celStart - 1e-6));
    const s = balls.at(t);

    // hayatta ve zemin ustundeki toplar
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let n = 0;
    const pts: V3[] = [];
    for (let b = 0; b < N; b++) {
      const o = b * 8;
      if (s[o + 7] < 0.5) continue;
      if (s[o + 1] < -1.2) continue;
      pts.push([s[o], s[o + 1], s[o + 2]]);
      cx += s[o];
      cy += s[o + 1];
      cz += s[o + 2];
      n++;
    }
    if (n) {
      cx /= n;
      cy /= n;
      cz /= n;
    }
    const d = pts.map((p) => Math.hypot(p[0] - cx, p[2] - cz)).sort((a, b) => a - b);
    const spread = d.length ? d[Math.min(d.length - 1, Math.floor(d.length * 0.9))] : 1;
    const alive = pts.length;
    const wo = inp.winner * 8;
    if (s[wo + 7] > 0.5) winnerPos = [s[wo], s[wo + 1], s[wo + 2]];

    // hedef odak ve cerceve yaricapi
    let tx = cx * 0.85;
    let ty = cy;
    let tz = cz * 0.85;
    let tr = Math.max(1.5, spread + 1.3);
    // acilis: tum arena
    const open = Math.max(0, 1 - t / 2.2);
    tr = tr + (fullR - tr) * open;
    tx *= 1 - open;
    tz *= 1 - open;
    // dusen toplara hafif dikkat
    for (let k = elimSorted.length - 1; k >= 0; k--) {
      const e = elimSorted[k];
      if (e.t > t) continue;
      if (e.t < t - 0.7) break;
      const w = 0.06 * (1 - (t - e.t) / 0.7);
      tx += (e.p[0] - tx) * w;
      tz += (e.p[2] - tz) * w;
    }
    const finalK = alive <= 4 ? 1 : alive <= 10 ? 0.5 : 0;
    if (part.phase === "slowmo" || t >= inp.winnerTime) {
      // kazanan + son elenen top birlikte kadrajda
      const last = elimSorted[elimSorted.length - 1];
      const lo = last ? last.b * 8 : -1;
      let mx = winnerPos[0];
      let my = winnerPos[1];
      let mz = winnerPos[2];
      let span = 0;
      if (lo >= 0 && s[lo + 1] > -2.5 && t <= inp.winnerTime + 0.4) {
        mx = winnerPos[0] * 0.65 + s[lo] * 0.35;
        my = winnerPos[1] * 0.65 + Math.max(s[lo + 1], 0) * 0.35;
        mz = winnerPos[2] * 0.65 + s[lo + 2] * 0.35;
        span = Math.hypot(s[lo] - winnerPos[0], s[lo + 2] - winnerPos[2]);
      }
      tx = mx;
      ty = my;
      tz = mz;
      tr = Math.max(2.6, span * 0.6 + 1.4);
    }
    if (!cinematic) tr = Math.max(tr, 3.6);
    const elevT = cinematic ? 56 - 16 * finalK - (part.phase === "slowmo" ? 6 : 0) - (1 - Math.min(1, alive / N)) * 6 : 58;

    // yay yumusatma (agir cekimde daha yumusak)
    const om = part.phase === "slowmo" ? 2.2 : 1.6;
    fx.step(tx, dtv, om);
    fy.step(ty, dtv, om);
    fz.step(tz, dtv, om);
    rad.step(tr, dtv, 1.2);
    elev.step(elevT, dtv, 1.0);

    // yavas yorunge
    const orbit = cinematic ? (part.phase === "slowmo" ? 0.05 : 0.11 + finalK * 0.08) : 0.03;
    az += orbit * dtv;

    // sarsinti: buyuk carpismalar ve zemin cokusu
    if (cfg.camera.shake) {
      while (impactCursor < bigImpacts.length && bigImpacts[impactCursor].t <= t) {
        shake = Math.min(1, shake + Math.min(0.5, bigImpacts[impactCursor].dv / 20));
        impactCursor++;
      }
      for (const dr of inp.drops) if (dr.dropAt <= t && dr.dropAt > t - dtv * (part.rate || 1)) shake = Math.min(1, shake + 0.25);
      shake *= Math.exp(-dtv * 5);
    }

    const el = (elev.x * Math.PI) / 180;
    const R = rad.x;
    // yatay sigdirma: cap genisligi kadrajin ~%92'si
    const dist = (R / halfW) * 1.04 + 0.6;
    const focus: V3 = [fx.x, fy.x, fz.x];
    const dir: V3 = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
    const pos: V3 = [focus[0] + dir[0] * dist, focus[1] + dir[1] * dist, focus[2] + dir[2] * dist];
    // odagi kadrajin biraz altina al (ust kisimda baslik/sayac icin yer)
    const fwd = norm(sub(focus, pos));
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    const lift = dist * halfH * 0.1;
    const target: V3 = [focus[0] + up[0] * lift, focus[1] + up[1] * lift, focus[2] + up[2] * lift];
    if (shake > 0.001) {
      const a = shake * 0.06 * Math.max(0.6, dist / 12);
      const ns = vt * 22;
      pos[0] += noise1(inp.seed + 11, ns) * a;
      pos[1] += noise1(inp.seed + 12, ns) * a;
      pos[2] += noise1(inp.seed + 13, ns) * a;
    }

    let fov = FOV;
    if (vt >= celStart) {
      // kutlama: kazananin etrafinda yavas tur
      const ct = vt - celStart;
      // disarida, kazananin dis tarafindan iceri bak: kollar arkada/yanda kalir
      const ca = Math.atan2(winnerPos[2], winnerPos[0]) + Math.sin(ct * 0.6) * 0.32;
      const cd = 5.6 - Math.min(1.0, ct * 0.3);
      const ce = (36 * Math.PI) / 180;
      const wp: V3 = [winnerPos[0], winnerPos[1] + 0.45, winnerPos[2]];
      pos[0] = wp[0] + Math.cos(ca) * Math.cos(ce) * cd;
      pos[1] = wp[1] + Math.sin(ce) * cd;
      pos[2] = wp[2] + Math.sin(ca) * Math.cos(ce) * cd;
      target[0] = wp[0];
      target[1] = wp[1] + 0.15;
      target[2] = wp[2];
      fov = 40;
    } else if (part.phase === "slowmo") {
      fov = FOV - 4;
    }
    out.set([pos[0], pos[1], pos[2], target[0], target[1], target[2], fov], f * CAM_STRIDE);
  }
  return out;
};
