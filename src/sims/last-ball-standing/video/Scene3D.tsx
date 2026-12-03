/**
 * Hayatta Kalma Arenasi 3D sahnesi. Her sey kayitli pozlardan ve
 * useCurrentFrame()'den turetilir (render sirasinda fizik yok).
 */
import { useThree } from "@react-three/fiber";
import React, { useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  CapsuleGeometry,
  Color,
  type DirectionalLight,
  Fog,
  type Group,
  type InstancedMesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  type PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  BoxGeometry,
  Vector3,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { type ArmsBody, type ArenaBody, type HammerBody, qAxis, qMul, type TileBody } from "../arena";
import type { Theme } from "../config";
import { BALL_STRIDE, BODY_STRIDE, CAM_STRIDE, type LbsRun } from "../run";
import { fenceGeometry, plateTexture, tileGeometry, trimGeometry } from "./geometry";

const rotY = (ang: number) => qAxis([0, 1, 0], -ang);

// ------------------------------------------------------------------ ortam + isik
export const Atmosphere: React.FC<{ theme: Theme }> = ({ theme }) => {
  const { gl, scene } = useThree();
  useMemo(() => {
    const pm = new PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    scene.environmentIntensity = 0.55;
    scene.background = new Color(theme.background);
    scene.fog = new Fog(theme.fog, 42, 95);
  }, [gl, scene, theme]);
  return null;
};

export const Lights: React.FC<{ theme: Theme; radius: number }> = ({ theme, radius }) => {
  const key = useRef<DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = key.current!;
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
    l.shadow.camera.updateProjectionMatrix();
  });
  const R = radius + 1.5;
  return (
    <>
      <hemisphereLight args={["#c9d3ea", "#141418", 0.75]} />
      <directionalLight
        ref={key}
        color={theme.key}
        intensity={3.1}
        position={[7, 18, 9]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
        shadow-camera-left={-R}
        shadow-camera-right={R}
        shadow-camera-top={R}
        shadow-camera-bottom={-R}
        shadow-camera-near={2}
        shadow-camera-far={45}
      />
      <directionalLight color={theme.rim} intensity={1.1} position={[-12, 6, -14]} />
      <spotLight color={theme.key} intensity={60} distance={30} angle={0.55} penumbra={0.8} decay={1.6} position={[0, 14, 0]} />
    </>
  );
};

export const CameraRig: React.FC<{ camera: Float32Array; frame: number }> = ({ camera, frame }) => {
  const cam = useThree((s) => s.camera) as PerspectiveCamera;
  const o = Math.min(frame, camera.length / CAM_STRIDE - 1) * CAM_STRIDE;
  useLayoutEffect(() => {
    cam.position.set(camera[o], camera[o + 1], camera[o + 2]);
    cam.fov = camera[o + 6];
    cam.near = 0.1;
    cam.far = 400;
    cam.up.set(0, 1, 0);
    cam.lookAt(camera[o + 3], camera[o + 4], camera[o + 5]);
    cam.updateProjectionMatrix();
  });
  return null;
};

// ------------------------------------------------------------------ malzemeler
export const useMaterials = (run: LbsRun) =>
  useMemo(() => {
    const th = run.theme;
    const plate = plateTexture(run.seed);
    const floor = (c: string) =>
      new MeshStandardMaterial({ color: new Color(c), map: plate, metalness: 0.72, roughness: 0.44, envMapIntensity: 1.1 });
    const metal = new MeshStandardMaterial({ color: th.metal, metalness: 0.92, roughness: 0.28 });
    const dark = new MeshStandardMaterial({ color: "#1c1d22", metalness: 0.85, roughness: 0.35 });
    const accent = new MeshStandardMaterial({ color: th.accent, metalness: 0.95, roughness: 0.22 });
    const ice = new MeshPhysicalMaterial({ color: th.ice, metalness: 0.1, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.9 });
    return { th, plate, floor, metal, dark, accent, ice };
  }, [run]);

// ------------------------------------------------------------------ arena govdeleri
type Mats = ReturnType<typeof useMaterials>;

const TileMesh: React.FC<{ t: TileBody; mats: Mats; warn: number; outerRing: boolean }> = ({ t, mats, warn, outerRing }) => {
  const geo = useMemo(() => tileGeometry(t), [t]);
  const fence = useMemo(() => (outerRing ? fenceGeometry(t) : null), [t, outerRing]);
  const trim = useMemo(() => trimGeometry(t), [t]);
  const mat = useMemo(() => (t.ice ? mats.ice.clone() : mats.floor(t.ring === 1 ? mats.th.floorInner : mats.th.floor)), [t, mats]);
  const base = useMemo(() => mat.color.clone(), [mat]);
  // uyari: sari-turuncu nabiz (titreme kayitli pozdan gelir)
  mat.color.copy(base).lerp(new Color(mats.th.warn), 0.55 * warn);
  mat.emissive.set(mats.th.warn).multiplyScalar(0.3 * warn);
  return (
    <>
      <mesh geometry={geo} material={mat} castShadow receiveShadow />
      <mesh geometry={trim} material={mats.accent} receiveShadow />
      {fence ? <mesh geometry={fence} material={mats.metal} castShadow receiveShadow /> : null}
    </>
  );
};

const DiskMesh: React.FC<{ r: number; top: number; bottom: number; mats: Mats }> = ({ r, top, bottom, mats }) => {
  const mat = useMemo(() => mats.floor(mats.th.floorInner), [mats]);
  return (
    <>
      <mesh position={[0, (top + bottom) / 2, 0]} material={mat} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, top - bottom, 96, 1]} />
      </mesh>
      {/* ic diskin kenar halkasi ve alttaki gimbal */}
      <mesh position={[0, top + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.accent}>
        <ringGeometry args={[r - 0.07, r, 96]} />
      </mesh>
      <mesh position={[0, bottom - 0.15, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.dark} castShadow>
        <torusGeometry args={[1.5, 0.14, 16, 64]} />
      </mesh>
    </>
  );
};

const ArmsMesh: React.FC<{ b: ArmsBody; mats: Mats }> = ({ b, mats }) => {
  const parts = useMemo(() => {
    const out: { geo: CapsuleGeometry | BoxGeometry; pos: [number, number, number]; quat: [number, number, number, number] }[] = [];
    for (let j = 0; j < b.count; j++) {
      const ang = (Math.PI * 2 * j) / b.count;
      for (const s of b.segs) {
        const len = s.r1 - s.r0;
        const mid = (s.r0 + s.r1) / 2;
        const q = qMul(rotY(ang), qAxis([0, 0, 1], -Math.PI / 2));
        out.push({ geo: new CapsuleGeometry(b.capR, Math.max(0.1, len - 2 * b.capR), 8, 20), pos: [Math.cos(ang) * mid, s.y + b.capR + 0.03, Math.sin(ang) * mid], quat: q });
      }
      const s1 = b.segs[1];
      const h = b.segs[0].y + 0.5 - s1.y;
      out.push({ geo: new BoxGeometry(0.24, h, b.capR * 2), pos: [Math.cos(ang) * s1.r0, (b.segs[0].y + 0.5 + s1.y) / 2, Math.sin(ang) * s1.r0], quat: rotY(ang) });
    }
    return out;
  }, [b]);
  const hubH = b.hubTop - b.segs[0].y;
  return (
    <>
      <mesh position={[0, b.segs[0].y + hubH / 2, 0]} material={mats.dark} castShadow receiveShadow>
        <cylinderGeometry args={[b.hubR, b.hubR * 1.08, hubH, 48]} />
      </mesh>
      <mesh position={[0, b.hubTop, 0]} material={mats.accent} castShadow>
        <sphereGeometry args={[b.hubR, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geo} position={p.pos} quaternion={p.quat} material={mats.accent} castShadow receiveShadow />
      ))}
    </>
  );
};

const HammerMesh: React.FC<{ h: HammerBody; mats: Mats }> = ({ h, mats }) => (
  <>
    <mesh position={[0, 0.35, 0]} material={mats.dark} castShadow>
      <cylinderGeometry args={[0.16, 0.2, 0.7, 24]} />
    </mesh>
    <mesh position={[h.length / 2, 0.5, 0]} material={mats.metal} castShadow>
      <boxGeometry args={[h.length, 0.14, 0.14]} />
    </mesh>
    <mesh position={[h.length, h.headR + 0.03, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.accent} castShadow receiveShadow>
      <cylinderGeometry args={[h.headR, h.headR, h.headLen, 32]} />
    </mesh>
    {[-1, 1].map((sg) => (
      <mesh key={sg} position={[h.length, h.headR + 0.03, (sg * h.headLen) / 2]} rotation={[Math.PI / 2, 0, 0]} material={mats.dark}>
        <cylinderGeometry args={[h.headR * 1.04, h.headR * 1.04, 0.06, 32]} />
      </mesh>
    ))}
  </>
);

/** Arena: her govde kayitli pozuyla yerlestirilir. */
export const Arena: React.FC<{ run: LbsRun; bodies: Float32Array; t: number; mats: Mats }> = ({ run, bodies, t, mats }) => {
  const byId = useMemo(() => new Map<number, ArenaBody>(run.arena.bodies.map((b) => [b.id, b])), [run]);
  const warnOf = useMemo(() => new Map(run.drops.map((d) => [d.id, d])), [run]);
  return (
    <>
      {/* sabit destek kolonu */}
      <mesh position={[0, -11, 0]} material={mats.dark} receiveShadow>
        <cylinderGeometry args={[0.75, 1.1, 20, 40]} />
      </mesh>
      {run.bodyIds.map((id, i) => {
        const b = byId.get(id)!;
        const o = i * BODY_STRIDE;
        const y = bodies[o + 1];
        if (y < -45) return null;
        const pos: [number, number, number] = [bodies[o], y, bodies[o + 2]];
        const quat: [number, number, number, number] = [bodies[o + 3], bodies[o + 4], bodies[o + 5], bodies[o + 6]];
        let node: React.ReactNode = null;
        if (b.kind === "disk") node = <DiskMesh r={b.r} top={b.top} bottom={b.bottom} mats={mats} />;
        else if (b.kind === "tile") {
          const d = warnOf.get(b.id);
          const warn = d && t >= d.warnAt && t < d.dropAt + 0.4 ? 0.5 + 0.5 * Math.sin((t - d.warnAt) * Math.PI * 2 * 3.2 - Math.PI / 2) : 0;
          node = <TileMesh t={b} mats={mats} warn={warn} outerRing={b.ring === 2} />;
        } else if (b.kind === "arms") node = <ArmsMesh b={b} mats={mats} />;
        else node = <HammerMesh h={b} mats={mats} />;
        return (
          <group key={id} position={pos} quaternion={quat}>
            {node}
          </group>
        );
      })}
    </>
  );
};

// ------------------------------------------------------------------ toplar
export const Balls: React.FC<{ run: LbsRun; sample: Float32Array; lift?: { b: number; y: number; spin: number } }> = ({ run, sample, lift }) => {
  const ref = useRef<InstancedMesh>(null);
  const geo = useMemo(() => new SphereGeometry(run.ballRadius, 40, 28), [run]);
  const mat = useMemo(
    () => new MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.14, envMapIntensity: 1.1 }),
    [],
  );
  const dummy = useMemo(() => new Object3D(), []);
  const qx = useMemo(() => new Quaternion(), []);
  useLayoutEffect(() => {
    const m = ref.current!;
    const c = new Color();
    for (let b = 0; b < run.ballCount; b++) m.setColorAt(b, c.set(run.teams[run.teamOf[b]].hex));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [run]);
  useLayoutEffect(() => {
    const m = ref.current!;
    for (let b = 0; b < run.ballCount; b++) {
      const o = b * BALL_STRIDE;
      const y = sample[o + 1];
      dummy.position.set(sample[o], y, sample[o + 2]);
      dummy.quaternion.set(sample[o + 3], sample[o + 4], sample[o + 5], sample[o + 6]);
      dummy.scale.setScalar(y < -40 ? 0 : 1);
      if (lift && lift.b === b) {
        dummy.position.y += lift.y;
        qx.setFromAxisAngle(new Vector3(0, 1, 0), lift.spin);
        dummy.quaternion.premultiply(qx);
      }
      dummy.updateMatrix();
      m.setMatrixAt(b, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, run.ballCount]} castShadow receiveShadow frustumCulled={false} />;
};

/** Kazananin altinda yumusak renkli parilti (yalnizca final/kutlama). */
export const WinnerGlow: React.FC<{ pos: Vector3; color: string; k: number; r: number }> = ({ pos, color, k, r }) => {
  const geo = useMemo(() => new RingGeometry(r * 1.15, r * 2.3, 64), [r]);
  const grp = useRef<Group>(null);
  return (
    <group ref={grp} position={[pos.x, pos.y - r + 0.012, pos.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh geometry={geo}>
        <meshBasicMaterial color={color} transparent opacity={0.2 * k} blending={AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
};

