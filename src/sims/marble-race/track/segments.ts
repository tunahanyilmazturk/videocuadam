/**
 * Parkur bolumleri. Her bolum: (builder, giris imleci, rng) -> cikis imleci.
 * Yeni bir engel eklemek icin buraya bir fonksiyon yazip SEGMENT_BUILDERS'a
 * eklemek yeterlidir.
 */
import { Quaternion, Vector3 } from "three";
import type { Rng } from "../../../core/rng";
import type { SegmentType } from "../config";
import {
  arcFrames,
  boxBetween,
  type Cursor,
  type Frame,
  headingOf,
  lateralOf,
  makeFrame,
  q4,
  quatFromBasis,
  straightFrames,
  TrackBuilder,
  v3,
} from "./builder";
import type { V3 } from "./types";

export type SegCtx = {
  rng: Rng;
  color: string;
  accent: string;
  /** viraj yonu tercihi (-1 / +1) */
  turnSign: 1 | -1;
  /** uzunluk carpani */
  scale: number;
  marbleCount: number;
  gateTime: number;
  out: { startSlots?: V3[]; finish?: { pos: Vector3; t: Vector3; l: Vector3 } };
};

const DEG = Math.PI / 180;
const frameAlong = (c: Cursor, s: number, slopeDeg: number): Frame => {
  const h = headingOf(c.yaw);
  const p = c.p.clone().addScaledVector(h, s).add(new Vector3(0, -s * Math.tan(slopeDeg * DEG), 0));
  return makeFrame(p, c.yaw, slopeDeg * DEG);
};
const Q_Y_TO_X = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2);
const Q_ID = new Quaternion();

// ---------------------------------------------------------------- START
export const buildStart = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const N = ctx.marbleCount;
  const cols = 4;
  const rows = Math.ceil(N / cols);
  const pitch = b.r * 2 + 0.08;
  const gateS = rows * pitch + 0.75;
  const slope = 6;
  const { frames, end } = straightFrames(c, gateS + 1.4, slope, 1);
  b.channel(frames, { color: ctx.color, wallHeight: 1.0, startCap: 1.0, neonEdges: true });

  // kapi: kinematik, ilk saniyede yukari kayar
  const gf = frameAlong(c, gateS, slope);
  const gq = quatFromBasis(gf.t, gf.u, gf.l);
  const gp = gf.p.clone().addScaledVector(gf.u, 0.5);
  const gate = b.newBody("gate", v3(gp), q4(gq), { type: "gate", dir: v3(gf.u), distance: 1.3, openAt: ctx.gateTime, duration: 0.2 });
  b.solidBox(gate, new Vector3(), Q_ID, [0.14, 1.0, b.W + 0.2], "accent", { surface: "metal" });
  b.addVisual(gate, { kind: "shape", shape: { type: "box", size: [0.16, 0.08, b.W + 0.22] }, offset: [0, 0.3, 0], rotation: [0, 0, 0, 1], material: "neon" });

  const slots: V3[] = [];
  const spanZ = b.W / 2 - b.r - 0.06;
  for (let i = 0; i < N; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const s = gateS - 0.07 - b.r - 0.05 - row * pitch;
    let z = (col - (cols - 1) / 2) * ((spanZ * 2) / (cols - 1));
    z += row % 2 ? 0.05 : -0.05;
    const f = frameAlong(c, s, slope);
    slots.push(v3(f.p.clone().addScaledVector(f.l, z).addScaledVector(f.u, b.r + 0.015)));
  }
  ctx.out.startSlots = slots;
  return end;
};

// ---------------------------------------------------------------- RAMP
export const buildRamp = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const len = rng.range(6, 9) * ctx.scale;
  const slope = rng.range(9, 13);
  const { frames, end } = straightFrames(c, len, slope);
  b.channel(frames, { color: ctx.color });
  // metal pimler: rastgele saptiricilar
  const n = rng.int(3, 6);
  const placed: { s: number; z: number }[] = [];
  for (let tries = 0; placed.length < n && tries < 60; tries++) {
    const s = rng.range(1.5, len - 1.2);
    const z = rng.range(-b.W / 2 + 0.78, b.W / 2 - 0.78);
    if (placed.some((p) => Math.hypot(p.s - s, p.z - z) < 1.15)) continue;
    placed.push({ s, z });
    const f = frameAlong(c, s, slope);
    const pos = f.p.clone().addScaledVector(f.l, z).addScaledVector(f.u, 0.3);
    const q = quatFromBasis(f.t, f.u, f.l);
    const shape = { type: "cylinder" as const, radius: 0.11, height: 0.6 };
    b.addCollider(b.body, { shape, center: pos, q, surface: "metal", restitution: 0.55 });
    b.addVisual(b.body, { kind: "shape", shape, offset: v3(pos), rotation: q4(q), material: "metal", castShadow: true });
    b.addVisual(b.body, {
      kind: "shape",
      shape: { type: "cylinder", radius: 0.13, height: 0.05 },
      offset: v3(pos.clone().addScaledVector(f.u, 0.31)),
      rotation: q4(q),
      material: "neon",
    });
  }
  return end;
};

// ---------------------------------------------------------------- TURN
export const buildTurn = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const R = rng.range(2.1, 3.0);
  const ang = ctx.turnSign * rng.pick([90, 135, 180]);
  const { frames, end } = arcFrames(c, R, ang, 7, 10);
  b.channel(frames, { color: ctx.color, wallHeight: b.H + 0.1 });
  return end;
};

// ---------------------------------------------------------------- SPIRAL
export const buildSpiral = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const R = 3.0;
  const ang = ctx.turnSign * rng.pick([450, 540, 630]);
  const slope = 10;
  const { frames, end, center } = arcFrames(c, R, ang, slope, 14, 5);
  b.channel(frames, { color: ctx.color, neonEdges: true, wallHeight: b.H + 0.1 });
  // merkez kolon + neon halkalar
  const top = c.p.y + 1.2;
  const bottom = end.p.y - 1.4;
  const colR = R - b.W / 2 - b.wt - 0.35;
  const mid = new Vector3(center.x, (top + bottom) / 2, center.z);
  b.addVisual(b.body, {
    kind: "shape",
    shape: { type: "cylinder", radius: colR, height: top - bottom },
    offset: v3(mid),
    rotation: [0, 0, 0, 1],
    material: "metal",
    castShadow: true,
  });
  for (let y = bottom + 0.6; y < top; y += 1.1) {
    const pts: V3[] = [];
    for (let k = 0; k <= 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      pts.push([center.x + Math.cos(a) * (colR + 0.02), y, center.z + Math.sin(a) * (colR + 0.02)]);
    }
    b.addVisual(b.body, { kind: "tube", points: pts, radius: 0.04, material: "neon" });
  }
  b.occupy([new Vector3(center.x, top, center.z)], R + b.W / 2);
  b.setAnchor(mid, c.yaw);
  return end;
};

// ---------------------------------------------------------------- FUNNEL
export const buildFunnel = (b: TrackBuilder, c0: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const entry = straightFrames(c0, 1.4, 10);
  b.channel(entry.frames, { color: ctx.color });
  const c = entry.end;
  const Rt = 3.1;
  const Rh = 0.64;
  const Hc = 2.7;
  const rimY = c.p.y - 0.32;
  const sigma = rng.sign();
  const h = headingOf(c.yaw);
  const lat = lateralOf(c.yaw);
  const C = c.p.clone().addScaledVector(h, 0.35 * Rt).addScaledVector(lat, -0.62 * Rt * sigma);
  C.y = rimY;
  const yAt = (r: number) => rimY - Hc * ((Rt / r - 1) / (Rt / Rh - 1));

  // yercekimi kuyusu (1/r) profilli huni trimesh'i
  const NS = 72;
  const NR = 22;
  const verts: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= NR; j++) {
    const f = j / NR;
    const r = Rt + (Rh - Rt) * (1 - Math.pow(1 - f, 1.35));
    const y = yAt(r);
    for (let k = 0; k <= NS; k++) {
      const a = (k / NS) * Math.PI * 2;
      verts.push(C.x + Math.cos(a) * r, y, C.z + Math.sin(a) * r);
    }
  }
  for (let j = 0; j < NR; j++) {
    for (let k = 0; k < NS; k++) {
      const a = j * (NS + 1) + k;
      const bq = a + NS + 1;
      idx.push(a, bq, a + 1, a + 1, bq, bq + 1);
    }
  }
  const meshShape = { type: "mesh" as const, vertices: verts.map((x) => Math.round(x * 1e4) / 1e4), indices: idx };
  b.body.colliders.push({ shape: meshShape, offset: [0, 0, 0], rotation: [0, 0, 0, 1], surface: "track", friction: 0.25 });
  b.addVisual(b.body, { kind: "shape", shape: meshShape, offset: [0, 0, 0], rotation: [0, 0, 0, 1], material: "track", color: ctx.color, castShadow: true });

  // kenar duvari (giris icin bosluklu)
  const back = c.p.clone();
  // girisin cembere kesistigi nokta
  let tCross = 0;
  for (let t = 0; t < 8; t += 0.02) {
    const p = back.clone().addScaledVector(h, -t);
    if (Math.hypot(p.x - C.x, p.z - C.z) >= Rt) {
      tCross = t;
      break;
    }
  }
  const X = back.clone().addScaledVector(h, -tCross);
  const thX = Math.atan2(X.z - C.z, X.x - C.x);
  const gap = Math.asin(Math.min(0.95, (b.W / 2 + b.wt + 0.12) / Rt)) * 1.1;
  const NW = 48;
  for (let k = 0; k < NW; k++) {
    const a0 = (k / NW) * Math.PI * 2;
    const a1 = ((k + 1) / NW) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    let d = Math.abs(((am - thX + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (d < gap) continue;
    const rr = Rt + b.wt / 2;
    const p0 = new Vector3(C.x + Math.cos(a0) * rr, rimY + 0.4, C.z + Math.sin(a0) * rr);
    const p1 = new Vector3(C.x + Math.cos(a1) * rr, rimY + 0.4, C.z + Math.sin(a1) * rr);
    const bx = boxBetween(p0, p1, new Vector3(0, 1, 0), 1.0, b.wt, 0.04);
    b.solidBox(b.body, bx.center, bx.q, bx.size, "track", { color: ctx.color });
  }
  // rim neon halkasi
  {
    const pts: V3[] = [];
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      pts.push([C.x + Math.cos(a) * (Rt - 0.02), yAt(Rt - 0.02) + 0.03, C.z + Math.sin(a) * (Rt - 0.02)]);
    }
    b.addVisual(b.body, { kind: "tube", points: pts, radius: 0.04, material: "neon" });
  }
  // boyun: deligin altinda kisa silindir
  const holeY = yAt(Rh);
  const neckR = Rh + 0.05;
  for (let k = 0; k < 12; k++) {
    const a0 = (k / 12) * Math.PI * 2;
    const a1 = ((k + 1) / 12) * Math.PI * 2;
    const p0 = new Vector3(C.x + Math.cos(a0) * neckR, holeY - 0.3, C.z + Math.sin(a0) * neckR);
    const p1 = new Vector3(C.x + Math.cos(a1) * neckR, holeY - 0.3, C.z + Math.sin(a1) * neckR);
    const bx = boxBetween(p0, p1, new Vector3(0, 1, 0), 0.6, 0.06, 0.02);
    b.solidBox(b.body, bx.center, bx.q, bx.size, "metal", { surface: "metal" });
  }

  // inis kanali
  const yawOut = c.yaw + rng.pick([0, sigma * 90, -sigma * 90]) * DEG;
  const hOut = headingOf(yawOut);
  const floorY = holeY - 1.7;
  const startP = new Vector3(C.x, floorY, C.z).addScaledVector(hOut, -1.0);
  const land = straightFrames({ p: startP, yaw: yawOut }, 4.5, 8);
  b.pushPath([c.p.clone().add(new Vector3(0, b.r, 0)), new Vector3(C.x, rimY + b.r, C.z), new Vector3(C.x, holeY - 0.5, C.z)]);
  b.channel(land.frames, { color: ctx.color, wallHeight: 1.1, startCap: 1.2 });
  b.occupy([C, new Vector3(C.x, holeY, C.z)], Rt + 0.3);
  b.setAnchor(new Vector3(C.x, (rimY + holeY) / 2, C.z), c.yaw);
  return land.end;
};

// ---------------------------------------------------------------- PEG DROP (plinko)
export const buildPegDrop = (b: TrackBuilder, c0: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const entry = straightFrames(c0, 1.2, 10);
  b.channel(entry.frames, { color: ctx.color });
  const c = entry.end;
  const h = headingOf(c.yaw);
  const l = lateralOf(c.yaw);
  const up = new Vector3(0, 1, 0);
  const Bw = b.W + 0.9;
  const x0 = 0.08;
  const Dp = 0.86;
  const x1 = x0 + Dp;
  const Hs = rng.range(6.2, 7.6) * Math.min(1.15, Math.max(0.85, ctx.scale));
  const at = (x: number, y: number, z: number) => c.p.clone().addScaledVector(h, x).addScaledVector(up, y).addScaledVector(l, z);
  const qBoard = quatFromBasis(h, up, l);
  const panel = (x: number, yTop: number, yBot: number, mat: "glass" | "track", thick = 0.08) => {
    const center = at(x, (yTop + yBot) / 2, 0);
    b.solidBox(b.body, center, qBoard, [thick, yTop - yBot, Bw + 0.2], mat, { color: ctx.color, surface: mat === "glass" ? "glass" : "track" });
  };
  panel(x1 + 0.04, 1.0, -Hs + 1.0, "track"); // arka pano
  panel(x0 - 0.04, -0.28, -Hs + 0.85, "glass"); // on cam
  for (const side of [-1, 1]) {
    const center = at((x0 + x1) / 2, (1.0 + -Hs - 0.2) / 2, side * (Bw / 2 + 0.04));
    b.solidBox(b.body, center, qBoard, [Dp + 0.16, 1.2 + Hs, 0.08], "glass", { surface: "glass" });
  }
  // pimler
  const rowStep = 0.8;
  const colStep = 0.92;
  let row = 0;
  const pegShape = { type: "cylinder" as const, radius: 0.075, height: Dp };
  const qPeg = qBoard.clone().multiply(Q_Y_TO_X);
  for (let y = -1.35; y > -Hs + 2.0; y -= rowStep, row++) {
    const offset = row % 2 ? colStep / 2 : 0;
    for (let z = -Bw / 2 + 0.42 + offset; z < Bw / 2 - 0.3; z += colStep) {
      const jy = rng.range(-0.06, 0.06);
      const jz = rng.range(-0.08, 0.08);
      const p = at((x0 + x1) / 2, y + jy, z + jz);
      b.addCollider(b.body, { shape: pegShape, center: p, q: qPeg, surface: "metal", restitution: 0.5 });
      b.addVisual(b.body, { kind: "shape", shape: pegShape, offset: v3(p), rotation: q4(qPeg), material: "metal", castShadow: true });
      b.addVisual(b.body, {
        kind: "shape",
        shape: { type: "cylinder", radius: 0.1, height: 0.04 },
        offset: v3(at(x0 + 0.02, y + jy, z + jz)),
        rotation: q4(qPeg),
        material: "neon",
      });
    }
  }
  // alt V saptiricilar: genis panodan kanal genisligine
  for (const side of [-1, 1]) {
    const a = at((x0 + x1) / 2, -Hs + 1.75, side * (Bw / 2));
    const bb = at((x0 + x1) / 2, -Hs + 0.62, side * (b.W / 2 + 0.02));
    const d = bb.clone().sub(a).normalize();
    const bx = boxBetween(a, bb, new Vector3().crossVectors(h, d), 0.08, Dp, 0.05);
    b.solidBox(b.body, bx.center, bx.q, bx.size, "track", { color: ctx.color });
  }
  const startP = at(x0 - 0.1, -Hs, 0);
  const land = straightFrames({ p: startP, yaw: c.yaw }, 4.8, 7);
  b.pushPath([c.p.clone().add(new Vector3(0, b.r, 0)), at((x0 + x1) / 2, -0.6, 0), at((x0 + x1) / 2, -Hs + 0.9, 0)]);
  b.channel(land.frames, { color: ctx.color, startCap: 1.0, wallHeight: b.H + 0.15 });
  b.occupy([at(0.5, -1, 0), at(0.5, -Hs / 2, 0), at(0.5, -Hs, 0)], Bw / 2 + 0.3);
  b.setAnchor(at((x0 + x1) / 2, -Hs / 2 + 0.3, 0), c.yaw);
  return land.end;
};

// ---------------------------------------------------------------- HAMMERS (sarkac cekicler)
export const buildHammers = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const count = rng.int(2, 3);
  const spacing = 3.0;
  const len = count * spacing + 2.5;
  const slope = rng.range(6, 8);
  const { frames, end } = straightFrames(c, len, slope);
  b.channel(frames, { color: ctx.color, neonEdges: true });
  const Hp = 2.5;
  const headR = 0.3;
  const headL = 0.78;
  const La = Hp - (headR + 0.06);
  const amp = Math.asin((b.W / 2 - headR - 0.04) / La) * 0.97;
  for (let i = 0; i < count; i++) {
    const s = 2.0 + i * spacing;
    const f = frameAlong(c, s, slope);
    const pivot = f.p.clone().addScaledVector(f.u, Hp);
    const q = quatFromBasis(f.t, f.u, f.l);
    const period = rng.range(1.3, 1.8);
    const body = b.newBody(`hammer${i}`, v3(pivot), q4(q), {
      type: "pendulum",
      axis: v3(f.t),
      amplitude: amp,
      period,
      phase: rng.range(0, Math.PI * 2),
    });
    const head = { type: "cylinder" as const, radius: headR, height: headL };
    body.colliders.push({ shape: head, offset: [0, -La, 0], rotation: q4(Q_Y_TO_X), surface: "metal", restitution: 0.6 });
    body.colliders.push({ shape: { type: "box", size: [0.09, La, 0.09] }, offset: [0, -La / 2, 0], rotation: [0, 0, 0, 1], surface: "metal" });
    body.visuals.push(
      { kind: "shape", shape: head, offset: [0, -La, 0], rotation: q4(Q_Y_TO_X), material: "gold", castShadow: true },
      { kind: "shape", shape: { type: "cylinder", radius: headR + 0.015, height: 0.08 }, offset: [headL / 2 - 0.06, -La, 0], rotation: q4(Q_Y_TO_X), material: "dark" },
      { kind: "shape", shape: { type: "cylinder", radius: headR + 0.015, height: 0.08 }, offset: [-headL / 2 + 0.06, -La, 0], rotation: q4(Q_Y_TO_X), material: "dark" },
      { kind: "shape", shape: { type: "box", size: [0.09, La, 0.09] }, offset: [0, -La / 2, 0], rotation: [0, 0, 0, 1], material: "metal", castShadow: true },
      { kind: "shape", shape: { type: "cylinder", radius: 0.12, height: 0.3 }, offset: [0, 0, 0], rotation: q4(Q_Y_TO_X), material: "dark" },
    );
    // portal iskelesi (statik gorsel)
    for (const side of [-1, 1]) {
      const base = f.p.clone().addScaledVector(f.l, side * (b.W / 2 + 0.45));
      const topP = base.clone().addScaledVector(f.u, Hp + 0.15);
      const bx = boxBetween(base.clone().addScaledVector(f.u, -0.2), topP, f.t, 0.14, 0.14, 0);
      b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: bx.size }, offset: v3(bx.center), rotation: q4(bx.q), material: "metal", castShadow: true });
    }
    const beamC = f.p.clone().addScaledVector(f.u, Hp + 0.15);
    b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: [0.16, 0.16, b.W + 1.04] }, offset: v3(beamC), rotation: q4(q), material: "metal", castShadow: true });
    b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: [0.17, 0.04, b.W + 1.05] }, offset: v3(beamC.clone().addScaledVector(f.u, 0.09)), rotation: q4(q), material: "neon" });
  }
  return end;
};

// ---------------------------------------------------------------- SPINNERS
export const buildSpinners = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const count = rng.int(2, 3);
  const spacing = 3.1;
  const len = count * spacing + 2;
  const slope = 6;
  const { frames, end } = straightFrames(c, len, slope);
  b.channel(frames, { color: ctx.color });
  for (let i = 0; i < count; i++) {
    const f = frameAlong(c, 2 + i * spacing, slope);
    const q = quatFromBasis(f.t, f.u, f.l);
    const dir = i % 2 ? -1 : 1;
    const body = b.newBody(`spinner${i}`, v3(f.p), q4(q), {
      type: "spin",
      axis: v3(f.u),
      speed: dir * rng.range(2.0, 3.0),
      phase: rng.range(0, Math.PI),
    });
    const bladeLen = b.W - 0.26;
    const post = { type: "cylinder" as const, radius: 0.17, height: 0.75 };
    body.colliders.push({ shape: post, offset: [0, 0.375, 0], rotation: [0, 0, 0, 1], surface: "metal" });
    body.colliders.push({ shape: { type: "box", size: [bladeLen, 0.2, 0.12] }, offset: [0, 0.2, 0], rotation: [0, 0, 0, 1], surface: "rubber", restitution: 0.7 });
    body.visuals.push(
      { kind: "shape", shape: post, offset: [0, 0.375, 0], rotation: [0, 0, 0, 1], material: "accent", castShadow: true },
      { kind: "shape", shape: { type: "box", size: [bladeLen, 0.2, 0.12] }, offset: [0, 0.2, 0], rotation: [0, 0, 0, 1], material: "metal", castShadow: true },
      { kind: "shape", shape: { type: "box", size: [bladeLen + 0.01, 0.05, 0.13] }, offset: [0, 0.27, 0], rotation: [0, 0, 0, 1], material: "neon" },
      { kind: "shape", shape: { type: "cylinder", radius: 0.22, height: 0.08 }, offset: [0, 0.78, 0], rotation: [0, 0, 0, 1], material: "neon" },
    );
  }
  return end;
};

// ---------------------------------------------------------------- MOVING PLATFORMS
export const buildPlatforms = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const n = rng.int(3, 4);
  const plateLen = 1.6;
  const slope = 9;
  const a = straightFrames(c, 1.4, slope);
  b.channel(a.frames, { color: ctx.color });
  const midLen = n * plateLen;
  const m = straightFrames(a.end, midLen, slope, plateLen / 2);
  b.channel(m.frames, { color: ctx.color, floor: false, wallHeight: b.H + 0.3, neonEdges: true });
  const period = rng.range(1.2, 1.6);
  const dPhase = rng.range(0.7, 1.1);
  for (let i = 0; i < n; i++) {
    const f = frameAlong(a.end, plateLen * (i + 0.5), slope);
    const q = quatFromBasis(f.t, f.u, f.l);
    const pos = f.p.clone().addScaledVector(f.u, -0.11);
    const body = b.newBody(`plate${i}`, v3(pos), q4(q), { type: "slide", dir: v3(f.u), amplitude: 0.14, period, phase: i * dPhase });
    const size: V3 = [plateLen - 0.04, 0.22, b.W - 0.02];
    body.colliders.push({ shape: { type: "box", size }, offset: [0, 0, 0], rotation: [0, 0, 0, 1], surface: "track" });
    body.visuals.push(
      { kind: "shape", shape: { type: "box", size }, offset: [0, 0, 0], rotation: [0, 0, 0, 1], material: i % 2 ? "trackAlt" : "white", color: ctx.color, castShadow: true },
      { kind: "shape", shape: { type: "box", size: [plateLen - 0.02, 0.05, b.W] }, offset: [0, -0.1, 0], rotation: [0, 0, 0, 1], material: "neon" },
    );
    // alttaki mekanizma (gorsel)
    const piston = f.p.clone().addScaledVector(f.u, -0.75);
    b.addVisual(b.body, { kind: "shape", shape: { type: "cylinder", radius: 0.18, height: 1.0 }, offset: v3(piston), rotation: q4(q), material: "metal" });
  }
  const base = frameAlong(a.end, midLen / 2, slope);
  b.addVisual(b.body, {
    kind: "shape",
    shape: { type: "box", size: [midLen + 0.2, 0.2, b.W + 0.3] },
    offset: v3(base.p.clone().addScaledVector(base.u, -1.3)),
    rotation: q4(quatFromBasis(base.t, base.u, base.l)),
    material: "dark",
  });
  const z = straightFrames(m.end, 1.4, slope);
  b.channel(z.frames, { color: ctx.color });
  return z.end;
};

// ---------------------------------------------------------------- TUNNEL (cam tup)
export const buildTunnel = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const R = rng.range(7, 10);
  const ang = ctx.turnSign * rng.range(45, 75) * ctx.scale;
  const { frames, end } = arcFrames(c, R, ang, 9, 4, 4);
  b.channel(frames, { color: ctx.color, roof: true, wallHeight: 0.75 });
  const tubeR = 1.58;
  const circle: [number, number][] = [];
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    circle.push([Math.cos(a) * tubeR, 0.38 + Math.sin(a) * tubeR]);
  }
  const fr = frames.map((f) => ({ p: v3(f.p), l: v3(f.l), u: v3(f.u) }));
  b.addVisual(b.body, { kind: "sweep", frames: fr, profile: circle, closed: true, material: "glass" });
  // neon halkalar
  for (let i = 0; i < frames.length; i += 3) {
    const f = frames[i];
    const pts: V3[] = [];
    for (let k = 0; k <= 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      pts.push(v3(f.p.clone().addScaledVector(f.l, Math.cos(a) * (tubeR + 0.03)).addScaledVector(f.u, 0.38 + Math.sin(a) * (tubeR + 0.03))));
    }
    b.addVisual(b.body, { kind: "tube", points: pts, radius: 0.05, material: "neon" });
  }
  return end;
};

// ---------------------------------------------------------------- JUMP (dusus alani)
export const buildJump = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const a = straightFrames(c, rng.range(4, 5.5), 15);
  b.channel(a.frames, { color: ctx.color });
  const k = straightFrames(a.end, 1.3, -9, 0.65);
  b.channel(k.frames, { color: ctx.color, neonEdges: true });
  const h = headingOf(k.end.yaw);
  const drop = rng.range(2.0, 2.6);
  const landStart = k.end.p.clone().addScaledVector(h, 0.5).add(new Vector3(0, -drop, 0));
  const land = straightFrames({ p: landStart, yaw: k.end.yaw }, 7, 5);
  b.pushPath([k.end.p.clone().add(new Vector3(0, b.r, 0)), k.end.p.clone().addScaledVector(h, 2.5).add(new Vector3(0, -drop * 0.45, 0))]);
  b.channel(land.frames, { color: ctx.color, wallHeight: 1.5, startCap: 1.5 });
  const tail = straightFrames(land.end, 2.5, 6);
  b.channel(tail.frames, { color: ctx.color });
  return tail.end;
};

// ---------------------------------------------------------------- BUMPERS (pinball tamponlari)
/**
 * Egimli kanalda yuksek esneklikli mantar tamponlar. Siralar sasirtmali dizilir;
 * tamponlar arasi ve duvarla aradaki bosluk her zaman bir bilye capindan genistir
 * (sikisma olmaz), ama bilyeler tamponlara carpip zipladigi icin siralama karisir.
 */
export const buildBumpers = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const rows = rng.int(4, 6);
  const rowStep = 1.45;
  const len = rows * rowStep + 2.2;
  const slope = rng.range(7.5, 9.5);
  const { frames, end } = straightFrames(c, len, slope);
  b.channel(frames, { color: ctx.color, neonEdges: true, wallHeight: b.H + 0.15 });
  const gapMin = 2 * b.r + 0.06;
  const hw = b.W / 2;
  for (let i = 0; i < rows; i++) {
    const s = 1.4 + i * rowStep + rng.range(-0.12, 0.12);
    const f = frameAlong(c, s, slope);
    const q = quatFromBasis(f.t, f.u, f.l);
    // A sirasi: iki kucuk tampon; B sirasi: ortada tek buyuk tampon
    const items: { z: number; r: number }[] = [];
    if (i % 2 === 0) {
      const r = 0.22;
      const z = Math.min(hw - r - gapMin, (gapMin + 2 * r) / 2 + 0.02);
      items.push({ z: -z, r }, { z, r });
    } else {
      const r = 0.3;
      const drift = rng.range(-0.18, 0.18);
      items.push({ z: Math.max(-(hw - r - gapMin), Math.min(hw - r - gapMin, drift)), r });
    }
    for (const it of items) {
      const p = f.p.clone().addScaledVector(f.l, it.z);
      const shape = { type: "cylinder" as const, radius: it.r, height: 0.5 };
      const center = p.clone().addScaledVector(f.u, 0.25);
      b.addCollider(b.body, { shape, center, q, surface: "rubber", restitution: 0.92, friction: 0.05 });
      b.addVisual(b.body, { kind: "shape", shape, offset: v3(center), rotation: q4(q), material: "accent", castShadow: true });
      // mantar kapak + neon halka
      b.addVisual(b.body, {
        kind: "shape",
        shape: { type: "cylinder", radius: it.r + 0.05, height: 0.09 },
        offset: v3(p.clone().addScaledVector(f.u, 0.52)),
        rotation: q4(q),
        material: "metal",
        castShadow: true,
      });
      const ring: V3[] = [];
      for (let k = 0; k <= 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        ring.push(v3(p.clone().addScaledVector(f.t, Math.cos(a) * (it.r + 0.015)).addScaledVector(f.l, Math.sin(a) * (it.r + 0.015)).addScaledVector(f.u, 0.3)));
      }
      b.addVisual(b.body, { kind: "tube", points: ring, radius: 0.03, material: "neon" });
    }
  }
  return end;
};

// ---------------------------------------------------------------- STAIRS (basamakli dusus)
/** Her basamagin sonunda bilyeler bir alt basamaga duser; hizli olan ileri firlar. */
export const buildStairs = (b: TrackBuilder, c0: Cursor, ctx: SegCtx): Cursor => {
  const { rng } = ctx;
  const steps = rng.int(4, 6);
  const stepLen = rng.range(1.7, 2.2) * Math.min(1.2, Math.max(0.85, ctx.scale));
  let c = c0;
  for (let i = 0; i < steps; i++) {
    const drop = i === 0 ? 0 : rng.range(0.5, 0.62);
    const start: Cursor = { p: c.p.clone().add(new Vector3(0, -drop, 0)), yaw: c.yaw };
    const { frames, end } = straightFrames(start, stepLen, 4.5);
    // arka kapak: ust basamagin altinda kalacak kadar alcak (bilyeyi geri kacirmaz)
    b.channel(frames, { color: i % 2 ? ctx.color : ctx.accent, startCap: i === 0 ? false : 0.24, neonEdges: i % 2 === 0, wallHeight: b.H + 0.25 });
    // basamak kenari: neon cizgi
    const lip = frames[frames.length - 1];
    b.addVisual(b.body, {
      kind: "shape",
      shape: { type: "box", size: [0.06, 0.03, b.W] },
      offset: v3(lip.p.clone().addScaledVector(lip.t, -0.04).addScaledVector(lip.u, 0.02)),
      rotation: q4(quatFromBasis(lip.t, lip.u, lip.l)),
      material: "neon",
    });
    c = end;
  }
  const tail = straightFrames(c, 1.2, 6);
  b.channel(tail.frames, { color: ctx.color, wallHeight: b.H + 0.2 });
  return tail.end;
};

// ---------------------------------------------------------------- FINISH
export const buildFinish = (b: TrackBuilder, c: Cursor, ctx: SegCtx): Cursor => {
  const lineS = 3.2;
  const a = straightFrames(c, 7.5, 3);
  b.channel(a.frames, { color: ctx.color, neonEdges: true });
  const z = straightFrames(a.end, 3.5, -6);
  b.channel(z.frames, { color: ctx.color, endCap: 0.9, neonEdges: true });
  const f = frameAlong(c, lineS, 3);
  const q = quatFromBasis(f.t, f.u, f.l);
  b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: [0.7, 0.012, b.W] }, offset: v3(f.p.clone().addScaledVector(f.u, 0.006)), rotation: q4(q), material: "checker" });
  // kemer
  const archH = 2.6;
  for (const side of [-1, 1]) {
    const base = f.p.clone().addScaledVector(f.l, side * (b.W / 2 + 0.4));
    const bx = boxBetween(base.clone().addScaledVector(f.u, -0.3), base.clone().addScaledVector(f.u, archH), f.t, 0.22, 0.22, 0);
    b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: bx.size }, offset: v3(bx.center), rotation: q4(bx.q), material: "dark", castShadow: true });
  }
  const beam = f.p.clone().addScaledVector(f.u, archH);
  b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: [0.2, 0.55, b.W + 1.05] }, offset: v3(beam), rotation: q4(q), material: "checker", castShadow: true });
  b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: [0.22, 0.06, b.W + 1.06] }, offset: v3(beam.clone().addScaledVector(f.u, 0.3)), rotation: q4(q), material: "neon" });
  b.addVisual(b.body, { kind: "shape", shape: { type: "box", size: [0.22, 0.06, b.W + 1.06] }, offset: v3(beam.clone().addScaledVector(f.u, -0.3)), rotation: q4(q), material: "neon" });
  ctx.out.finish = { pos: f.p.clone().addScaledVector(f.u, b.r), t: f.t.clone(), l: f.l.clone() };
  return z.end;
};

export const SEGMENT_BUILDERS: Partial<Record<SegmentType, (b: TrackBuilder, c: Cursor, ctx: SegCtx) => Cursor>> = {
  ramp: buildRamp,
  turn: buildTurn,
  spiral: buildSpiral,
  funnel: buildFunnel,
  hammers: buildHammers,
  spinners: buildSpinners,
  platforms: buildPlatforms,
  tunnel: buildTunnel,
  pegDrop: buildPegDrop,
  jump: buildJump,
  bumpers: buildBumpers,
  stairs: buildStairs,
};
