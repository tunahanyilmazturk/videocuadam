/**
 * Rapier ile fizik "bake" (yalnizca Node). Simulasyon bir kez, sabit zaman
 * adimiyla hesaplanir ve kaydedilir; render sirasinda fizik yeniden
 * calistirilmaz. Kazanan onceden belirlenmez: tum bilyeler ayni fizik
 * parametrelerine sahiptir, baslangic sirasi seed ile karistirilir.
 */
import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import type { MarbleRaceConfig } from "./config";
import { poseAt } from "./track/motion";
import type { Shape, SurfaceKind, TrackSpec, V3 } from "./track/types";

export const REC_STRIDE = 8; // px py pz qx qy qz qw s

export type ImpactKind = "marble" | SurfaceKind;
export type ImpactEvent = { t: number; m: number; kind: ImpactKind; dv: number; p: V3 };

export type BakeResult = {
  recordHz: number;
  records: number;
  /** records x marbles x REC_STRIDE */
  data: Float32Array;
  finishTimes: (number | null)[];
  impacts: ImpactEvent[];
  leadChanges: { t: number; m: number }[];
  winner: number;
  winnerTime: number;
  simEnd: number;
  nudges: number;
  respawns: number;
};

const SURFACE: Record<SurfaceKind, { friction: number; restitution: number }> = {
  track: { friction: 1, restitution: 1 },
  metal: { friction: 0.6, restitution: 1.25 },
  glass: { friction: 0.4, restitution: 1.1 },
  rubber: { friction: 1.4, restitution: 0.6 },
};

let ready: Promise<void> | null = null;
export const initRapier = () => (ready ??= RAPIER.init());

const colliderDesc = (shape: Shape): RAPIER.ColliderDesc => {
  switch (shape.type) {
    case "box":
      return RAPIER.ColliderDesc.cuboid(shape.size[0] / 2, shape.size[1] / 2, shape.size[2] / 2);
    case "cylinder":
      return RAPIER.ColliderDesc.cylinder(shape.height / 2, shape.radius);
    case "ball":
      return RAPIER.ColliderDesc.ball(shape.radius);
    case "mesh":
      return RAPIER.ColliderDesc.trimesh(new Float32Array(shape.vertices), new Uint32Array(shape.indices));
  }
};

/** Yol uzerinde pencereli en yakin nokta: ilerleme (s) ve uzaklik. */
export class PathTracker {
  constructor(
    private path: V3[],
    private pathS: number[],
  ) {}
  locate(p: { x: number; y: number; z: number }, hint: number, back = 10, fwd = 70): { i: number; s: number; d: number } {
    const n = this.path.length;
    let bestI = hint;
    let bestD = Infinity;
    const i0 = Math.max(0, hint - back);
    const i1 = Math.min(n - 1, hint + fwd);
    for (let i = i0; i <= i1; i++) {
      const q = this.path[i];
      const dx = q[0] - p.x;
      const dy = q[1] - p.y;
      const dz = q[2] - p.z;
      const d = dx * dx + dy * dy * 1.4 + dz * dz;
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    // segment uzerine izdusum ile ince ilerleme
    let s = this.pathS[bestI];
    const j = bestI < n - 1 ? bestI + 1 : bestI;
    if (j !== bestI) {
      const a = this.path[bestI];
      const b = this.path[j];
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const ap = [p.x - a[0], p.y - a[1], p.z - a[2]];
      const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      const k = Math.max(-0.5, Math.min(1, (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / len2));
      s += k * Math.sqrt(len2);
    }
    return { i: bestI, s, d: Math.sqrt(bestD) };
  }
}

export const rankOrder = (progress: ArrayLike<number>, finish: (number | null)[]): number[] => {
  const idx = Array.from({ length: progress.length }, (_, i) => i);
  return idx.sort((a, b) => {
    const fa = finish[a];
    const fb = finish[b];
    if (fa != null && fb != null) return fa - fb || a - b;
    if (fa != null) return -1;
    if (fb != null) return 1;
    return progress[b] - progress[a] || a - b;
  });
};

export const bakeRace = async (
  track: TrackSpec,
  cfg: MarbleRaceConfig,
  slotOrder: number[],
  opts: { log?: (s: string) => void; afterWinner?: number } = {},
): Promise<BakeResult> => {
  await initRapier();
  const P = cfg.physics;
  const N = cfg.marbleCount;
  const dt = 1 / P.stepHz;
  const stride = Math.round(P.stepHz / P.recordHz);
  const world = new RAPIER.World({ x: 0, y: -P.gravity, z: 0 });
  world.timestep = dt;
  world.integrationParameters.numSolverIterations = 6;
  world.integrationParameters.maxCcdSubsteps = 2;
  const surfaceOf = new Map<number, SurfaceKind>();

  // --- parkur govdeleri
  const kinematic: { spec: (typeof track.bodies)[number]; body: RAPIER.RigidBody }[] = [];
  const T0 = -0.8; // isinma: bilyeler kapinin arkasinda yerlesir
  for (const b of track.bodies) {
    if (!b.colliders.length) continue;
    const pose = poseAt(b, T0);
    const desc = (b.motion ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.fixed())
      .setTranslation(...pose.position)
      .setRotation({ x: pose.rotation[0], y: pose.rotation[1], z: pose.rotation[2], w: pose.rotation[3] });
    const body = world.createRigidBody(desc);
    for (const c of b.colliders) {
      const s = SURFACE[c.surface];
      const cd = colliderDesc(c.shape)
        .setTranslation(...c.offset)
        .setRotation({ x: c.rotation[0], y: c.rotation[1], z: c.rotation[2], w: c.rotation[3] })
        .setFriction(c.friction ?? P.trackFriction * s.friction)
        .setRestitution(c.restitution ?? Math.min(0.95, P.trackRestitution * s.restitution));
      const col = world.createCollider(cd, body);
      surfaceOf.set(col.handle, c.surface);
    }
    if (b.motion) kinematic.push({ spec: b, body });
  }

  // --- bilyeler (hepsi ozdes)
  const marbles: RAPIER.RigidBody[] = [];
  const marbleOf = new Map<number, number>();
  const mass = P.marbleDensity * (4 / 3) * Math.PI * P.marbleRadius ** 3;
  for (let m = 0; m < N; m++) {
    const p = track.startSlots[slotOrder[m]];
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p[0], p[1], p[2])
        .setCcdEnabled(true)
        .setLinearDamping(P.linearDamping)
        .setAngularDamping(P.angularDamping),
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.ball(P.marbleRadius)
        .setDensity(P.marbleDensity)
        .setFriction(P.marbleFriction)
        .setRestitution(P.marbleRestitution)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(mass * P.gravity * 2.5),
      body,
    );
    marbleOf.set(col.handle, m);
    marbles.push(body);
  }

  const queue = new RAPIER.EventQueue(true);
  const tracker = new PathTracker(track.path, track.pathS);
  const hint = new Array(N).fill(0);
  const progress = new Float64Array(N);
  const bestS = new Float64Array(N);
  const lastGain = new Float64Array(N);
  const finishTimes: (number | null)[] = new Array(N).fill(null);
  const impacts: ImpactEvent[] = [];
  const lastPair = new Map<string, number>();
  const prevPairs = new Set<string>();
  const leadChanges: { t: number; m: number }[] = [];
  let leader = -1;
  let candidate = -1;
  let candidateSince = 0;
  let nudges = 0;
  let respawns = 0;

  const recs: Float32Array[] = [];
  const afterWinner = opts.afterWinner ?? 8;
  let winnerTime = Infinity;
  let step = Math.round(T0 / dt);
  const minY = track.bounds.min[1] - 6;

  for (;;) {
    const t = step * dt;
    const tNext = t + dt;
    for (const k of kinematic) {
      const pose = poseAt(k.spec, tNext);
      k.body.setNextKinematicTranslation({ x: pose.position[0], y: pose.position[1], z: pose.position[2] });
      k.body.setNextKinematicRotation({ x: pose.rotation[0], y: pose.rotation[1], z: pose.rotation[2], w: pose.rotation[3] });
    }
    world.step(queue);
    step++;
    const now = step * dt;

    // --- carpisma olaylari (ses icin)
    const pairsNow = new Set<string>();
    queue.drainContactForceEvents((e) => {
      const h1 = e.collider1();
      const h2 = e.collider2();
      const m1 = marbleOf.get(h1);
      const m2 = marbleOf.get(h2);
      const m = m1 ?? m2;
      if (m == null) return;
      const other = m1 != null ? h2 : h1;
      const kind: ImpactKind = marbleOf.has(other) ? "marble" : surfaceOf.get(other) ?? "track";
      const key = h1 < h2 ? `${h1}:${h2}` : `${h2}:${h1}`;
      pairsNow.add(key);
      if (now < 0 || prevPairs.has(key)) return; // yalnizca yeni temaslar = darbe
      const dv = (e.totalForceMagnitude() * dt) / mass;
      if (dv < 0.35) return;
      if ((lastPair.get(key) ?? -1) > now - 0.05) return;
      lastPair.set(key, now);
      const p = marbles[m].translation();
      impacts.push({ t: round(now, 4), m, kind, dv: round(dv, 3), p: [round(p.x, 2), round(p.y, 2), round(p.z, 2)] });
    });
    prevPairs.clear();
    pairsNow.forEach((k) => prevPairs.add(k));

    // --- ilerleme, bitis, takilma/dusme korumasi
    for (let m = 0; m < N; m++) {
      const body = marbles[m];
      const p = body.translation();
      const loc = tracker.locate(p, hint[m]);
      hint[m] = loc.i;
      progress[m] = loc.s;
      if (finishTimes[m] == null && loc.s >= track.finishS && now > 0) {
        const v = body.linvel();
        const speed = Math.max(0.5, Math.hypot(v.x, v.y, v.z));
        finishTimes[m] = round(now - (loc.s - track.finishS) / speed, 5);
        if (finishTimes[m]! < winnerTime) winnerTime = finishTimes[m]!;
      }
      if (now <= 0 || finishTimes[m] != null) continue;
      if (loc.s > bestS[m] + 0.3) {
        bestS[m] = loc.s;
        lastGain[m] = now;
      }
      // parkurdan cikti: son kontrol noktasina geri koy (herkes icin ayni kural)
      if (p.y < minY || loc.d > 5.5) {
        const q = track.path[Math.max(0, loc.i - 4)];
        body.setTranslation({ x: q[0], y: q[1] + 0.3, z: q[2] }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        lastGain[m] = now;
        respawns++;
        continue;
      }
      // 2.5 sn ilerleyemedi: yol yonunde kucuk itme
      if (now - lastGain[m] > 2.5) {
        const a = track.path[loc.i];
        const b = track.path[Math.min(track.path.length - 1, loc.i + 2)];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const dz = b[2] - a[2];
        const l = Math.hypot(dx, dy, dz) || 1;
        const k = mass * 2.2;
        body.applyImpulse({ x: (dx / l) * k, y: (dy / l) * k + mass * 1.5, z: (dz / l) * k }, true);
        lastGain[m] = now;
        nudges++;
      }
    }

    // --- lider takibi (histerezisli)
    if (now > 0) {
      const order = rankOrder(progress, finishTimes);
      const top = order[0];
      if (leader < 0) {
        leader = top;
      } else if (top !== leader) {
        if (candidate !== top) {
          candidate = top;
          candidateSince = now;
        } else if (now - candidateSince > 0.35 || finishTimes[top] != null) {
          leader = top;
          leadChanges.push({ t: round(candidateSince, 3), m: top });
          candidate = -1;
        }
      } else candidate = -1;
    }

    // --- kayit
    if (now >= 0 && step % stride === 0) {
      const rec = new Float32Array(N * REC_STRIDE);
      for (let m = 0; m < N; m++) {
        const p = marbles[m].translation();
        const q = marbles[m].rotation();
        rec.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, progress[m]], m * REC_STRIDE);
      }
      recs.push(rec);
    }

    const allDone = finishTimes.every((f) => f != null);
    if ((allDone && now > winnerTime + 2) || now > winnerTime + afterWinner || now > P.maxSimTime) break;
  }

  queue.free();
  world.free();
  const data = new Float32Array(recs.length * N * REC_STRIDE);
  recs.forEach((r, i) => data.set(r, i * N * REC_STRIDE));
  const order = rankOrder(progress, finishTimes);
  return {
    recordHz: P.stepHz / stride,
    records: recs.length,
    data,
    finishTimes,
    impacts,
    leadChanges,
    winner: order[0],
    winnerTime: Number.isFinite(winnerTime) ? winnerTime : Infinity,
    simEnd: (recs.length - 1) / (P.stepHz / stride),
    nudges,
    respawns,
  };
};

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
