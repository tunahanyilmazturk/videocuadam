/**
 * Seed tabanli rastgele parkur uretici. Ayni (seed, config, attempt) her zaman
 * ayni parkuru uretir.
 */
import { Vector3 } from "three";
import { Rng } from "../../../core/rng";
import type { MarbleRaceConfig, Palette, SegmentType } from "../config";
import { type Cursor, headingOf, TrackBuilder, v3 } from "./builder";
import { buildFinish, buildStart, buildTurn, SEGMENT_BUILDERS, type SegCtx } from "./segments";
import type { TrackSpec, V3 } from "./types";

export const GATE_TIME = 0.22;

const planFeatures = (rng: Rng, cfg: MarbleRaceConfig, lengthScale: number): SegmentType[] => {
  if (cfg.track.segments.length) return cfg.track.segments.slice();
  const req = rng.shuffle(cfg.track.required);
  const target = Math.max(req.length, Math.min(12, Math.round(7 * lengthScale)));
  const pool = Object.entries(cfg.track.weights)
    .filter(([k, w]) => (w ?? 0) > 0 && k !== "turn" && k !== "ramp")
    .map(([k, w]) => ({ value: k as SegmentType, weight: w! }));
  const extra: SegmentType[] = [];
  while (req.length + extra.length < target && pool.length) extra.push(rng.weighted(pool));
  // ekstralari rastgele konumlara serpistir, ardisik tekrar olmasin
  const out = req.slice();
  for (const e of extra) {
    let placed = false;
    for (let tries = 0; tries < 20 && !placed; tries++) {
      const i = rng.int(0, out.length);
      if (out[i - 1] === e || out[i] === e) continue;
      out.splice(i, 0, e);
      placed = true;
    }
    if (!placed) out.push(e);
  }
  return out;
};

const resample = (pts: Vector3[], step: number): Vector3[] => {
  const out: Vector3[] = [pts[0].clone()];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = a.distanceTo(b);
    let d = step - carry;
    while (d <= seg) {
      out.push(a.clone().lerp(b, d / seg));
      d += step;
    }
    carry = seg - (d - step);
  }
  const last = pts[pts.length - 1];
  if (out[out.length - 1].distanceTo(last) > 0.01) out.push(last.clone());
  return out;
};

export type GeneratedTrack = { spec: TrackSpec; plan: SegmentType[]; warnings: string[] };

export const generateTrack = (seed: string, cfg: MarbleRaceConfig, palette: Palette, attempt: number, lengthScale: number): GeneratedTrack => {
  const rng = new Rng(`${seed}|track|${attempt}`);
  const b = new TrackBuilder({ width: cfg.track.width, wallHeight: cfg.track.wallHeight, marbleRadius: cfg.physics.marbleRadius });
  const warnings: string[] = [];
  const out: SegCtx["out"] = {};
  let colorI = rng.int(0, palette.track.length - 1);
  const nextColor = () => palette.track[colorI++ % palette.track.length];
  const ctxFor = (r: Rng, turnSign: 1 | -1, color: string): SegCtx => ({
    rng: r,
    color,
    accent: palette.accent,
    turnSign,
    scale: lengthScale,
    marbleCount: cfg.marbleCount,
    gateTime: GATE_TIME,
    out,
  });

  let cursor: Cursor = { p: new Vector3(0, 0, 0), yaw: 0 };
  const color0 = nextColor();
  b.beginSegment("start", color0);
  cursor = buildStart(b, cursor, ctxFor(rng.fork("start"), 1, color0));
  b.endSegment();

  // Ana yon +X: parkur geri donmeyen, alcalan bir yilan gibi ilerler. Boylece
  // bolumler (kendi icindeki spiral haric) birbirinin ustune binmez.
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const MAX_YAW = (100 * Math.PI) / 180;
  const preferredSign = (c: Cursor, r: Rng): 1 | -1 => {
    const y = wrap(c.yaw);
    if (Math.abs(y) < 0.2) return r.sign();
    return y > 0 ? -1 : 1;
  };

  const place = (type: SegmentType, label: string): boolean => {
    const builder = type === "turn" ? buildTurn : SEGMENT_BUILDERS[type];
    if (!builder) throw new Error(`Bilinmeyen bolum: ${type}`);
    const color = nextColor();
    for (let v = 0; v < 10; v++) {
      const r = rng.fork(`${label}:${v}`);
      const sign = preferredSign(cursor, r);
      const snap = b.snapshot();
      const segIdx = b.segIndex;
      b.beginSegment(type, color);
      const occFrom = b.occupancy.length;
      const end = builder(b, cursor, ctxFor(r, (v >= 6 && v % 2 ? -sign : sign) as 1 | -1, color));
      b.endSegment();
      if (Math.abs(wrap(end.yaw)) <= MAX_YAW && !b.conflicts(occFrom)) {
        cursor = end;
        return true;
      }
      b.rollback(snap);
      b.segIndex = segIdx;
    }
    return false;
  };

  const plan = planFeatures(rng.fork("plan"), cfg, lengthScale);
  place("ramp", "intro");
  plan.forEach((type, i) => {
    if (!place(type, `f${i}`)) {
      // cakisma: once bir viraj ile yon degistirip tekrar dene
      if (!(place("turn", `fix${i}`) && place(type, `f${i}b`))) warnings.push(`${type} yerlestirilemedi`);
    }
    if (i < plan.length - 1) {
      const r = rng.fork(`conn${i}`);
      const k = Math.min(1, lengthScale);
      if (r.chance(0.5 * k + 0.1)) place("turn", `c${i}`);
      else if (r.chance(0.45 * k)) place("ramp", `c${i}`);
    }
  });
  place("ramp", "outro");
  const colorF = nextColor();
  b.beginSegment("finish", colorF);
  buildFinish(b, cursor, ctxFor(rng.fork("finish"), 1, colorF));
  b.endSegment();

  // ilerleme yolu: 0.25 birim araliklarla yeniden ornekle
  const dense = resample(b.path, 0.25);
  const pathS: number[] = [0];
  for (let i = 1; i < dense.length; i++) pathS.push(pathS[i - 1] + dense[i].distanceTo(dense[i - 1]));
  // bolum sinirlarini yeni yola esle
  const rawS: number[] = [0];
  for (let i = 1; i < b.path.length; i++) rawS.push(rawS[i - 1] + b.path[i].distanceTo(b.path[i - 1]));
  const fin = out.finish!;
  let finI = 0;
  let best = Infinity;
  dense.forEach((p, i) => {
    const d = p.distanceTo(fin.pos);
    if (d < best) {
      best = d;
      finI = i;
    }
  });
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  dense.forEach((p) => {
    min.min(p);
    max.max(p);
  });

  const spec: TrackSpec = {
    width: b.W,
    bodies: b.bodies,
    path: dense.map(v3),
    pathS: pathS.map((s) => Math.round(s * 1000) / 1000),
    finishS: pathS[finI],
    finishPos: v3(fin.pos),
    finishTangent: v3(fin.t),
    finishLateral: v3(fin.l),
    startSlots: out.startSlots as V3[],
    segments: b.segments.map((s) => ({ ...s, sStart: Math.round(s.sStart * 100) / 100, sEnd: Math.round(s.sEnd * 100) / 100 })),
    bounds: { min: v3(min), max: v3(max) },
  };
  return { spec, plan, warnings };
};
