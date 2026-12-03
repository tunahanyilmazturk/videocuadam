/**
 * Parkurun tek dogruluk kaynagi. Uretici (generator) bu yapiyi olusturur;
 * Rapier bake'i bundan collider'lar, Three.js sahnesi bundan mesh'ler kurar.
 * Hareketli engellerin pozu saf bir t fonksiyonudur (motion.ts), bu yuzden
 * fizik ve goruntu her zaman ayni konumu kullanir.
 */
import type { SegmentType } from "../config";

export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

export type Shape =
  | { type: "box"; size: V3 }
  | { type: "cylinder"; radius: number; height: number }
  | { type: "ball"; radius: number }
  | { type: "mesh"; vertices: number[]; indices: number[] };

export type MaterialKey =
  | "track"
  | "trackAlt"
  | "metal"
  | "gold"
  | "glass"
  | "neon"
  | "accent"
  | "dark"
  | "rubber"
  | "checker"
  | "white";

/** Fizik yuzey tipi: ses sentezinde hangi sesin calacagini belirler */
export type SurfaceKind = "track" | "metal" | "glass" | "rubber";

export type Motion =
  | { type: "spin"; axis: V3; speed: number; phase: number }
  | { type: "pendulum"; axis: V3; amplitude: number; period: number; phase: number }
  | { type: "slide"; dir: V3; amplitude: number; period: number; phase: number }
  | { type: "gate"; dir: V3; distance: number; openAt: number; duration: number };

export type ColliderSpec = {
  shape: Shape;
  offset: V3;
  rotation: Q4;
  surface: SurfaceKind;
  friction?: number;
  restitution?: number;
};

export type VisualSpec =
  | { kind: "shape"; shape: Shape; offset: V3; rotation: Q4; material: MaterialKey; color?: string; castShadow?: boolean }
  | {
      kind: "sweep";
      /** her kare: konum, yanal eksen, yukari eksen */
      frames: { p: V3; l: V3; u: V3 }[];
      /** kapali profil (yanal, yukari) */
      profile: [number, number][];
      closed: boolean;
      material: MaterialKey;
      color?: string;
      castShadow?: boolean;
    }
  | {
      kind: "tube";
      points: V3[];
      radius: number;
      material: MaterialKey;
      color?: string;
    };

export type BodySpec = {
  id: string;
  position: V3;
  rotation: Q4;
  motion?: Motion;
  colliders: ColliderSpec[];
  visuals: VisualSpec[];
};

export type SegmentMeta = {
  type: SegmentType;
  sStart: number;
  sEnd: number;
  color: string;
  /** kamera icin odak noktasi (spiral/huni merkezi, plinko panosu) */
  anchor?: V3;
  /** bolumun ana yatay yonu (radyan) */
  yaw?: number;
};

export type TrackSpec = {
  width: number;
  bodies: BodySpec[];
  /** bilye merkezi yuksekliginde orta cizgi (ilerleme/siralama icin) */
  path: V3[];
  pathS: number[];
  finishS: number;
  finishPos: V3;
  finishTangent: V3;
  finishLateral: V3;
  startSlots: V3[];
  segments: SegmentMeta[];
  bounds: { min: V3; max: V3 };
};
