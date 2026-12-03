/**
 * Hayatta Kalma Arenasi fizik bake'i (yalnizca Node, Rapier deterministik).
 *
 * Adalet: tum toplar ozdes (yaricap, yogunluk, surtunme, sekme). Takim rengi
 * fizigi etkilemez. Dogus noktalari seed ile karistirilir.
 *
 * Zorluk denetleyicisi: hayatta kalan sayisi hedef egrinin uzerindeyse
 * kollar hizlanir, egim artar, zemin dilimleri daha sik duser. Bu karar
 * yalnizca TOPLAM hayatta kalan sayisina bakar, hangi topun/rengin kazanacagina
 * asla bakmaz; tum toplar icin ayni sekilde uygulanir.
 *
 * Dogrulama: tek kazanan olusmazsa, son iki top ayni anda duserse, kazanan
 * zemin uzerinde kalmazsa veya sure asilirsa deneme gecersiz sayilir.
 */
import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { type ArenaBody, type ArenaSpec, fenceHull, type HammerBody, ID, type Q, qAxis, qInv, qMul, qRot, type TileBody, tileCentroid, tileHull, type V3 } from "./arena";
import type { LastBallConfig } from "./config";

import { BALL_STRIDE, BODY_STRIDE } from "./run";

export const CTRL_STRIDE = 4; // armSpeed tiltDeg alive pressure

export type ContactKind = "ball" | "floor" | "ice" | "arm" | "hammer" | "hub";
export type Impact = { t: number; b: number; kind: ContactKind; dv: number; p: V3 };
export type Elimination = { t: number; b: number; team: number; p: V3 };
export type DropEvent = { id: number; ring: 1 | 2; warnAt: number; dropAt: number };

export type BakeResult = {
  ok: boolean;
  reason: string;
  recordHz: number;
  records: number;
  balls: Float32Array;
  bodies: Float32Array;
  bodyIds: number[];
  ctrl: Float32Array;
  impacts: Impact[];
  eliminations: Elimination[];
  drops: DropEvent[];
  swings: { t: number; id: number }[];
  winner: number;
  winnerTime: number;
  simEnd: number;
  stuckWarnings: number;
};

let ready: Promise<void> | null = null;
const initRapier = () => (ready ??= RAPIER.init());

export const rotY = (ang: number): Q => qAxis([0, 1, 0], -ang);
const WARN = 0.9;
const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

type Pose = { p: V3; q: Q };

/** Dilimin dusme donusumu (egimden once, arena koordinatlarinda). */
export const tileDrop = (t: TileBody, warnAt: number | null, dropAt: number | null, now: number, gravity: number): { R: Q; c: V3; d: V3 } => {
  const c = tileCentroid(t);
  if (warnAt == null || now < warnAt) return { R: ID, c, d: [0, 0, 0] };
  if (dropAt == null || now < dropAt) {
    const k = Math.min(1, (now - warnAt) / WARN);
    return { R: ID, c, d: [0, 0.014 * Math.sin((now - warnAt) * Math.PI * 2 * 15) * k, 0] };
  }
  const tau = now - dropAt;
  const a = (t.a0 + t.a1) / 2;
  const R = qAxis([-Math.sin(a), 0, Math.cos(a)], -Math.min(2.2, 1.6 * tau * tau + 0.5 * tau));
  return { R, c, d: [Math.cos(a) * tau * 0.4, -0.5 * gravity * 0.85 * tau * tau, Math.sin(a) * tau * 0.4] };
};

const composeTile = (Qt: Q, dr: { R: Q; c: V3; d: V3 }): Pose => {
  const Rc = qRot(dr.R, dr.c);
  const local: V3 = [dr.c[0] + dr.d[0] - Rc[0], dr.c[1] + dr.d[1] - Rc[1], dr.c[2] + dr.d[2] - Rc[2]];
  return { p: qRot(Qt, local), q: qMul(Qt, dr.R) };
};

export const composeHammer = (Qt: Q, dr: { R: Q; c: V3; d: V3 }, h: HammerBody, swing: number): Pose => {
  const rel: V3 = [h.pivot[0] - dr.c[0], h.pivot[1] - dr.c[1], h.pivot[2] - dr.c[2]];
  const rr = qRot(dr.R, rel);
  const local: V3 = [rr[0] + dr.c[0] + dr.d[0], rr[1] + dr.c[1] + dr.d[1], rr[2] + dr.c[2] + dr.d[2]];
  return { p: qRot(Qt, local), q: qMul(qMul(Qt, dr.R), rotY(h.base + h.amp * Math.sin(swing))) };
};

const capsuleAlong = (ang: number): Q => qMul(rotY(ang), qAxis([0, 0, 1], -Math.PI / 2));

export const bakeArena = async (arena: ArenaSpec, cfg: LastBallConfig, teamOf: number[], opts: { targetRace: number; log?: (s: string) => void }): Promise<BakeResult> => {
  await initRapier();
  const P = cfg.physics;
  const N = cfg.ballCount;
  const dt = 1 / P.stepHz;
  const stride = Math.round(P.stepHz / P.recordHz);
  const T = opts.targetRace;
  const diff = arena.difficulty;

  const world = new RAPIER.World({ x: 0, y: -P.gravity, z: 0 });
  world.timestep = dt;
  world.integrationParameters.numSolverIterations = 4;
  world.integrationParameters.maxCcdSubsteps = 1;
  const kindOf = new Map<number, ContactKind>();

  // --- arena govdeleri (hepsi kinematik: egim ve dusme icin)
  const live = arena.bodies.filter((b) => !(b.kind === "tile" && b.hole));
  const rb = new Map<number, RAPIER.RigidBody>();
  const addCol = (body: RAPIER.RigidBody, desc: RAPIER.ColliderDesc | null, kind: ContactKind, friction: number, restitution: number, minFriction = false) => {
    if (!desc) throw new Error("collider olusturulamadi");
    desc.setFriction(friction).setRestitution(restitution);
    if (minFriction) desc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    const c = world.createCollider(desc, body);
    kindOf.set(c.handle, kind);
  };
  for (const b of live) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    rb.set(b.id, body);
    if (b.kind === "disk") {
      addCol(body, RAPIER.ColliderDesc.cylinder((b.top - b.bottom) / 2, b.r).setTranslation(0, (b.top + b.bottom) / 2, 0), "floor", 0.6, 0.3);
    } else if (b.kind === "tile") {
      const d = RAPIER.ColliderDesc.convexHull(new Float32Array(tileHull(b)));
      if (b.ice) addCol(body, d, "ice", 0.02, 0.2, true);
      else addCol(body, d, "floor", 0.6, 0.3);
      if (b.ring === 2) addCol(body, RAPIER.ColliderDesc.convexHull(new Float32Array(fenceHull(b))), "floor", 0.3, 0.4);
    } else if (b.kind === "arms") {
      const hubH = b.hubTop - b.segs[0].y;
      addCol(body, RAPIER.ColliderDesc.cylinder(hubH / 2, b.hubR).setTranslation(0, b.segs[0].y + hubH / 2, 0), "hub", 0.2, 0.5);
      addCol(body, RAPIER.ColliderDesc.ball(b.hubR).setTranslation(0, b.hubTop, 0), "hub", 0.2, 0.5);
      for (let j = 0; j < b.count; j++) {
        const ang = (Math.PI * 2 * j) / b.count;
        const dir: V3 = [Math.cos(ang), 0, Math.sin(ang)];
        for (const s of b.segs) {
          const len = s.r1 - s.r0;
          const mid = (s.r0 + s.r1) / 2;
          const q = capsuleAlong(ang);
          addCol(
            body,
            RAPIER.ColliderDesc.capsule(Math.max(0.05, len / 2 - b.capR), b.capR)
              .setTranslation(dir[0] * mid, s.y + b.capR + 0.03, dir[2] * mid)
              .setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }),
            "arm",
            0.15,
            0.5,
          );
        }
        // katman gecisindeki dikey baglanti
        const s1 = b.segs[1];
        const qy = rotY(ang);
        addCol(
          body,
          RAPIER.ColliderDesc.cuboid(0.12, (b.segs[0].y + 0.5 - s1.y) / 2, b.capR)
            .setTranslation(dir[0] * s1.r0, (b.segs[0].y + 0.5 + s1.y) / 2, dir[2] * s1.r0)
            .setRotation({ x: qy[0], y: qy[1], z: qy[2], w: qy[3] }),
          "arm",
          0.15,
          0.5,
        );
      }
    } else if (b.kind === "hammer") {
      const qh = qAxis([1, 0, 0], Math.PI / 2);
      addCol(body, RAPIER.ColliderDesc.cylinder(0.35, 0.16).setTranslation(0, 0.35, 0), "hammer", 0.3, 0.6);
      addCol(body, RAPIER.ColliderDesc.cuboid(b.length / 2, 0.07, 0.07).setTranslation(b.length / 2, 0.5, 0), "hammer", 0.3, 0.6);
      addCol(
        body,
        RAPIER.ColliderDesc.cylinder(b.headLen / 2, b.headR)
          .setTranslation(b.length, b.headR + 0.03, 0)
          .setRotation({ x: qh[0], y: qh[1], z: qh[2], w: qh[3] }),
        "hammer",
        0.3,
        0.75,
      );
    }
  }

  // --- toplar (ozdes)
  const balls: (RAPIER.RigidBody | null)[] = [];
  const ballOf = new Map<number, number>();
  const mass = P.ballDensity * (4 / 3) * Math.PI * P.ballRadius ** 3;
  for (let i = 0; i < N; i++) {
    const p = arena.spawn[i];
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p[0], p[1], p[2])
        .setCcdEnabled(true)
        .setCanSleep(false)
        .setLinearDamping(P.linearDamping)
        .setAngularDamping(P.angularDamping),
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.ball(P.ballRadius)
        .setDensity(P.ballDensity)
        .setFriction(P.friction)
        .setRestitution(P.restitution)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(mass * P.gravity * 2),
      body,
    );
    ballOf.set(col.handle, i);
    balls.push(body);
  }

  // --- durum
  const tiles = live.filter((b): b is TileBody => b.kind === "tile");
  const hammers = live.filter((b): b is HammerBody => b.kind === "hammer");
  const arms = live.find((b) => b.kind === "arms") as Extract<ArenaBody, { kind: "arms" }> | undefined;
  const warnAt = new Map<number, number>();
  const dropAt = new Map<number, number>();
  const drops: DropEvent[] = [];
  const ringQueue = (ring: 1 | 2, start: number) => {
    const list = tiles.filter((t) => t.ring === ring).sort((a, b) => a.index - b.index);
    const n = arena.bodies.filter((b) => b.kind === "tile" && b.ring === ring).length;
    // baslangic dilimden itibaren iki yone dogru (yelpaze gibi) sirala
    return list.sort((a, b) => {
      const da = Math.min((a.index - start + n) % n, (start - a.index + n) % n);
      const db = Math.min((b.index - start + n) % n, (start - b.index + n) % n);
      return da - db || a.index - b.index;
    });
  };
  const queues: Record<1 | 2, TileBody[]> = { 2: ringQueue(2, arena.dropOrder.outerStart), 1: ringQueue(1, arena.dropOrder.middleStart) };
  const ringStart: Record<1 | 2, number> = { 2: 0.24 * T, 1: 0.55 * T };
  const ringWindow: Record<1 | 2, number> = { 2: 0.24 * T, 1: 0.18 * T };
  const lastDrop: Record<1 | 2, number> = { 2: -1e9, 1: -1e9 };

  const alive = new Uint8Array(N).fill(1);
  const removed = new Uint8Array(N);
  let aliveCount = N;
  const eliminations: Elimination[] = [];
  const impacts: Impact[] = [];
  const swings: { t: number; id: number }[] = [];
  const prevPairs = new Set<string>();
  const lastPair = new Map<string, number>();

  let armAngle = arms?.angle0 ?? 0;
  let armSpeed = diff.armSpeed * 0.6;
  let alpha = 0; // derece
  let psi = arena.tilt.psi0;
  const hPhase = hammers.map((h) => h.phase);
  const hPrevSin = hammers.map((h) => Math.sin(h.phase));
  let pressure = 0;
  let winner = -1;
  let winnerTime = Infinity;
  let failReason = "";
  let stuckWarnings = 0;

  const recBalls: Float32Array[] = [];
  const recBodies: Float32Array[] = [];
  const recCtrl: number[] = [];
  const bodyIds = live.map((b) => b.id);
  const ballRec = new Float32Array(N * BALL_STRIDE);
  const hideY = -60;

  const poseOf = (b: ArenaBody, Qt: Q, now: number): Pose => {
    if (b.kind === "disk") return { p: [0, 0, 0], q: Qt };
    if (b.kind === "arms") return { p: [0, 0, 0], q: qMul(Qt, rotY(armAngle)) };
    if (b.kind === "tile") return composeTile(Qt, tileDrop(b, warnAt.get(b.id) ?? null, dropAt.get(b.id) ?? null, now, P.gravity));
    const host = arena.bodies[b.host] as TileBody;
    const k = hammers.indexOf(b);
    return composeHammer(Qt, tileDrop(host, warnAt.get(host.id) ?? null, dropAt.get(host.id) ?? null, now, P.gravity), b, hPhase[k]);
  };

  const record = (Qt: Q, now: number) => {
    const bodyRec = new Float32Array(live.length * BODY_STRIDE);
    live.forEach((b, i) => {
      const ps = poseOf(b, Qt, now);
      bodyRec.set([ps.p[0], ps.p[1], ps.p[2], ps.q[0], ps.q[1], ps.q[2], ps.q[3]], i * BODY_STRIDE);
    });
    recBodies.push(bodyRec);
    for (let i = 0; i < N; i++) {
      const body = balls[i];
      if (!body) {
        ballRec.set([0, hideY, 0, 0, 0, 0, 1, 0], i * BALL_STRIDE);
        continue;
      }
      const p = body.translation();
      const q = body.rotation();
      ballRec.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, alive[i]], i * BALL_STRIDE);
    }
    recBalls.push(ballRec.slice());
    recCtrl.push(armSpeed, alpha, aliveCount, pressure);
  };

  const TAU = Math.PI * 2;
  const norm = (a: number) => ((a % TAU) + TAU) % TAU;
  const tileCounts = (Qt: Q) => {
    const Qi = qInv(Qt);
    const perTile = new Map<number, number>();
    let doomed = 0;
    for (let i = 0; i < N; i++) {
      const body = balls[i];
      if (!body || !alive[i]) continue;
      const p = body.translation();
      const lp = qRot(Qi, [p.x, p.y, p.z]);
      const r = Math.hypot(lp[0], lp[2]);
      if (r < arena.r1) continue;
      const a = norm(Math.atan2(lp[2], lp[0]));
      const ring = r < arena.r2 ? 1 : 2;
      const t = tiles.find((x) => x.ring === ring && norm(a - x.a0) <= norm(x.a1 - x.a0) + 0.02);
      if (!t) continue;
      if (warnAt.has(t.id)) doomed++;
      else perTile.set(t.id, (perTile.get(t.id) ?? 0) + 1);
    }
    return { perTile, doomed };
  };

  const queue = new RAPIER.EventQueue(true);
  const maxTime = T + 16;
  const post = cfg.finish.afterWinner + 2.6;
  let step = 0;
  let Qt: Q = ID;

  // t=0 pozlari
  for (const b of live) {
    const ps = poseOf(b, Qt, 0);
    rb.get(b.id)!.setTranslation({ x: ps.p[0], y: ps.p[1], z: ps.p[2] }, true);
    rb.get(b.id)!.setRotation({ x: ps.q[0], y: ps.q[1], z: ps.q[2], w: ps.q[3] }, true);
  }
  record(Qt, 0);

  for (;;) {
    const now = (step + 1) * dt;
    const done = winner >= 0;

    // --- denetleyici (yalnizca toplam hayatta kalan sayisina bakar)
    const target = now < T ? 1 + (N - 1) * Math.pow(1 - now / T, 1.35) : 1;
    const raw = (aliveCount - target) / Math.max(3, 0.12 * N);
    pressure += (raw - pressure) * Math.min(1, dt / 1.2);
    const late = now > T ? (now - T) * 0.22 : 0;
    const g = Math.max(0.7, Math.min(2.6, 1 + 0.9 * pressure + late)) * diff.aggression;
    const wantArm = done ? 0 : Math.min(2.4, diff.armSpeed * g);
    if (done) armSpeed = Math.max(0, armSpeed - 5 * dt);
    else armSpeed += Math.max(-0.6 * dt, Math.min(0.6 * dt, wantArm - armSpeed));
    const wantTilt = done ? 0 : pressure > 0 ? Math.min(7, arena.tilt.base * g + late * 2) : arena.tilt.base * 0.4;
    alpha += Math.max(-6 * dt, Math.min(4 * dt, wantTilt - alpha)) * (done ? 1.5 : 1);
    psi += arena.tilt.spin * (1 + 0.4 * Math.max(0, pressure)) * dt;
    armAngle += (arms?.dir ?? 1) * armSpeed * dt;
    hammers.forEach((h, k) => {
      const sp = done ? Math.max(0, 1 - (now - winnerTime) * 3.5) : Math.min(1.8, 0.75 + 0.35 * g);
      hPhase[k] += ((Math.PI * 2) / h.period) * sp * dt;
      const s = Math.sin(hPhase[k]);
      if (Math.sign(s) !== Math.sign(hPrevSin[k]) && !removedHost(h)) swings.push({ t: round(now, 3), id: h.id });
      hPrevSin[k] = s;
    });
    Qt = qAxis([Math.cos(psi), 0, Math.sin(psi)], (alpha * Math.PI) / 180);

    // --- zemin dusmeleri: dalga sirasiyla, ama guvenlik kuralli. Bir dilim
    // ancak dustugunde arenada yeterli top kalacaksa (hedef egriye yakin ve
    // en az 2) dusurulur; boylece kazanani asla cokme belirlemez.
    if (!done) {
      for (const ring of [2, 1] as const) {
        const q = queues[ring];
        if (!q.length || now < ringStart[ring]) continue;
        if (ring === 1 && queues[2].length > 2) continue;
        const nTiles = arena.bodies.filter((b) => b.kind === "tile" && b.ring === ring).length;
        const interval = ringWindow[ring] / nTiles / Math.max(0.6, g);
        if (now - lastDrop[ring] < interval) continue;
        const { perTile, doomed } = tileCounts(Qt);
        const overdue = now > ringStart[ring] + ringWindow[ring] * 1.6;
        const endgame = aliveCount <= 6 && now > 0.8 * T;
        const need = endgame ? 2 : Math.max(2, Math.floor(target * (overdue ? 0.5 : 0.85)));
        for (let k = 0; k < Math.min(4, q.length); k++) {
          const t = q[k];
          const c = perTile.get(t.id) ?? 0;
          if (c > 0 && aliveCount - doomed - c < need) continue;
          q.splice(k, 1);
          warnAt.set(t.id, now);
          dropAt.set(t.id, now + WARN);
          drops.push({ id: t.id, ring, warnAt: round(now, 4), dropAt: round(now + WARN, 4) });
          lastDrop[ring] = now;
          break;
        }
      }
    }

    for (const b of live) {
      const ps = poseOf(b, Qt, now);
      const body = rb.get(b.id)!;
      body.setNextKinematicTranslation({ x: ps.p[0], y: ps.p[1], z: ps.p[2] });
      body.setNextKinematicRotation({ x: ps.q[0], y: ps.q[1], z: ps.q[2], w: ps.q[3] });
    }
    world.step(queue);
    step++;

    // --- darbe olaylari (ses)
    const pairsNow = new Set<string>();
    queue.drainContactForceEvents((e) => {
      const h1 = e.collider1();
      const h2 = e.collider2();
      const b1 = ballOf.get(h1);
      const b2 = ballOf.get(h2);
      const b = b1 ?? b2;
      if (b == null) return;
      const other = b1 != null ? h2 : h1;
      const kind: ContactKind = ballOf.has(other) ? "ball" : kindOf.get(other) ?? "floor";
      const key = h1 < h2 ? `${h1}:${h2}` : `${h2}:${h1}`;
      pairsNow.add(key);
      if (prevPairs.has(key)) return;
      const dv = (e.totalForceMagnitude() * dt) / mass;
      if (dv < 0.5) return;
      if ((lastPair.get(key) ?? -1) > now - 0.06) return;
      lastPair.set(key, now);
      const p = balls[b]!.translation();
      impacts.push({ t: round(now, 4), b, kind, dv: round(dv, 3), p: [round(p.x, 2), round(p.y, 2), round(p.z, 2)] });
    });
    prevPairs.clear();
    pairsNow.forEach((k) => prevPairs.add(k));

    // --- eleme
    const Qi = qInv(Qt);
    const fallenNow: number[] = [];
    for (let i = 0; i < N; i++) {
      const body = balls[i];
      if (!body) continue;
      const p = body.translation();
      const lp = qRot(Qi, [p.x, p.y, p.z]);
      if (alive[i] && lp[1] < -1.0) fallenNow.push(i);
      if (!alive[i] && p.y < hideY + 10 && !removed[i]) {
        world.removeRigidBody(body);
        balls[i] = null;
        removed[i] = 1;
      }
    }
    if (fallenNow.length && winner < 0) {
      if (fallenNow.length >= aliveCount) {
        failReason = "son toplar ayni anda dustu (kazanan yok)";
        break;
      }
      for (const i of fallenNow) {
        alive[i] = 0;
        aliveCount--;
        const p = balls[i]!.translation();
        eliminations.push({ t: round(now, 4), b: i, team: teamOf[i], p: [round(p.x, 2), round(p.y, 2), round(p.z, 2)] });
      }
      if (aliveCount === 1) {
        winner = alive.indexOf(1);
        winnerTime = now;
        // kazanan karar aninda zeminde olmali (ayni anda dusen son iki top degil)
        {
          const wp = balls[winner]!.translation();
          const wl = qRot(qInv(Qt), [wp.x, wp.y, wp.z]);
          const v = balls[winner]!.linvel();
          if (wl[1] < P.ballRadius - 0.15 && v.y < -0.8) {
            failReason = "son iki top neredeyse ayni anda dustu";
            break;
          }
        }
        // sonuc belli: kazanan yavasca dursun (sonucu etkilemez)
        balls[winner]!.setLinearDamping(5);
        balls[winner]!.setAngularDamping(5);
        // henuz dusmemis (uyari asamasindaki) dilimleri iptal et
        for (const [id, da] of [...dropAt]) {
          if (da > now) {
            dropAt.delete(id);
            warnAt.delete(id);
            const k = drops.findIndex((d) => d.id === id);
            if (k >= 0) drops.splice(k, 1);
          }
        }
      }
    } else if (fallenNow.length && winner >= 0) {
      failReason = "kazanan top zeminden dustu";
      break;
    }

    if (step % stride === 0) record(Qt, now);

    if (winner >= 0 && now > winnerTime + post) break;
    if (now > maxTime) {
      failReason = `sure doldu, ${aliveCount} top hala arenada (sikisma veya yavas eleme)`;
      stuckWarnings++;
      break;
    }
  }

  // kazanan zeminde ve sakin mi?
  if (!failReason && winner >= 0) {
    const body = balls[winner]!;
    const p = body.translation();
    const lp = qRot(qInv(Qt), [p.x, p.y, p.z]);
    const v = body.linvel();
    if (lp[1] < -0.3 || Math.hypot(v.x, v.y, v.z) > 6) failReason = "kazanan finalde zeminde degil";
  }
  if (!failReason && winner < 0) failReason = "kazanan belirlenemedi";

  queue.free();
  world.free();

  const records = recBalls.length;
  const ballsData = new Float32Array(records * N * BALL_STRIDE);
  recBalls.forEach((r, i) => ballsData.set(r, i * N * BALL_STRIDE));
  const bodiesData = new Float32Array(records * live.length * BODY_STRIDE);
  recBodies.forEach((r, i) => bodiesData.set(r, i * live.length * BODY_STRIDE));

  return {
    ok: !failReason,
    reason: failReason,
    recordHz: P.stepHz / stride,
    records,
    balls: ballsData,
    bodies: bodiesData,
    bodyIds,
    ctrl: new Float32Array(recCtrl),
    impacts,
    eliminations,
    drops,
    swings,
    winner,
    winnerTime: Number.isFinite(winnerTime) ? round(winnerTime, 4) : Infinity,
    simEnd: (records - 1) / (P.stepHz / stride),
    stuckWarnings,
  };

  function removedHost(h: HammerBody) {
    return dropAt.has(h.host);
  }
};
