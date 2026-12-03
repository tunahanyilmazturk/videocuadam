/** TrackSpec gorsel tanimlarindan Three.js geometrileri uretir. */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Shape, VisualSpec } from "../track/types";

const ensureUv = (g: BufferGeometry) => {
  if (!g.getAttribute("uv")) g.setAttribute("uv", new BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
  if (!g.index) {
    const n = g.getAttribute("position").count;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new BufferAttribute(idx, 1));
  }
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
  return g;
};

export const shapeGeometry = (s: Shape): BufferGeometry => {
  switch (s.type) {
    case "box":
      return new BoxGeometry(s.size[0], s.size[1], s.size[2]);
    case "cylinder":
      return new CylinderGeometry(s.radius, s.radius, s.height, Math.max(12, Math.min(40, Math.round(s.radius * 60))), 1);
    case "ball":
      return new SphereGeometry(s.radius, 32, 20);
    case "mesh": {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(s.vertices), 3));
      g.setIndex(s.indices);
      g.computeVertexNormals();
      return g;
    }
  }
};

export const sweepGeometry = (v: Extract<VisualSpec, { kind: "sweep" }>): BufferGeometry => {
  const prof = v.profile;
  const edges = v.closed ? prof.length : prof.length - 1;
  let area = 0;
  for (let i = 0; i < prof.length; i++) {
    const a = prof[i];
    const b = prof[(i + 1) % prof.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const F = v.frames;
  // yol boyunca uzunluk (uv icin)
  const along: number[] = [0];
  for (let i = 1; i < F.length; i++) {
    const a = F[i - 1].p;
    const b = F[i].p;
    along.push(along[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  for (let e = 0; e < edges; e++) {
    const A = prof[e];
    const B = prof[(e + 1) % prof.length];
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const dl = Math.hypot(dx, dy) || 1;
    let nx: number;
    let ny: number;
    if (!v.closed) {
      nx = -dy / dl;
      ny = dx / dl;
    } else if (area > 0) {
      nx = dy / dl;
      ny = -dx / dl;
    } else {
      nx = -dy / dl;
      ny = dx / dl;
    }
    const base = pos.length / 3;
    for (let i = 0; i < F.length; i++) {
      const { p, l, u } = F[i];
      for (const [px, py] of [A, B]) {
        pos.push(p[0] + l[0] * px + u[0] * py, p[1] + l[1] * px + u[1] * py, p[2] + l[2] * px + u[2] * py);
        nor.push(l[0] * nx + u[0] * ny, l[1] * nx + u[1] * ny, l[2] * nx + u[2] * ny);
        uv.push(along[i] / 2, px === A[0] && py === A[1] ? 0 : 1);
      }
    }
    // sargi yonu normal ile uyumlu mu?
    const p0 = new Vector3(pos[base * 3], pos[base * 3 + 1], pos[base * 3 + 2]);
    const p1 = new Vector3(pos[(base + 1) * 3], pos[(base + 1) * 3 + 1], pos[(base + 1) * 3 + 2]);
    const p2 = new Vector3(pos[(base + 2) * 3], pos[(base + 2) * 3 + 1], pos[(base + 2) * 3 + 2]);
    const n0 = new Vector3(nor[base * 3], nor[base * 3 + 1], nor[base * 3 + 2]);
    const flip = new Vector3().crossVectors(p1.clone().sub(p0), p2.clone().sub(p0)).dot(n0) < 0;
    for (let i = 0; i < F.length - 1; i++) {
      const a = base + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      if (!flip) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
};

export const tubeGeometry = (v: Extract<VisualSpec, { kind: "tube" }>): BufferGeometry => {
  const pts = v.points.map((p) => new Vector3(p[0], p[1], p[2]));
  const closed = pts.length > 3 && pts[0].distanceTo(pts[pts.length - 1]) < 0.05;
  if (closed) pts.pop();
  const curve = new CatmullRomCurve3(pts, closed, "centripetal");
  return new TubeGeometry(curve, Math.min(600, Math.max(8, pts.length * 3)), v.radius, 6, closed);
};

/** Bir gorseli (govdeye gore yerel) geometriye donusturur. */
export const visualGeometry = (v: VisualSpec): BufferGeometry => {
  if (v.kind === "sweep") return ensureUv(sweepGeometry(v));
  if (v.kind === "tube") return ensureUv(tubeGeometry(v));
  const g = shapeGeometry(v.shape);
  const m = new Matrix4().compose(
    new Vector3(...v.offset),
    new Quaternion(v.rotation[0], v.rotation[1], v.rotation[2], v.rotation[3]),
    new Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  return ensureUv(g.index ? g : g);
};

export const materialKeyOf = (v: VisualSpec) => `${v.material}|${("color" in v && v.color) || ""}`;

/** Ayni malzemeli gorselleri tek mesh'te birlestirir (draw-call azaltma). */
export const mergeVisuals = (visuals: VisualSpec[]): { key: string; visual: VisualSpec; geometry: BufferGeometry; castShadow: boolean }[] => {
  const groups = new Map<string, { visual: VisualSpec; geos: BufferGeometry[]; castShadow: boolean }>();
  for (const v of visuals) {
    const key = materialKeyOf(v);
    const g = visualGeometry(v);
    const grp = groups.get(key) ?? { visual: v, geos: [], castShadow: false };
    grp.geos.push(g);
    grp.castShadow ||= "castShadow" in v && !!v.castShadow;
    groups.set(key, grp);
  }
  return [...groups.entries()].map(([key, g]) => ({
    key,
    visual: g.visual,
    geometry: g.geos.length === 1 ? g.geos[0] : mergeGeometries(g.geos, false)!,
    castShadow: g.castShadow,
  }));
};
