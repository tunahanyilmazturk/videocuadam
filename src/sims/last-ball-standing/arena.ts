/**
 * Arena yerlesimi: seed'den uretilen, hem fizik (Node) hem de render
 * (tarayici) tarafinda kullanilan saf veri. Uc katmanli dairesel zemin:
 * ic disk (en yuksek, hic dusmez), orta halka ve dis halka (dilimler
 * halinde asamali olarak duser). Ustunde donen kollar ve dis halkada
 * sallanan cekicler bulunur. Tum arena hafifce egilebilir.
 */
import { Rng } from "../../core/rng";
import { ARENA_SCALE, DIFFICULTY, type LastBallConfig } from "./config";

export type V3 = [number, number, number];
export type Q = [number, number, number, number]; // x y z w

// ------------------------------------------------------------------ kuaterniyon
export const qMul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qAxis = (ax: V3, ang: number): Q => {
  const s = Math.sin(ang / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
};
export const qInv = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
export const qRot = (q: Q, v: V3): V3 => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
export const ID: Q = [0, 0, 0, 1];

// ------------------------------------------------------------------ govdeler
export type DiskBody = { id: number; kind: "disk"; r: number; top: number; bottom: number };
export type TileBody = { id: number; kind: "tile"; ring: 1 | 2; index: number; r0: number; r1: number; a0: number; a1: number; top: number; bottom: number; ice: boolean; hole: boolean };
export type ArmsBody = { id: number; kind: "arms"; count: number; angle0: number; dir: 1 | -1; hubR: number; hubTop: number; segs: { r0: number; r1: number; y: number }[]; capR: number };
export type HammerBody = { id: number; kind: "hammer"; host: number; pivot: V3; base: number; amp: number; period: number; phase: number; length: number; headR: number; headLen: number };
export type ArenaBody = DiskBody | TileBody | ArmsBody | HammerBody;

export type ArenaSpec = {
  scale: number;
  r1: number;
  r2: number;
  r3: number;
  tiers: [number, number, number]; // ic, orta, dis ust yuzey yuksekligi
  bodies: ArenaBody[];
  spawn: V3[];
  tilt: { base: number; spin: number; psi0: number };
  dropOrder: { outerStart: number; middleStart: number };
  difficulty: (typeof DIFFICULTY)[keyof typeof DIFFICULTY];
};

export const TIERS: [number, number, number] = [0, 0.12, 0.24];
/** dis halka kenarindaki alcak korkuluk (toplar kendiliginden yuvarlanip dusmesin) */
export const FENCE = { height: 0.34, thick: 0.12 };
export const SLAB = 0.45;

export const tileCentroid = (t: TileBody): V3 => {
  const a = (t.a0 + t.a1) / 2;
  const r = (t.r0 + t.r1) / 2;
  return [Math.cos(a) * r, (t.top + t.bottom) / 2, Math.sin(a) * r];
};

/** Dis halka dilimindeki korkuluk parcasi icin konveks noktalar. */
export const fenceHull = (t: TileBody, arcSeg = 5): number[] => {
  const pts: number[] = [];
  for (const y of [t.top, t.top + FENCE.height]) {
    for (const r of [t.r1 - FENCE.thick, t.r1]) {
      for (let i = 0; i <= arcSeg; i++) {
        const a = t.a0 + ((t.a1 - t.a0) * i) / arcSeg;
        pts.push(Math.cos(a) * r, y, Math.sin(a) * r);
      }
    }
  }
  return pts;
};

/** Konveks-govde carpisma noktalari (ust ve alt yuzey, yay alt bolumlu). */
export const tileHull = (t: TileBody, arcSeg = 5): number[] => {
  const pts: number[] = [];
  for (const y of [t.top, t.bottom]) {
    for (const r of [t.r0, t.r1]) {
      for (let i = 0; i <= arcSeg; i++) {
        const a = t.a0 + ((t.a1 - t.a0) * i) / arcSeg;
        pts.push(Math.cos(a) * r, y, Math.sin(a) * r);
      }
    }
  }
  return pts;
};

export const generateArena = (seed: string, cfg: LastBallConfig, attempt: number): ArenaSpec => {
  const rng = new Rng(`${seed}|arena|${attempt}`);
  const diff = DIFFICULTY[cfg.difficulty] ?? DIFFICULTY.orta;
  const s = ARENA_SCALE[cfg.arenaSize] ?? 1;
  const r1 = 2.4 * s;
  const r2 = 5.0 * s;
  const r3 = 7.6 * s;
  const [tIn, tMid, tOut] = TIERS;
  const bodies: ArenaBody[] = [];
  let id = 0;

  bodies.push({ id: id++, kind: "disk", r: r1, top: tIn, bottom: tIn - SLAB - 0.2 });

  // halkalar
  const ringDef: { ring: 1 | 2; r0: number; r1: number; n: number; top: number }[] = [
    { ring: 1, r0: r1, r1: r2, n: 12, top: tMid },
    { ring: 2, r0: r2, r1: r3, n: 18, top: tOut },
  ];
  const off = rng.range(0, Math.PI * 2);
  const tiles: TileBody[] = [];
  for (const rd of ringDef) {
    const step = (Math.PI * 2) / rd.n;
    const o = off + (rd.ring === 1 ? step / 2 : 0);
    for (let i = 0; i < rd.n; i++) {
      const t: TileBody = { id: id++, kind: "tile", ring: rd.ring, index: i, r0: rd.r0, r1: rd.r1, a0: o + i * step + 0.006, a1: o + (i + 1) * step - 0.006, top: rd.top, bottom: rd.top - SLAB, ice: false, hole: false };
      tiles.push(t);
      bodies.push(t);
    }
  }
  const outer = tiles.filter((t) => t.ring === 2);
  const middle = tiles.filter((t) => t.ring === 1);

  // baslangic bosluklari (dis halkada, birbirine bitisik olmayan)
  if (cfg.obstacles.holes) {
    const idx = rng.fork("holes").shuffle(outer.map((_, i) => i));
    const taken: number[] = [];
    for (const i of idx) {
      if (taken.length >= diff.holes) break;
      if (taken.some((j) => Math.min(Math.abs(i - j), outer.length - Math.abs(i - j)) < 3)) continue;
      taken.push(i);
      outer[i].hole = true;
    }
  }
  // kaygan (buz) yuzeyler
  if (cfg.obstacles.ice) {
    const cand = rng.fork("ice").shuffle([...outer, ...middle].filter((t) => !t.hole));
    cand.slice(0, diff.ice).forEach((t) => (t.ice = true));
  }

  // donen kollar
  if (cfg.obstacles.arms) {
    bodies.push({
      id: id++,
      kind: "arms",
      count: diff.arms,
      angle0: rng.range(0, Math.PI * 2),
      dir: rng.sign(),
      hubR: 0.5,
      hubTop: tIn + 0.75,
      capR: 0.22,
      segs: [
        { r0: 0.5, r1: r1, y: tIn },
        { r0: r1, r1: r2 - 0.3, y: tMid },
      ],
    });
  }

  // cekicler: dis halkada, bosluk olmayan dilimlerde, esit aralikli
  if (cfg.obstacles.hammers) {
    const hr = rng.fork("hammers");
    const n = diff.hammers;
    const start = hr.int(0, outer.length - 1);
    for (let k = 0; k < n; k++) {
      let i = (start + Math.round((k * outer.length) / n)) % outer.length;
      for (let g = 0; g < outer.length && (outer[i].hole || outer[i].ice); g++) i = (i + 1) % outer.length;
      const host = outer[i];
      const a = (host.a0 + host.a1) / 2;
      const rr = (r2 + r3) / 2 + 0.2 * s;
      bodies.push({
        id: id++,
        kind: "hammer",
        host: host.id,
        pivot: [Math.cos(a) * rr, tOut, Math.sin(a) * rr],
        // teget yon (+/-) etrafinda salinim
        base: a + (Math.PI / 2) * hr.sign(),
        amp: hr.range(1.15, 1.35),
        period: hr.range(1.5, 2.1),
        phase: hr.range(0, Math.PI * 2),
        length: 1.05,
        headR: 0.28,
        headLen: 0.9,
      });
    }
  }

  // dogus noktalari: altigen izgara, ic ve orta katman ustu
  const spawn: V3[] = [];
  const sp = rng.fork("spawn");
  const gap = 0.62;
  for (let row = -20; row <= 20; row++) {
    for (let col = -20; col <= 20; col++) {
      const x = (col + (row & 1 ? 0.5 : 0)) * gap;
      const z = row * gap * 0.866;
      const r = Math.hypot(x, z);
      if (r < 1.0 || r > r2 - 0.5) continue;
      spawn.push([x, 0, z]);
    }
  }
  const slots = sp.shuffle(spawn).slice(0, cfg.ballCount);
  if (slots.length < cfg.ballCount) throw new Error("Arena bu kadar top için çok küçük; daha büyük arena seçin.");
  // yukseklik: katmanli yagmur, ilk karede hareket
  const spawnPos: V3[] = slots.map((p, i) => [p[0] + sp.range(-0.05, 0.05), 1.1 + (i % 3) * 0.6 + sp.range(0, 0.3), p[2] + sp.range(-0.05, 0.05)]);

  return {
    scale: s,
    r1,
    r2,
    r3,
    tiers: TIERS,
    bodies,
    spawn: spawnPos,
    tilt: { base: cfg.obstacles.tilt ? diff.tilt : 0, spin: rng.range(0.28, 0.4) * rng.sign(), psi0: rng.range(0, Math.PI * 2) },
    dropOrder: { outerStart: rng.int(0, outer.length - 1), middleStart: rng.int(0, middle.length - 1) },
    difficulty: diff,
  };
};

/** Toplu uretimde benzer arenalari ayirt etmek icin kisa imza. */
export const arenaSignature = (seed: string, cfg: LastBallConfig): string => {
  const a = generateArena(seed, cfg, 0);
  const tiles = a.bodies.filter((b): b is TileBody => b.kind === "tile");
  const holes = tiles.filter((t) => t.hole).map((t) => t.index).join(".");
  const ice = tiles.filter((t) => t.ice).map((t) => `${t.ring}${t.index}`).join(".");
  const arms = a.bodies.find((b) => b.kind === "arms") as ArmsBody | undefined;
  return `${holes}|${ice}|${arms ? arms.dir : 0}|${Math.round(a.tilt.spin * 10)}`;
};
