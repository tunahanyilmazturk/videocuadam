/**
 * Cevre dekoru: parkurun gectigi "dunya". Yalnizca gorseldir; fizik ve sonuc
 * etkilenmez. Yerlesim seed'den turetilir (deterministik).
 *
 *  - sehir:  gece sehri. Parkura yakin binalarin catisi parkurun altinda kalir
 *            (kamerayi kapatmaz, "catilarin ustunde yaris" hissi), uzaktakiler
 *            yuksek silueti olusturur. Isikli pencere dokusu + neon zemin izgarasi.
 *  - kanyon: gun batiminda col. Katmanli kaya kuleleri (mesa) ve kum zemin.
 */
import React, { useLayoutEffect, useMemo, useRef } from "react";
import {
  CanvasTexture,
  Color,
  type InstancedMesh,
  type Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import { Rng } from "../../../core/rng";
import type { RunData } from "../run";

type Item = { x: number; z: number; y0: number; h: number; w: number; d: number; rot: number; tone: number };

/** parkur yolunun yatay yakinligi: en yakin mesafe ve o noktadaki en dusuk yukseklik */
const pathProbe = (run: RunData) => {
  const pts = run.track.path.filter((_, i) => i % 6 === 0);
  return (x: number, z: number) => {
    let best = Infinity;
    let y = Infinity;
    for (const p of pts) {
      const d = Math.hypot(p[0] - x, p[2] - z);
      if (d < best) best = d;
      if (d < 14) y = Math.min(y, p[1]);
    }
    return { dist: best, minY: y };
  };
};

const scatter = (run: RunData, salt: string, count: number, near: [number, number], far: number, size: [number, number]) => {
  const rng = new Rng(`${run.seed}|world|${salt}`);
  const b = run.track.bounds;
  const probe = pathProbe(run);
  const groundY = b.min[1] - 9;
  const items: Item[] = [];
  const cx = (b.min[0] + b.max[0]) / 2;
  const cz = (b.min[2] + b.max[2]) / 2;
  const rx = (b.max[0] - b.min[0]) / 2 + far;
  const rz = (b.max[2] - b.min[2]) / 2 + far;
  for (let tries = 0; items.length < count && tries < count * 30; tries++) {
    const x = cx + rng.range(-rx, rx);
    const z = cz + rng.range(-rz, rz);
    const w = rng.range(size[0], size[1]);
    const { dist, minY } = probe(x, z);
    const clear = dist - w * 0.75;
    if (clear < near[0]) continue;
    let top: number;
    if (clear < near[1] && Number.isFinite(minY)) {
      // yakin: cati parkurun altinda kalir
      top = minY - rng.range(1.6, 6);
    } else {
      top = b.max[1] + rng.range(-8, 26);
    }
    const h = top - groundY;
    if (h < 2) continue;
    if (items.some((o) => Math.hypot(o.x - x, o.z - z) < (o.w + w) * 0.55)) continue;
    items.push({ x, z, y0: groundY, h, w, d: w * rng.range(0.7, 1.3), rot: rng.range(0, Math.PI), tone: rng.next() });
  }
  return { items, groundY };
};

// ------------------------------------------------------------------ dokular
const windowTexture = (seed: string, palette: string[]) => {
  const rng = new Rng(`${seed}|windows`);
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000000";
  g.fillRect(0, 0, 128, 256);
  for (let y = 4; y < 256; y += 10) {
    for (let x = 4; x < 128; x += 9) {
      if (rng.next() < 0.42) continue;
      const col = rng.pick(palette);
      g.globalAlpha = rng.range(0.35, 1);
      g.fillStyle = col;
      g.fillRect(x, y, 5, 6);
    }
  }
  g.globalAlpha = 1;
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
};

const gridTexture = (line: string) => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000000";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = line;
  g.lineWidth = 3;
  g.strokeRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(90, 90);
  t.colorSpace = SRGBColorSpace;
  return t;
};

const strataTexture = (seed: string) => {
  const rng = new Rng(`${seed}|strata`);
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 256;
  const g = c.getContext("2d")!;
  const tones = ["#b4562e", "#c96b3a", "#d98b52", "#9c4526", "#e2a46b", "#8a3d22"];
  let y = 0;
  while (y < 256) {
    const h = rng.int(6, 26);
    g.fillStyle = rng.pick(tones);
    g.fillRect(0, y, 16, h);
    y += h;
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
};

const sandTexture = (seed: string) => {
  const rng = new Rng(`${seed}|sand`);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c98a55";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rng.next() < 0.5 ? "rgba(120,60,30,0.18)" : "rgba(255,220,170,0.16)";
    g.fillRect(rng.range(0, 128), rng.range(0, 128), rng.range(1, 3), rng.range(1, 3));
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(60, 60);
  t.colorSpace = SRGBColorSpace;
  return t;
};

// ------------------------------------------------------------------ ortak instanced katman
const Instances: React.FC<{ items: Item[]; material: Material; geometry: "box" | "rock"; color?: (it: Item) => Color }> = ({ items, material, geometry, color }) => {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new Object3D();
    items.forEach((it, i) => {
      o.position.set(it.x, it.y0 + it.h / 2, it.z);
      o.rotation.set(0, it.rot, 0);
      o.scale.set(it.w, it.h, it.d);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (color) m.setColorAt(i, color(it));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [items, color]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, material, items.length]} frustumCulled={false} receiveShadow>
      {geometry === "box" ? <boxGeometry args={[1, 1, 1]} /> : <cylinderGeometry args={[0.42, 0.5, 1, 9, 1]} />}
    </instancedMesh>
  );
};

// ------------------------------------------------------------------ neon sehir
const CityScenery: React.FC<{ run: RunData }> = ({ run }) => {
  const P = run.palette;
  const { classes, roofs, groundY, groundMat } = useMemo(() => {
    const { items, groundY } = scatter(run, "city", 230, [5.5, 24], 70, [3, 9]);
    // yukseklik sinifina gore pencere dokusu tekrari (pencereler uzamasin)
    const bounds = [0, 14, 28, 46, Infinity];
    const tex = windowTexture(run.seed, ["#ffd59a", "#9fe9ff", P.neon, "#ffffff", P.accent]);
    const classes = bounds.slice(0, -1).map((lo, k) => {
      const hi = bounds[k + 1];
      const its = items.filter((it) => it.h >= lo && it.h < hi);
      const t = tex.clone();
      t.needsUpdate = true;
      t.repeat.set(1, Math.max(1, Math.round(((lo + Math.min(hi, 70)) / 2) / 9)));
      const mat = new MeshStandardMaterial({ color: "#0b0c18", roughness: 0.55, metalness: 0.35, emissive: new Color("#ffffff"), emissiveMap: t, emissiveIntensity: 1.15 });
      return { its, mat };
    });
    // catilarda neon seritler
    const rng = new Rng(`${run.seed}|roofs`);
    const roofs = items
      .filter(() => rng.next() < 0.45)
      .map((it) => ({ ...it, y0: it.y0 + it.h, h: 0.18, w: it.w * 1.02, d: it.d * 1.02 }));
    const groundMat = new MeshStandardMaterial({ color: "#05050b", roughness: 0.3, metalness: 0.6, emissive: new Color(P.neon), emissiveMap: gridTexture("#ffffff"), emissiveIntensity: 0.35 });
    return { classes, roofs, groundY, groundMat };
  }, [run, P]);
  const roofMat = useMemo(() => new MeshBasicMaterial({ toneMapped: false }), []);
  const roofColor = useMemo(() => {
    const a = new Color(P.neon).multiplyScalar(1.5);
    const b = new Color(P.accent).multiplyScalar(1.5);
    return (it: Item) => (it.tone < 0.5 ? a : b);
  }, [P]);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY, 0]} material={groundMat} receiveShadow>
        <planeGeometry args={[900, 900]} />
      </mesh>
      {classes.map((c, i) => (
        <Instances key={i} items={c.its} material={c.mat} geometry="box" />
      ))}
      <Instances items={roofs} material={roofMat} geometry="box" color={roofColor} />
    </>
  );
};

// ------------------------------------------------------------------ kizil kanyon
const CanyonScenery: React.FC<{ run: RunData }> = ({ run }) => {
  const { rocks, groundY, rockMat, groundMat } = useMemo(() => {
    const { items, groundY } = scatter(run, "canyon", 120, [6, 26], 75, [5, 16]);
    const t = strataTexture(run.seed);
    t.repeat.set(3, 2);
    const rockMat = new MeshStandardMaterial({ map: t, roughness: 0.92, metalness: 0, flatShading: true });
    const groundMat = new MeshStandardMaterial({ map: sandTexture(run.seed), roughness: 1, metalness: 0 });
    return { rocks: items, groundY, rockMat, groundMat };
  }, [run]);
  const tint = useMemo(() => (it: Item) => new Color("#ffffff").lerp(new Color("#c07a5a"), it.tone * 0.5), []);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY, 0]} material={groundMat} receiveShadow>
        <planeGeometry args={[900, 900]} />
      </mesh>
      <Instances items={rocks} material={rockMat} geometry="rock" color={tint} />
    </>
  );
};

export const Scenery: React.FC<{ run: RunData }> = ({ run }) => {
  if (run.world === "sehir") return <CityScenery run={run} />;
  if (run.world === "kanyon") return <CanyonScenery run={run} />;
  return null;
};
