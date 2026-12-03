/**
 * Render ve ses icin ortak veri bicimi + ornekleyiciler. Saf TypeScript:
 * hem Node'da hem tarayicida calisir.
 */
import type { Timeline } from "../../core/timeline";
import type { ArenaSpec } from "./arena";
import type { DropEvent, Elimination } from "./bake";
import type { TeamColor, Theme } from "./config";

export const CAM_STRIDE = 7; // px py pz tx ty tz fov
export const BALL_STRIDE = 8; // px py pz qx qy qz qw alive
export const BODY_STRIDE = 7; // px py pz qx qy qz qw

export type LbsRun = {
  version: 1;
  simId: "last-ball-standing";
  runId: string;
  seed: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  timeline: Timeline;
  arena: ArenaSpec;
  theme: Theme;
  teams: TeamColor[];
  teamOf: number[];
  ballCount: number;
  ballRadius: number;
  recordHz: number;
  records: number;
  bodyIds: number[];
  eliminations: Elimination[];
  drops: DropEvent[];
  /** her takimin tamamen elendigi an (sim zamani) */
  teamOut: (number | null)[];
  winner: number;
  winnerTeam: number;
  winnerTime: number;
  files: { balls: string; bodies: string; camera: string; audio: string };
  stats: Record<string, unknown>;
};

const slerpInto = (out: Float32Array, o: number, a: Float32Array, ai: number, b: Float32Array, bi: number, k: number) => {
  let bx = b[bi];
  let by = b[bi + 1];
  let bz = b[bi + 2];
  let bw = b[bi + 3];
  const ax = a[ai];
  const ay = a[ai + 1];
  const az = a[ai + 2];
  const aw = a[ai + 3];
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    dot = -dot;
  }
  // kisa araliklarda normalize-lerp yeterli
  let x = ax + (bx - ax) * k;
  let y = ay + (by - ay) * k;
  let z = az + (bz - az) * k;
  let w = aw + (bw - aw) * k;
  const l = Math.hypot(x, y, z, w) || 1;
  out[o] = x / l;
  out[o + 1] = y / l;
  out[o + 2] = z / l;
  out[o + 3] = w / l;
};

/** records x count x stride bicimindeki poz verisini zamana gore ornekler. */
export class PoseSampler {
  readonly out: Float32Array;
  constructor(
    readonly data: Float32Array,
    readonly count: number,
    readonly stride: number,
    readonly hz: number,
    readonly records: number,
  ) {
    this.out = new Float32Array(count * stride);
  }
  at(t: number): Float32Array {
    const f = Math.max(0, Math.min(this.records - 1, t * this.hz));
    const i0 = Math.floor(f);
    const i1 = Math.min(this.records - 1, i0 + 1);
    const k = f - i0;
    const n = this.count * this.stride;
    const A = i0 * n;
    const B = i1 * n;
    const d = this.data;
    for (let m = 0; m < this.count; m++) {
      const o = m * this.stride;
      for (let j = 0; j < 3; j++) this.out[o + j] = d[A + o + j] + (d[B + o + j] - d[A + o + j]) * k;
      slerpInto(this.out, o + 3, d, A + o + 3, d, B + o + 3, k);
      for (let j = 7; j < this.stride; j++) this.out[o + j] = k < 0.5 ? d[A + o + j] : d[B + o + j];
    }
    return this.out;
  }
}

export const ballSampler = (data: Float32Array, run: Pick<LbsRun, "ballCount" | "recordHz" | "records">) => new PoseSampler(data, run.ballCount, BALL_STRIDE, run.recordHz, run.records);
export const bodySampler = (data: Float32Array, run: Pick<LbsRun, "bodyIds" | "recordHz" | "records">) => new PoseSampler(data, run.bodyIds.length, BODY_STRIDE, run.recordHz, run.records);

/** t anina kadar elenen toplar sayilarak hayatta kalan ve takim sayilari. */
export const countsAt = (run: Pick<LbsRun, "eliminations" | "teamOf" | "teams" | "ballCount">, t: number) => {
  const perTeam = new Array(run.teams.length).fill(0);
  for (const team of run.teamOf) perTeam[team]++;
  let alive = run.ballCount;
  for (const e of run.eliminations) {
    if (e.t > t) break;
    alive--;
    perTeam[e.team]--;
  }
  return { alive, perTeam };
};
