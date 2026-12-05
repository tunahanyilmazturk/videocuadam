/**
 * Cevre dekoru: parkurun gectigi "dunya". Yalnizca gorseldir; fizik ve sonuc
 * etkilenmez. Yerlesim seed'den turetilir (deterministik).
 *
 *  - sehir:  gece sehri. Parkura yakin binalarin catisi parkurun altinda kalir
 *            (kamerayi kapatmaz, "catilarin ustunde yaris" hissi), uzaktakiler
 *            yuksek silueti olusturur. Isikli pencere dokusu + neon zemin izgarasi.
 *  - kanyon: gun batiminda col. Katmanli kaya kuleleri (mesa) ve kum zemin.
 *  - japonya: alacakaranlik. Sakura agaclari, torii kapilari, pagodalar, ufukta
 *            karli Fuji, kirmizi gunes ve daglar; havada suzulen sakura yapraklari.
 */
import React, { useLayoutEffect, useMemo, useRef } from "react";
import {
  CanvasTexture,
  Color,
  DoubleSide,
  type InstancedMesh,
  type Material,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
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
const Instances: React.FC<{ items: Item[]; material: Material; geometry: "box" | "rock" | "blob" | "cone"; color?: (it: Item) => Color }> = ({ items, material, geometry, color }) => {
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
      {geometry === "box" ? (
        <boxGeometry args={[1, 1, 1]} />
      ) : geometry === "blob" ? (
        <icosahedronGeometry args={[0.5, 1]} />
      ) : geometry === "cone" ? (
        <coneGeometry args={[0.5, 1, 7, 1]} />
      ) : (
        <cylinderGeometry args={[0.42, 0.5, 1, 9, 1]} />
      )}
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

// ------------------------------------------------------------------ japonya
const grassTexture = (seed: string) => {
  const rng = new Rng(`${seed}|grass`);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#5f7d46";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = rng.next() < 0.5 ? "rgba(40,70,30,0.22)" : "rgba(170,200,120,0.18)";
    g.fillRect(rng.range(0, 128), rng.range(0, 128), rng.range(1, 3), rng.range(1, 3));
  }
  // yere dusmus sakura yapraklari
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rng.pick(["#ffc6d4", "#ffb0c4", "#fff0f4"]);
    g.globalAlpha = rng.range(0.5, 0.95);
    g.fillRect(rng.range(0, 128), rng.range(0, 128), 2, 2);
  }
  g.globalAlpha = 1;
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(70, 70);
  t.colorSpace = SRGBColorSpace;
  return t;
};

const at = (x: number, z: number, y0: number, h: number, w: number, d: number, rot: number, tone = 0): Item => ({ x, z, y0, h, w, d, rot, tone });

const JapanScenery: React.FC<{ run: RunData; frame: number; focus: Vector3; camPos?: [number, number, number] }> = ({ run, frame, focus, camPos }) => {
  const built = useMemo(() => {
    const b = run.track.bounds;
    const probe = pathProbe(run);
    const groundY = b.min[1] - 9;
    const cx = (b.min[0] + b.max[0]) / 2;
    const cz = (b.min[2] + b.max[2]) / 2;

    // pagodalar: yakindakiler parkurun altinda kalir, uzaktakiler silueti olusturur
    const pag = scatter(run, "pagoda", 28, [7, 24], 45, [4, 7]).items;
    const pagWalls: Item[] = [];
    const pagRoofs: Item[] = [];
    const pagSpires: Item[] = [];
    for (const p of pag) {
      const h = Math.min(p.h, 46);
      const n = h < 16 ? 3 : 5;
      const w = Math.max(3.5, Math.min(9, h * 0.2));
      const tierH = h / n;
      pagWalls.push(at(p.x, p.z, groundY, h, w * 0.5, w * 0.5, p.rot, 0));
      for (let k = 0; k < n; k++) {
        const ww = w * (1 - 0.12 * k);
        const y = groundY + k * tierH;
        pagWalls.push(at(p.x, p.z, y, tierH * 0.62, ww, ww, p.rot, 1));
        const rh = Math.max(0.35, tierH * 0.13);
        pagRoofs.push(at(p.x, p.z, y + tierH * 0.62, rh, ww * 1.62, ww * 1.62, p.rot));
        pagRoofs.push(at(p.x, p.z, y + tierH * 0.62 + rh, rh * 0.7, ww * 1.2, ww * 1.2, p.rot));
      }
      pagSpires.push(at(p.x, p.z, groundY + h, tierH * 0.9, 0.35, 0.35, 0));
    }

    // torii kapilari: parkurun cevresinde, ust kirisleri parkurun altinda
    const tor = scatter(run, "torii", 20, [3.5, 18], 24, [4, 5.5]).items;
    const pillars: Item[] = [];
    const beams: Item[] = [];
    const caps: Item[] = [];
    for (const t of tor) {
      const H = Math.min(t.h, 18);
      const W = t.w;
      const ux = Math.cos(t.rot);
      const uz = -Math.sin(t.rot);
      for (const s of [-1, 1]) pillars.push(at(t.x + ux * s * W * 0.5, t.z + uz * s * W * 0.5, groundY, H, 0.6, 0.6, 0));
      beams.push(at(t.x, t.z, groundY + H * 0.78, 0.32, W + 0.7, 0.36, t.rot));
      beams.push(at(t.x, t.z, groundY + H, 0.5, W + 1.9, 0.62, t.rot));
      caps.push(at(t.x, t.z, groundY + H + 0.5, 0.24, W + 2.3, 0.74, t.rot));
    }

    // sakura agaclari: zeminde, en uzunu bile parkurun en alt noktasinin altinda kalir
    const rng = new Rng(`${run.seed}|world|sakura`);
    const trunks: Item[] = [];
    const blooms: Item[] = [];
    const rx = (b.max[0] - b.min[0]) / 2 + 70;
    const rz = (b.max[2] - b.min[2]) / 2 + 70;
    for (let i = 0, tries = 0; i < 280 && tries < 4000; tries++) {
      const x = cx + rng.range(-rx, rx);
      const z = cz + rng.range(-rz, rz);
      if (probe(x, z).dist < 2) continue;
      const H = rng.range(4, 7.5);
      trunks.push(at(x, z, groundY, H * 0.55, 0.5, 0.5, 0));
      const cy = groundY + H * 0.66;
      for (let k = 0; k < 3; k++) {
        const s = H * rng.range(0.42, 0.62);
        blooms.push(at(x + rng.range(-0.8, 0.8), z + rng.range(-0.8, 0.8), cy + rng.range(-0.3, 0.9) - s * 0.4, s * 0.8, s, s, rng.range(0, 3), rng.next()));
      }
      i++;
    }

    // ufuk: Fuji, gunes ve daglar (siste kaybolmasinlar diye sissiz)
    const p0 = run.track.path[0];
    const p1 = run.track.path[run.track.path.length - 1];
    let dx = p1[0] - p0[0];
    let dz = p1[2] - p0[2];
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    const fuji = { x: cx + dx * 300, z: cz + dz * 300, y: groundY - 4 };
    const sun = { x: cx + dx * 340 - dz * 70, z: cz + dz * 340 + dx * 70, y: groundY + 150 };
    const ring: Item[] = [];
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2 + rng.range(-0.05, 0.05);
      const ang = Math.atan2(dz, dx);
      const diff = Math.abs(((a - ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (diff < 0.22) continue;
      const r = rng.range(270, 320);
      const rad = rng.range(45, 85);
      ring.push(at(cx + Math.cos(a) * r, cz + Math.sin(a) * r, groundY - 3, rng.range(30, 75), rad * 2, rad * 2, rng.range(0, 3), rng.next()));
    }

    const std = (color: string, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) => new MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...extra });
    return {
      groundY,
      pagWalls,
      pagRoofs,
      pagSpires,
      pillars,
      beams,
      caps,
      trunks,
      blooms,
      ring,
      fuji,
      sun,
      mats: {
        ground: new MeshStandardMaterial({ map: grassTexture(run.seed), roughness: 1, metalness: 0 }),
        wall: std("#ffffff"),
        roof: std("#2b2e36", { roughness: 0.6, flatShading: true }),
        spire: std("#c9a24e", { metalness: 0.6, roughness: 0.4 }),
        red: std("#d33a2f", { roughness: 0.55 }),
        black: std("#1f2128", { roughness: 0.5 }),
        trunk: std("#4a3328", { roughness: 0.95 }),
        bloom: std("#ffffff", { roughness: 0.9, flatShading: true }),
        ring: std("#ffffff", { fog: false, flatShading: true, roughness: 1 }),
        fuji: std("#7a7aa8", { fog: false, roughness: 1 }),
        snow: std("#f6f0f6", { fog: false, roughness: 1 }),
        sun: new MeshBasicMaterial({ color: "#ff5c50", fog: false, toneMapped: false }),
      },
    };
  }, [run]);

  const wallColor = useMemo(() => {
    const core = new Color("#8f2a22");
    const tier = new Color("#e9e0d2");
    return (it: Item) => (it.tone === 0 ? core : tier);
  }, []);
  const bloomColor = useMemo(() => {
    const tones = ["#ffb7c9", "#ffc9d6", "#ff9fb8", "#ffe1e8", "#f7a6bf"].map((c) => new Color(c));
    return (it: Item) => tones[Math.floor(it.tone * tones.length) % tones.length];
  }, []);
  const ringColor = useMemo(() => {
    const near = new Color("#7d7aa9");
    const far = new Color("#d7a6c0");
    return (it: Item) => near.clone().lerp(far, 0.25 + it.tone * 0.6);
  }, []);

  const sunRef = useRef<Mesh>(null);
  useLayoutEffect(() => {
    const b = run.track.bounds;
    sunRef.current?.lookAt((b.min[0] + b.max[0]) / 2, built.sun.y, (b.min[2] + b.max[2]) / 2);
  }, [built, run]);

  const F = built.fuji;
  const FH = 150;
  const FR = 230;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, built.groundY, 0]} material={built.mats.ground} receiveShadow>
        <planeGeometry args={[900, 900]} />
      </mesh>
      <mesh ref={sunRef} position={[built.sun.x, built.sun.y, built.sun.z]} material={built.mats.sun} renderOrder={-5}>
        <circleGeometry args={[62, 48]} />
      </mesh>
      <mesh position={[F.x, F.y + FH / 2, F.z]} material={built.mats.fuji}>
        <coneGeometry args={[FR, FH, 48, 1]} />
      </mesh>
      <mesh position={[F.x, F.y + FH - (FH * 0.3) / 2 + 0.3, F.z]} material={built.mats.snow}>
        <coneGeometry args={[FR * 0.3 * 1.02, FH * 0.3, 48, 1]} />
      </mesh>
      <Instances items={built.ring} material={built.mats.ring} geometry="cone" color={ringColor} />
      <Instances items={built.pagWalls} material={built.mats.wall} geometry="box" color={wallColor} />
      <Instances items={built.pagRoofs} material={built.mats.roof} geometry="box" />
      <Instances items={built.pagSpires} material={built.mats.spire} geometry="rock" />
      <Instances items={built.pillars} material={built.mats.red} geometry="rock" />
      <Instances items={built.beams} material={built.mats.red} geometry="box" />
      <Instances items={built.caps} material={built.mats.black} geometry="box" />
      <Instances items={built.trunks} material={built.mats.trunk} geometry="rock" />
      <Instances items={built.blooms} material={built.mats.bloom} geometry="blob" color={bloomColor} />
      <Petals seed={run.seed} frame={frame} focus={focus} camPos={camPos} />
    </>
  );
};

/** havada suzulen sakura yapraklari: dunyaya sabit (paralaks dogru), kameranin cevresinde sarilir */
const Petals: React.FC<{ seed: string; frame: number; focus: Vector3; camPos?: [number, number, number] }> = ({ seed, frame, focus, camPos }) => {
  const N = 260;
  const S = [26, 16, 26];
  const base = useMemo(() => {
    const rng = new Rng(`${seed}|petals`);
    return Array.from({ length: N }, () => ({
      o: [rng.range(0, 1000), rng.range(0, 1000), rng.range(0, 1000)],
      ph: rng.range(0, Math.PI * 2),
      sp: rng.range(0.7, 1.3),
      spin: [rng.range(0.6, 2.2), rng.range(0.6, 2.2)],
    }));
  }, [seed]);
  const mat = useMemo(() => new MeshStandardMaterial({ color: "#ffc3d2", emissive: new Color("#ff9fb8"), emissiveIntensity: 0.25, side: DoubleSide, roughness: 0.7 }), []);
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new Object3D();
    const t = frame / 60;
    const wrap = (v: number, s: number) => ((((v + s / 2) % s) + s) % s) - s / 2;
    const f = [focus.x, focus.y + 1.5, focus.z];
    base.forEach((p, i) => {
      // dunya konumu: rüzgar + düşüş + salınım
      const wx = p.o[0] + 0.9 * t * p.sp + Math.sin(t * 1.3 + p.ph) * 0.5;
      const wy = p.o[1] - 0.8 * t * p.sp;
      const wz = p.o[2] + 0.45 * t * p.sp + Math.cos(t * 1.1 + p.ph) * 0.4;
      o.position.set(f[0] + wrap(wx - f[0], S[0]), f[1] + wrap(wy - f[1], S[1]), f[2] + wrap(wz - f[2], S[2]));
      o.rotation.set(t * p.spin[0] + p.ph, t * p.spin[1], p.ph);
      // kameranin dibindeki yapraklar ekrani kapatmasin: yaklastikca kuculup kaybolur
      const dc = camPos ? Math.hypot(o.position.x - camPos[0], o.position.y - camPos[1], o.position.z - camPos[2]) : 99;
      const k = Math.max(0, Math.min(1, (dc - 2.2) / 1.5));
      o.scale.set(0.13 * k + 1e-4, 0.09 * k + 1e-4, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, mat, N]} frustumCulled={false}>
      <circleGeometry args={[0.5, 6]} />
    </instancedMesh>
  );
};

export const Scenery: React.FC<{ run: RunData; frame?: number; focus?: Vector3; camPos?: [number, number, number] }> = ({ run, frame = 0, focus, camPos }) => {
  if (run.world === "sehir") return <CityScenery run={run} />;
  if (run.world === "kanyon") return <CanyonScenery run={run} />;
  if (run.world === "japonya") return <JapanScenery run={run} frame={frame} focus={focus ?? new Vector3()} camPos={camPos} />;
  return null;
};
