/**
 * Parkur insa araclari: "kanal" (U profilli yol) kareleri, collider kutulari,
 * gorsel sweep mesh'leri ve ilerleme yolu. Tum geometri uretimi burada.
 */
import { Matrix4, Quaternion, Vector3 } from "three";
import type { SegmentType } from "../config";
import type { BodySpec, ColliderSpec, MaterialKey, Motion, Q4, SegmentMeta, SurfaceKind, V3, VisualSpec } from "./types";

export type Frame = { p: Vector3; t: Vector3; l: Vector3; u: Vector3 };
export type Cursor = { p: Vector3; yaw: number };

export const v3 = (v: Vector3): V3 => [round(v.x), round(v.y), round(v.z)];
export const q4 = (q: Quaternion): Q4 => [round(q.x, 6), round(q.y, 6), round(q.z, 6), round(q.w, 6)];
const round = (x: number, d = 4) => Math.round(x * 10 ** d) / 10 ** d;
const ID_Q: Q4 = [0, 0, 0, 1];
const UP = new Vector3(0, 1, 0);

export const headingOf = (yaw: number) => new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
export const lateralOf = (yaw: number) => new Vector3(Math.sin(yaw), 0, Math.cos(yaw));

export const makeFrame = (p: Vector3, yaw: number, slopeRad: number, bankRad = 0): Frame => {
  const h = headingOf(yaw);
  const t = h.clone().add(new Vector3(0, -Math.tan(slopeRad), 0)).normalize();
  let l = lateralOf(yaw);
  let u = new Vector3().crossVectors(l, t).normalize();
  if (bankRad !== 0) {
    const l2 = l.clone().multiplyScalar(Math.cos(bankRad)).addScaledVector(u, Math.sin(bankRad));
    l = l2.normalize();
    u = new Vector3().crossVectors(l, t).normalize();
  }
  return { p, t, l, u };
};

/** Duz (egimli) yol kareleri. length = yatay uzunluk. */
export const straightFrames = (c: Cursor, length: number, slopeDeg: number, step = 1.5): { frames: Frame[]; end: Cursor } => {
  const s = (slopeDeg * Math.PI) / 180;
  const n = Math.max(1, Math.ceil(length / step));
  const h = headingOf(c.yaw);
  const frames: Frame[] = [];
  for (let i = 0; i <= n; i++) {
    const k = (length * i) / n;
    const p = c.p.clone().addScaledVector(h, k).add(new Vector3(0, -k * Math.tan(s), 0));
    frames.push(makeFrame(p, c.yaw, s));
  }
  return { frames, end: { p: frames[frames.length - 1].p.clone(), yaw: c.yaw } };
};

/** Yay (viraj / spiral) kareleri. angleDeg isaretli: + sola, - saga. */
export const arcFrames = (
  c: Cursor,
  radius: number,
  angleDeg: number,
  slopeDeg: number,
  bankDeg = 0,
  stepDeg = 6,
): { frames: Frame[]; end: Cursor; center: Vector3 } => {
  const sigma = Math.sign(angleDeg) || 1;
  const theta = (Math.abs(angleDeg) * Math.PI) / 180;
  const n = Math.max(2, Math.ceil(Math.abs(angleDeg) / stepDeg));
  const s = (slopeDeg * Math.PI) / 180;
  const center = c.p.clone().addScaledVector(lateralOf(c.yaw), -sigma * radius);
  const frames: Frame[] = [];
  const totalDrop = radius * theta * Math.tan(s);
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const psi = c.yaw + sigma * theta * f;
    const p = center.clone().addScaledVector(lateralOf(psi), sigma * radius);
    p.y = c.p.y - totalDrop * f;
    // kenarlarda yatisi yumusak ac/kapa
    const bankF = Math.min(1, Math.min(f, 1 - f) * 4);
    frames.push(makeFrame(p, psi, s, sigma * ((bankDeg * Math.PI) / 180) * bankF));
  }
  const last = frames[frames.length - 1];
  return { frames, end: { p: last.p.clone(), yaw: c.yaw + sigma * theta }, center };
};

/** a->b arasinda yonlendirilmis kutu: x ekseni a->b, y ekseni upHint'e dik */
export const boxBetween = (a: Vector3, b: Vector3, upHint: Vector3, sizeY: number, sizeZ: number, extend = 0.06) => {
  const d = b.clone().sub(a);
  const len = d.length();
  d.normalize();
  let z = new Vector3().crossVectors(d, upHint);
  if (z.lengthSq() < 1e-8) z = new Vector3(0, 0, 1);
  z.normalize();
  const y = new Vector3().crossVectors(z, d).normalize();
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(d, y, z));
  const center = a.clone().add(b).multiplyScalar(0.5);
  return { center, q, size: [len + extend, sizeY, sizeZ] as V3, y, z };
};

export const quatFromBasis = (x: Vector3, y: Vector3, z: Vector3) => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));

export type ChannelOpts = {
  wallHeight?: number;
  floor?: boolean;
  walls?: boolean | "left" | "right";
  roof?: boolean;
  startCap?: boolean | number;
  endCap?: boolean | number;
  color: string;
  innerColor?: string;
  visual?: boolean;
  neonEdges?: boolean;
  surface?: SurfaceKind;
  width?: number;
};

export class TrackBuilder {
  readonly W: number;
  readonly H: number;
  readonly r: number;
  readonly wt = 0.12;
  readonly thick = 0.16;
  bodies: BodySpec[] = [];
  path: Vector3[] = [];
  segments: SegmentMeta[] = [];
  occupancy: { p: Vector3; rad: number; seg: number }[] = [];
  private counter = 0;
  current: BodySpec | null = null;
  segIndex = 0;

  constructor(opts: { width: number; wallHeight: number; marbleRadius: number }) {
    this.W = opts.width;
    this.H = opts.wallHeight;
    this.r = opts.marbleRadius;
  }

  // ---- islem (rollback destekli) ----
  snapshot() {
    return { b: this.bodies.length, p: this.path.length, s: this.segments.length, o: this.occupancy.length, c: this.counter };
  }
  rollback(s: ReturnType<TrackBuilder["snapshot"]>) {
    this.bodies.length = s.b;
    this.path.length = s.p;
    this.segments.length = s.s;
    this.occupancy.length = s.o;
    this.counter = s.c;
    this.current = null;
  }

  beginSegment(type: SegmentType, color: string) {
    this.segIndex++;
    this.current = this.newBody(`${type}-${this.segIndex}`);
    this.segments.push({ type, sStart: this.pathLength(), sEnd: 0, color });
  }
  setAnchor(p: Vector3, yaw?: number) {
    const seg = this.segments[this.segments.length - 1];
    seg.anchor = v3(p);
    if (yaw != null) seg.yaw = yaw;
  }
  endSegment() {
    const seg = this.segments[this.segments.length - 1];
    seg.sEnd = this.pathLength();
    this.current = null;
  }

  newBody(id: string, position: V3 = [0, 0, 0], rotation: Q4 = ID_Q, motion?: Motion): BodySpec {
    const b: BodySpec = { id: `${id}#${this.counter++}`, position, rotation, motion, colliders: [], visuals: [] };
    this.bodies.push(b);
    return b;
  }

  get body(): BodySpec {
    if (!this.current) throw new Error("segment acik degil");
    return this.current;
  }

  addCollider(target: BodySpec, c: { size?: V3; center: Vector3; q: Quaternion; surface?: SurfaceKind; shape?: ColliderSpec["shape"]; friction?: number; restitution?: number }) {
    target.colliders.push({
      shape: c.shape ?? { type: "box", size: c.size! },
      offset: v3(c.center),
      rotation: q4(c.q),
      surface: c.surface ?? "track",
      friction: c.friction,
      restitution: c.restitution,
    });
  }

  addVisual(target: BodySpec, v: VisualSpec) {
    target.visuals.push(v);
  }

  /** gorunur + fiziksel kutu */
  solidBox(target: BodySpec, center: Vector3, q: Quaternion, size: V3, material: MaterialKey, opts: { surface?: SurfaceKind; color?: string; visible?: boolean; collider?: boolean; restitution?: number; friction?: number } = {}) {
    if (opts.collider !== false) this.addCollider(target, { size, center, q, surface: opts.surface, restitution: opts.restitution, friction: opts.friction });
    if (opts.visible !== false)
      this.addVisual(target, { kind: "shape", shape: { type: "box", size }, offset: v3(center), rotation: q4(q), material, color: opts.color, castShadow: true });
  }

  // ---- yol ----
  pushPath(points: Vector3[]) {
    for (const p of points) {
      const last = this.path[this.path.length - 1];
      if (last && last.distanceTo(p) < 0.05) continue;
      this.path.push(p.clone());
    }
  }
  pathLength() {
    let s = 0;
    for (let i = 1; i < this.path.length; i++) s += this.path[i].distanceTo(this.path[i - 1]);
    return s;
  }
  occupy(points: Vector3[], rad: number) {
    for (const p of points) this.occupancy.push({ p: p.clone(), rad, seg: this.segIndex });
  }

  /** yeni segmentin eski segmentlerle cakisip cakismadigi (bir onceki segment haric) */
  conflicts(fromIndex: number): boolean {
    const fresh = this.occupancy.slice(fromIndex);
    const segNow = this.segIndex;
    for (let i = 0; i < fresh.length; i++) {
      const a = fresh[i];
      for (const b of this.occupancy) {
        if (b.seg >= segNow - 1) continue;
        // kisa baglanti bolumlerinden hemen sonra baslangic noktasi bir onceki-onceki bolume yakin olabilir
        if (b.seg === segNow - 2 && i < 4) continue;
        const dx = a.p.x - b.p.x;
        const dz = a.p.z - b.p.z;
        const horiz = Math.sqrt(dx * dx + dz * dz);
        const dy = Math.abs(a.p.y - b.p.y);
        if (horiz < a.rad + b.rad + 0.6 && dy < 2.1) return true;
      }
    }
    return false;
  }

  // ---- kanal ----
  channel(frames: Frame[], o: ChannelOpts) {
    const W = o.width ?? this.W;
    const H = o.wallHeight ?? this.H;
    const { wt, thick } = this;
    const body = this.body;
    const surface = o.surface ?? "track";
    for (let i = 0; i < frames.length - 1; i++) {
      const A = frames[i];
      const B = frames[i + 1];
      const uAvg = A.u.clone().add(B.u).normalize();
      if (o.floor !== false) {
        const a = A.p.clone().addScaledVector(A.u, -thick / 2);
        const b = B.p.clone().addScaledVector(B.u, -thick / 2);
        const bx = boxBetween(a, b, uAvg, thick, W + 2 * wt);
        this.addCollider(body, { size: bx.size, center: bx.center, q: bx.q, surface });
      }
      const sides: number[] = o.walls === false ? [] : o.walls === "left" ? [-1] : o.walls === "right" ? [1] : [-1, 1];
      for (const side of sides) {
        const off = side * (W / 2 + wt / 2);
        const a = A.p.clone().addScaledVector(A.l, off).addScaledVector(A.u, H / 2);
        const b = B.p.clone().addScaledVector(B.l, off).addScaledVector(B.u, H / 2);
        const bx = boxBetween(a, b, uAvg, H, wt);
        this.addCollider(body, { size: bx.size, center: bx.center, q: bx.q, surface });
      }
      if (o.roof) {
        const a = A.p.clone().addScaledVector(A.u, H + thick / 2);
        const b = B.p.clone().addScaledVector(B.u, H + thick / 2);
        const bx = boxBetween(a, b, uAvg, thick, W + 2 * wt);
        this.addCollider(body, { size: bx.size, center: bx.center, q: bx.q, surface: "glass" });
      }
    }
    const capAt = (f: Frame, dirSign: number, height: number) => {
      const c = f.p.clone().addScaledVector(f.t, dirSign * (wt / 2)).addScaledVector(f.u, (height - thick) / 2);
      const q = quatFromBasis(f.t, f.u, f.l);
      this.solidBox(body, c, q, [wt, height + thick, W + 2 * wt], "track", { color: o.color, surface: "rubber", restitution: 0.15 });
    };
    if (o.startCap) capAt(frames[0], -1, typeof o.startCap === "number" ? o.startCap : H);
    if (o.endCap) capAt(frames[frames.length - 1], 1, typeof o.endCap === "number" ? o.endCap : H);

    if (o.visual !== false) {
      const fr = frames.map((f) => ({ p: v3(f.p), l: v3(f.l), u: v3(f.u) }));
      const hw = W / 2;
      const r = Math.min(wt / 2, 0.06);
      const wallTop = (x0: number, x1: number): [number, number][] => {
        // yuvarlatilmis duvar ustu (x0 dis, x1 ic)
        const cx = (x0 + x1) / 2;
        const rad = Math.abs(x1 - x0) / 2;
        const pts: [number, number][] = [];
        for (let k = 0; k <= 4; k++) {
          const a = (k / 4) * Math.PI;
          const dir = x1 > x0 ? -1 : 1;
          pts.push([cx + dir * Math.cos(a) * rad, H - r + Math.sin(a) * r * 1.2]);
        }
        return pts;
      };
      let profile: [number, number][];
      const showL = o.walls !== false && o.walls !== "right";
      const showR = o.walls !== false && o.walls !== "left";
      if (o.floor === false) {
        // yalnizca duvarlar: iki ayri kapali profil
        for (const side of [-1, 1]) {
          if ((side < 0 && !showL) || (side > 0 && !showR)) continue;
          const inner = side * hw;
          const outer = side * (hw + wt);
          const p: [number, number][] = [[outer, -thick], [inner, -thick], ...wallTop(inner, outer)];
          this.addVisual(body, { kind: "sweep", frames: fr, profile: p, closed: true, material: "track", color: o.color, castShadow: true });
        }
      } else {
        profile = [[-(hw + wt), -thick], [hw + wt, -thick]];
        if (showR) profile.push(...wallTop(hw + wt, hw).map(([x, y]) => [x, y] as [number, number]));
        else profile.push([hw + wt, 0]);
        profile.push([hw, 0], [-hw, 0]);
        if (showL) profile.push(...wallTop(-hw, -(hw + wt)));
        else profile.push([-(hw + wt), 0]);
        this.addVisual(body, { kind: "sweep", frames: fr, profile, closed: true, material: "track", color: o.color, castShadow: true });
        // ic zemin: acik renk serit
        this.addVisual(body, {
          kind: "sweep",
          frames: fr,
          profile: [[-hw + 0.01, 0.004], [hw - 0.01, 0.004]],
          closed: false,
          material: "white",
          color: o.innerColor,
        });
      }
      if (o.neonEdges) {
        for (const side of [-1, 1]) {
          const pts = frames.map((f) => v3(f.p.clone().addScaledVector(f.l, side * (hw + wt / 2)).addScaledVector(f.u, H + 0.02)));
          this.addVisual(body, { kind: "tube", points: pts, radius: 0.035, material: "neon" });
        }
      }
    }
    this.pushPath(frames.map((f) => f.p.clone().addScaledVector(f.u, this.r)));
    this.occupy(
      frames.map((f) => f.p),
      W / 2 + wt,
    );
  }
}

export { UP };
