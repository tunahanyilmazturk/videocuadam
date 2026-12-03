/**
 * Fizik Dayaniklilik Testleri 3D sahnesi. Her kare yalnizca kayitli cozucu
 * verisinden (samples.bin) ve kamera kaydindan turetilir; render sirasinda fizik yok.
 * Parca/kirik hareketleri (levha parcalari, cam kiriklari) cozucunun belirledigi
 * an ve yerden baslayan kinematik gorsellestirmedir (sonucu etkilemez).
 */
import { useThree } from "@react-three/fiber";
import React, { useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Fog,
  Group,
  InstancedMesh,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  type PointLight,
  Quaternion,
  Scene,
  Shape,
  SphereGeometry,
  type SpotLight,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TetrahedronGeometry,
  Vector2,
  Vector3,
} from "three";
import { Rng } from "../../../core/rng";
import { CAM_STRIDE, type DlRun, NR_OUT, NS, S, type StationRun, stationX, videoTimeOf } from "../run";
import { crackTexture, flameSprite, labelTexture, materialBase, oxideTexture, radialSprite, roughTexture, smokeSprite, wallTexture } from "./textures";

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (x: number) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};

/** kara cisim isimasi rengi (yaklasik, Tanner Helland) */
export const blackbody = (Tc: number): Color => {
  const t = (Tc + 273.15) / 100;
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return new Color(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255).convertSRGBToLinear();
};
/** gorunur akkorluk siddeti (Draper noktasi ~525 °C civarinda baslar) */
export const glowLevel = (Tc: number) => Math.pow(clamp((Tc - 480) / 560, 0, 1.25), 2.3);

// ------------------------------------------------------------------ ortam
/** Karanlik studyo ortami: tepe softbox + iki dikey serit + arka kenar isigi (yansimalar icin). */
const studioEnv = () => {
  const sc = new Scene();
  const room = new Mesh(new BoxGeometry(10, 6, 10), new MeshBasicMaterial({ color: new Color("#050506"), side: BackSide }));
  room.position.y = 2;
  sc.add(room);
  const panel = (w: number, h: number, pos: [number, number, number], look: [number, number, number], c: string, k: number) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    sc.add(m);
  };
  panel(2.2, 1.2, [0, 3.2, 0.6], [0, 0, 0], "#ffffff", 3.2); // tepe softbox
  panel(0.35, 2.4, [-2.6, 1.2, 1.4], [0, 0.4, 0], "#ffffff", 4.5); // sol serit
  panel(0.35, 2.4, [2.6, 1.2, 1.2], [0, 0.4, 0], "#fff4e8", 3.5); // sag serit
  panel(3.0, 0.25, [0, 1.0, -3.5], [0, 0.4, 0], "#9fb4ff", 1.6); // arka kenar
  return sc;
};

export const Atmosphere: React.FC<{ run: DlRun }> = ({ run }) => {
  const { gl, scene } = useThree();
  useMemo(() => {
    const pm = new PMREMGenerator(gl);
    scene.environment = pm.fromScene(studioEnv(), 0.02).texture;
    pm.dispose();
    scene.environmentIntensity = 0.85;
    scene.background = new Color(run.theme.background);
    scene.fog = new Fog(run.theme.background, 2.2, 5.5);
  }, [gl, scene, run]);
  return null;
};

export const CameraRig: React.FC<{ camera: Float32Array; frame: number }> = ({ camera, frame }) => {
  const cam = useThree((s) => s.camera) as PerspectiveCamera;
  const o = Math.min(frame, camera.length / CAM_STRIDE - 1) * CAM_STRIDE;
  useLayoutEffect(() => {
    cam.position.set(camera[o], camera[o + 1], camera[o + 2]);
    cam.fov = camera[o + 6];
    cam.near = 0.01;
    cam.far = 20;
    cam.up.set(0, 1, 0);
    cam.lookAt(camera[o + 3], camera[o + 4], camera[o + 5]);
    cam.updateProjectionMatrix();
  });
  return null;
};

export const Room: React.FC<{ run: DlRun }> = ({ run }) => {
  const th = run.theme;
  const wall = useMemo(() => {
    const t = wallTexture(run.seed, th.wall);
    t.repeat.set(4, 2);
    return t;
  }, [run, th]);
  const n = run.stations.length;
  const len = (n - 1) * run.spacing + 1.6;
  return (
    <group>
      {/* tezgah: koyu epoksi */}
      <mesh position={[0, -0.025, 0]} receiveShadow>
        <boxGeometry args={[len + 1.2, 0.05, 1.3]} />
        <meshPhysicalMaterial color={th.bench} roughness={0.55} metalness={0.05} clearcoat={0.35} clearcoatRoughness={0.35} envMapIntensity={0.5} />
      </mesh>
      {/* tezgah on kenari */}
      <mesh position={[0, -0.03, 0.66]}>
        <boxGeometry args={[len + 1.2, 0.06, 0.02]} />
        <meshStandardMaterial color="#2a2d33" metalness={0.8} roughness={0.35} />
      </mesh>
      {/* arka duvar */}
      <mesh position={[0, 0.9, -0.62]}>
        <planeGeometry args={[len + 3, 2.4]} />
        <meshStandardMaterial map={wall} roughness={0.85} metalness={0.1} />
      </mesh>
      {/* duvar isik seritleri (bokeh icin) */}
      {[-1.4, -0.7, 0, 0.7, 1.4].map((x, k) => (
        <mesh key={k} position={[x * (len / 3.2), 0.75 + (k % 2) * 0.1, -0.6]}>
          <planeGeometry args={[0.018, 0.7]} />
          <meshBasicMaterial color={k === 2 ? th.accent : th.rim} transparent opacity={0.35} toneMapped={false} />
        </mesh>
      ))}
      {/* raf siluetleri */}
      <mesh position={[0, 1.18, -0.5]}>
        <boxGeometry args={[len + 1.5, 0.02, 0.2]} />
        <meshStandardMaterial color="#121418" metalness={0.6} roughness={0.5} />
      </mesh>
    </group>
  );
};

export const LabLights: React.FC<{ run: DlRun; focusX: number; wide: boolean }> = ({ run, focusX, wide }) => {
  const key = useRef<SpotLight>(null);
  const H = run.support.height;
  useLayoutEffect(() => {
    const l = key.current!;
    l.target.position.set(focusX, H, 0);
    l.target.updateMatrixWorld();
  });
  const th = run.theme;
  return (
    <>
      <hemisphereLight args={["#c4c8d0", "#0b0c0e", wide ? 0.35 : 0.22]} />
      <spotLight
        ref={key}
        color={th.key}
        intensity={wide ? 7 : 9}
        distance={3}
        angle={wide ? 0.9 : 0.42}
        penumbra={0.75}
        decay={1.4}
        position={[focusX + 0.12, H + 0.85, 0.42]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.01}
        shadow-camera-near={0.2}
        shadow-camera-far={2.5}
      />
      <directionalLight color={th.rim} intensity={0.3} position={[-1.2, 0.9, -1.4]} />
      <directionalLight color={th.key} intensity={0.35} position={[1.5, 1.2, 1.6]} />
    </>
  );
};

// ------------------------------------------------------------------ istasyon
export type StationVis = {
  st: StationRun;
  s: Float32Array; // ornek
  t: number; // istasyonun sim zamani
  vt: number;
  active: boolean;
  /** istasyonun herhangi bir alanini herhangi bir sim zamaninda okur */
  fieldAt: (field: number, t: number) => number;
};

type Shared = ReturnType<typeof useShared>;
export const useShared = (run: DlRun) =>
  useMemo(() => {
    const oxide = oxideTexture(run.seed);
    const rough = roughTexture(run.seed);
    const glow = radialSprite([
      [0, "rgba(255,255,255,1)"],
      [0.25, "rgba(255,255,255,0.45)"],
      [0.6, "rgba(255,255,255,0.08)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    const smoke = smokeSprite(run.seed);
    const flame = flameSprite();
    const spark = radialSprite([
      [0, "rgba(255,255,255,1)"],
      [0.3, "rgba(255,255,255,0.7)"],
      [1, "rgba(255,255,255,0)"],
    ], 64);
    const glassCrack = crackTexture(run.seed);
    return { oxide, rough, glow, smoke, flame, spark, glassCrack };
  }, [run]);

export const Station: React.FC<{ run: DlRun; vis: StationVis; shared: Shared }> = ({ run, vis, shared }) => {
  const { st } = vis;
  const x = stationX(run, st.index);
  const H = run.support.height;
  const yS = H + st.t;
  return (
    <group position={[x, 0, 0]}>
      <Holder run={run} st={st} />
      <Cup run={run} vis={vis} shared={shared} />
      <Sheet run={run} vis={vis} />
      <HotObject run={run} vis={vis} shared={shared} yS={yS} />
      <Effects run={run} vis={vis} shared={shared} yS={yS} />
      <Plaque run={run} st={st} />
    </group>
  );
};

const Plaque: React.FC<{ run: DlRun; st: StationRun }> = ({ run, st }) => {
  const t = useMemo(() => labelTexture([`${st.index + 1} · ${st.short}`, `${st.thicknessMm} mm`], run.theme.accent), [st, run]);
  const r = run.support.innerR + run.support.wall;
  return (
    <mesh position={[0, 0.002, r + 0.07]} rotation={[-Math.PI / 2 + 0.25, 0, 0]}>
      <planeGeometry args={[0.12, 0.0375]} />
      <meshStandardMaterial map={t} roughness={0.6} metalness={0.2} />
    </mesh>
  );
};

/** elektromiknatisli tutucu: taban, dikey cubuk, kol, miknatis */
const Holder: React.FC<{ run: DlRun; st: StationRun }> = ({ run, st }) => {
  const H = run.support.height;
  const top = H + st.t + run.dropHeight + run.object.height;
  const zBack = -(run.support.innerR + run.support.wall + 0.06);
  const armY = top + 0.05;
  return (
    <group>
      <mesh position={[0, 0.006, zBack]} castShadow receiveShadow>
        <boxGeometry args={[0.1, 0.012, 0.08]} />
        <meshStandardMaterial color="#1d2025" metalness={0.85} roughness={0.32} />
      </mesh>
      <mesh position={[0, armY / 2, zBack]} castShadow>
        <cylinderGeometry args={[0.006, 0.006, armY, 20]} />
        <meshStandardMaterial color="#b8bec7" metalness={0.95} roughness={0.22} />
      </mesh>
      <mesh position={[0, armY, zBack / 2]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.005, 0.005, Math.abs(zBack), 16]} />
        <meshStandardMaterial color="#b8bec7" metalness={0.95} roughness={0.22} />
      </mesh>
      <mesh position={[0, armY, zBack]}>
        <boxGeometry args={[0.024, 0.024, 0.024]} />
        <meshStandardMaterial color="#2b2f36" metalness={0.8} roughness={0.35} />
      </mesh>
      {/* miknatis */}
      <mesh position={[0, top + 0.025, 0]} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.05, 40]} />
        <meshStandardMaterial color="#202328" metalness={0.75} roughness={0.38} />
      </mesh>
      <mesh position={[0, top + 0.03, 0]}>
        <cylinderGeometry args={[0.0315, 0.0315, 0.022, 40]} />
        <meshStandardMaterial color="#b0642e" metalness={0.9} roughness={0.3} />
      </mesh>
      <mesh position={[0, armY, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.02, 20]} />
        <meshStandardMaterial color="#2b2f36" metalness={0.8} roughness={0.35} />
      </mesh>
    </group>
  );
};

// ------------------------------------------------------------------ sicak cisim
const HotObject: React.FC<{ run: DlRun; vis: StationVis; shared: Shared; yS: number }> = ({ run, vis, shared, yS }) => {
  const o = run.object;
  const s = vis.s;
  const Tb = s[S.Tb];
  const geo = useMemo(() => {
    if (o.shape === "kure") return new SphereGeometry(o.R, 96, 64);
    if (o.shape === "silindir") return new CylinderGeometry(o.size / 2, o.size / 2, o.size, 72, 1);
    return new BoxGeometry(o.size, o.size, o.size, 2, 2, 2);
  }, [o]);
  const mat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: new Color("#2a2420"),
        roughness: 0.62,
        metalness: 0.55,
        roughnessMap: shared.rough,
        emissive: new Color("#ff5a00"),
        emissiveMap: shared.oxide,
        envMapIntensity: 0.6,
      }),
    [shared],
  );
  const glowMat = useMemo(() => new SpriteMaterial({ map: shared.glow, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), [shared]);
  const light = useRef<PointLight>(null);
  const lvl = glowLevel(Tb);
  const col = blackbody(Tb);
  const yc = yS - s[S.y] + o.height / 2;
  useLayoutEffect(() => {
    mat.emissive.copy(col);
    mat.emissiveIntensity = 0.04 + 2.6 * lvl;
    glowMat.color.copy(col);
    glowMat.opacity = clamp(0.55 * lvl, 0, 0.8);
    if (light.current) {
      light.current.color.copy(col);
      light.current.intensity = (vis.active ? 0.5 : 0.06) * lvl;
      light.current.castShadow = vis.active;
    }
  });
  const gs = o.halfWidth * 4.2;
  return (
    <group position={[0, yc, 0]}>
      <mesh geometry={geo} material={mat} />
      <sprite material={glowMat} scale={[gs, gs, 1]} renderOrder={5} />
      <pointLight ref={light} distance={1.2} decay={2} position={[0, o.height * 0.05, 0]} shadow-mapSize={[512, 512]} shadow-bias={-0.002} shadow-camera-near={o.halfWidth * 1.02} shadow-camera-far={1.2} />
    </group>
  );
};

// ------------------------------------------------------------------ bardak
const cupProfile = (ri: number, w: number, H: number, b: number) => {
  const pts: Vector2[] = [];
  pts.push(new Vector2(0.0001, b));
  pts.push(new Vector2(ri - 0.004, b));
  pts.push(new Vector2(ri, b + 0.004));
  pts.push(new Vector2(ri, H - 0.0012));
  for (let k = 0; k <= 6; k++) {
    const a = Math.PI - (k / 6) * Math.PI;
    pts.push(new Vector2(ri + w / 2 + Math.cos(a) * (w / 2), H - 0.0012 + Math.sin(a) * 0.0012));
  }
  pts.push(new Vector2(ri + w, H - 0.0012));
  pts.push(new Vector2(ri + w, 0.005));
  pts.push(new Vector2(ri + w - 0.005, 0));
  pts.push(new Vector2(0.0001, 0));
  return pts;
};

const Cup: React.FC<{ run: DlRun; vis: StationVis; shared: Shared }> = ({ run, vis, shared }) => {
  const sp = run.support;
  const { st, s, t } = vis;
  const glass = sp.glass;
  const ring = !glass;
  const H = sp.height;
  const SH = 9;
  const profile = useMemo(() => (ring ? null : cupProfile(sp.innerR, sp.wall, H, sp.bottom)), [sp, H, ring]);
  const whole = useMemo(() => (profile ? new LatheGeometry(profile, 96) : new CylinderGeometry(sp.innerR + sp.wall, sp.innerR + sp.wall, H, 64, 1, true)), [profile, sp, H]);
  const shards = useMemo(() => {
    if (!profile) return [];
    const rng = new Rng(`${run.seed}|shards|${st.index}`);
    const cuts: number[] = [0];
    for (let k = 1; k < SH; k++) cuts.push((k / SH) * Math.PI * 2 + rng.range(-0.15, 0.15));
    cuts.push(Math.PI * 2);
    const wall = profile.filter((p) => p.y > sp.bottom + 0.002 || p.x > sp.innerR);
    return cuts.slice(0, -1).map((a0, k) => {
      const a1 = cuts[k + 1];
      const g = new LatheGeometry(wall, 12, a0, a1 - a0);
      const mid = (a0 + a1) / 2;
      return { g, mid, th0: rng.range(0.015, 0.07), stay: rng.chance(0.18), max: rng.range(1.25, 1.5) };
    });
  }, [profile, run, st, sp]);
  const bottomGeo = useMemo(() => (profile ? new CylinderGeometry(sp.innerR + sp.wall - 0.003, sp.innerR + sp.wall - 0.004, sp.bottom, 64) : null), [profile, sp]);
  const mat = useMemo(() => {
    if (ring) return new MeshStandardMaterial({ color: sp.tint, metalness: 0.92, roughness: 0.25, side: DoubleSide });
    return new MeshPhysicalMaterial({
      color: new Color(sp.tint),
      transmission: 1,
      thickness: 0.003,
      roughness: 0.02,
      ior: 1.52,
      metalness: 0,
      specularIntensity: 1,
      envMapIntensity: 2.2,
      attenuationColor: new Color(sp.tint),
      attenuationDistance: 0.6,
      side: DoubleSide,
      transparent: false,
    });
  }, [ring, sp]);
  const crackMat = useMemo(() => new MeshBasicMaterial({ map: shared.glassCrack, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, toneMapped: false }), [shared]);
  const crackGeo = useMemo(() => new CylinderGeometry(sp.innerR + sp.wall + 0.0004, sp.innerR + sp.wall + 0.0004, H * 0.95, 64, 1, true), [sp, H]);
  const cupState = s[S.cupState];
  const tc = st.cupTime ?? Infinity;
  const broken = cupState >= 2 && glass;
  const tau = Math.max(0, t - tc);
  // kucuk kiriklar
  const frag = useMemo(() => {
    if (!glass) return null;
    const N = 46;
    const m = new InstancedMesh(new TetrahedronGeometry(1, 0), mat, N);
    m.castShadow = true;
    const rng = new Rng(`${run.seed}|frag|${st.index}`);
    const parts = Array.from({ length: N }, () => {
      const a = rng.range(0, Math.PI * 2);
      const atBottom = rng.chance(0.55);
      const r0 = atBottom ? rng.range(0.2, 1) * sp.innerR : sp.innerR + sp.wall / 2;
      return {
        p0: new Vector3(Math.sin(a) * r0, atBottom ? sp.bottom * 0.6 : rng.range(0.1, 0.9) * H, Math.cos(a) * r0),
        v: new Vector3(Math.sin(a) * rng.range(0.15, 0.6), rng.range(0.1, 0.8), Math.cos(a) * rng.range(0.15, 0.6)),
        size: rng.range(0.002, 0.007),
        spin: new Vector3(rng.range(-20, 20), rng.range(-20, 20), rng.range(-20, 20)),
      };
    });
    return { m, parts };
  }, [glass, mat, run, st, sp, H]);
  const dummy = useMemo(() => new Object3D(), []);
  useLayoutEffect(() => {
    crackMat.opacity = cupState >= 1 && !broken ? 0.55 * smooth(tau / 0.08) : 0;
    if (frag) {
      frag.m.visible = broken;
      if (broken) {
        frag.parts.forEach((p, k) => {
          const T = Math.min(tau, 2.5);
          let y = p.p0.y + p.v.y * T - 4.9 * T * T;
          let tt = T;
          if (y < p.size) {
            // tezgaha dusme ani
            const disc = p.v.y * p.v.y + 4 * 4.9 * (p.p0.y - p.size);
            tt = (p.v.y + Math.sqrt(Math.max(0, disc))) / (2 * 4.9);
            y = p.size;
          }
          dummy.position.set(p.p0.x + p.v.x * tt, y, p.p0.z + p.v.z * tt);
          dummy.rotation.set(p.spin.x * tt, p.spin.y * tt, p.spin.z * tt);
          dummy.scale.setScalar(p.size);
          dummy.updateMatrix();
          frag.m.setMatrixAt(k, dummy.matrix);
        });
        frag.m.instanceMatrix.needsUpdate = true;
      }
    }
  });
  if (ring) return <mesh geometry={whole} material={mat} position={[0, H / 2, 0]} castShadow receiveShadow />;
  return (
    <group>
      {!broken ? (
        <>
          <mesh geometry={whole} material={mat} castShadow receiveShadow />
          <mesh geometry={crackGeo} material={crackMat} position={[0, H * 0.5, 0]} />
        </>
      ) : (
        <>
          {bottomGeo ? <mesh geometry={bottomGeo} material={mat} position={[0, sp.bottom / 2, 0]} /> : null}
          {shards.map((sh, k) => (
            <ShardMesh key={k} sh={sh} mat={mat} tau={tau} rOut={sp.innerR + sp.wall} H={H} />
          ))}
          {frag ? <primitive object={frag.m} /> : null}
        </>
      )}
    </group>
  );
};

const ShardMesh: React.FC<{ sh: { g: LatheGeometry; mid: number; th0: number; stay: boolean; max: number }; mat: Material; tau: number; rOut: number; H: number }> = ({ sh, mat, tau, rOut, H }) => {
  const grp = useRef<Group>(null);
  const k = Math.sqrt((3 * 9.81) / (2 * H));
  const th = sh.stay ? Math.min(0.12, sh.th0 * 2 * smooth(tau / 0.3)) : Math.min(sh.max, sh.th0 * (Math.cosh(k * tau) - 1) + sh.th0 * smooth(tau / 0.05));
  const px = Math.sin(sh.mid) * rOut;
  const pz = Math.cos(sh.mid) * rOut;
  useLayoutEffect(() => {
    const g = grp.current!;
    g.position.set(px, 0, pz);
    g.quaternion.setFromAxisAngle(new Vector3(Math.cos(sh.mid), 0, -Math.sin(sh.mid)), th);
  });
  return (
    <group ref={grp}>
      <mesh geometry={sh.g} material={mat} position={[-px, 0, -pz]} castShadow />
    </group>
  );
};

// ------------------------------------------------------------------ levha
const SEG = 96;

const sheetShape = (r: number, a: number) => {
  if (r >= a) return 0;
  const q = r / a;
  return (1 - q * q) * (1 - q * q);
};

const Sheet: React.FC<{ run: DlRun; vis: StationVis }> = ({ run, vis }) => {
  const { st, s, t } = vis;
  const sp = run.support;
  const a = sp.innerR + sp.wall / 2;
  const H = sp.height;
  const half = st.half;
  const thick = st.t >= 0.0008;
  const o = run.object;
  const tex = useMemo(() => {
    const base = materialBase(st.visual.kind, st.visual.base, `${run.seed}|${st.index}`);
    const mk = (w: number, srgb: boolean) => {
      const c = document.createElement("canvas");
      c.width = c.height = w;
      const tx = new CanvasTexture(c);
      if (srgb) tx.colorSpace = SRGBColorSpace;
      tx.anisotropy = 8;
      return { c, g: c.getContext("2d")!, tx };
    };
    return { base, color: mk(512, true), alpha: mk(256, false), emis: mk(256, true), rng: new Rng(`${run.seed}|edge|${st.index}`) };
  }, [st, run]);
  const edgeNoise = useMemo(() => {
    const rng = new Rng(`${run.seed}|jag|${st.index}`);
    return Array.from({ length: 64 }, () => rng.range(-1, 1));
  }, [run, st]);
  const material = useMemo(() => {
    const v = st.visual;
    const common = { map: tex.color.tx, alphaMap: tex.alpha.tx, alphaTest: 0.5, emissiveMap: tex.emis.tx, emissive: new Color("#ffffff"), side: DoubleSide };
    if (v.kind === "polikarbonat")
      return new MeshPhysicalMaterial({ ...common, color: new Color("#ffffff"), transmission: v.transmission ?? 0.92, thickness: st.t, roughness: 0.04, ior: 1.58, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4, attenuationColor: new Color("#d9ecf5"), attenuationDistance: 0.05 });
    if (v.kind === "seramik") return new MeshPhysicalMaterial({ ...common, roughness: v.rough, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 0.8 });
    return new MeshStandardMaterial({ ...common, roughness: v.rough, metalness: v.metal, envMapIntensity: v.metal > 0.5 ? 1.2 : 0.7 });
  }, [st, tex]);
  const sideMat = useMemo(() => {
    const v = st.visual;
    return new MeshStandardMaterial({ color: v.kind === "kontrplak" ? "#b58a5a" : v.base, roughness: 0.7, metalness: v.metal * 0.8 });
  }, [st]);
  const geo = useMemo(() => {
    const g = new PlaneGeometry(half * 2, half * 2, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [half]);
  const base0 = useMemo(() => Float32Array.from(geo.attributes.position.array as Float32Array), [geo]);

  const tear = s[S.tear];
  const cracked = s[S.crack] > 0.5;
  const hole = s[S.hole];
  const w = s[S.w];
  const y = s[S.y];
  const fallen = st.fallStart != null && t >= st.fallStart;
  const sphere = o.shape === "kure";

  // ---- doku cizimi
  useLayoutEffect(() => {
    // renk: taban + kömür / bozunma halkalari
    const C = tex.color;
    const W = 512;
    C.g.drawImage(tex.base, 0, 0, W, W);
    const organic = st.category === "kagit" || st.category === "ahsap" || st.category === "polimer";
    const pxPerM = W / 2 / half;
    if (organic) {
      const grd = C.g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
      for (let q = 0; q < NR_OUT; q++) {
        const dmg = s[NS + NR_OUT + q];
        const T = s[NS + q];
        const cf = clamp(dmg, 0, 1);
        const scorch = st.charC ? clamp((T - (st.charC - 140)) / 140, 0, 1) : 0;
        const a = Math.max(cf * 0.96, scorch * 0.55);
        const col = st.category === "polimer" ? `rgba(92,52,20,${a})` : st.category === "ahsap" ? `rgba(22,16,12,${a})` : `rgba(38,26,18,${a})`;
        grd.addColorStop(clamp((q + 0.5) / NR_OUT / Math.SQRT2, 0, 1), col);
      }
      grd.addColorStop(1, "rgba(0,0,0,0)");
      C.g.fillStyle = grd;
      C.g.fillRect(0, 0, W, W);
      // kömür catlak dokusu (ahsap)
      if (st.category === "ahsap") {
        const charR = (() => {
          let r = 0;
          for (let q = 0; q < NR_OUT; q++) if (s[NS + NR_OUT + q] > 0.05) r = ((q + 1) / NR_OUT) * half;
          return r;
        })();
        if (charR > 0) {
          const rr = new Rng(`${run.seed}|alligator|${st.index}`);
          C.g.strokeStyle = "rgba(255,120,40,0.18)";
          C.g.lineWidth = 1.2;
          for (let k = 0; k < 70; k++) {
            const ang = rr.range(0, Math.PI * 2);
            const r0 = rr.range(0, charR) * pxPerM;
            C.g.beginPath();
            C.g.moveTo(W / 2 + Math.cos(ang) * r0, W / 2 + Math.sin(ang) * r0);
            C.g.lineTo(W / 2 + Math.cos(ang + rr.range(-0.4, 0.4)) * (r0 + rr.range(4, 14)), W / 2 + Math.sin(ang + rr.range(-0.4, 0.4)) * (r0 + rr.range(4, 14)));
            C.g.stroke();
          }
        }
      }
    }
    C.tx.needsUpdate = true;

    // alfa: delik / yirtik
    const A = tex.alpha;
    const AW = 256;
    const apx = AW / 2 / half;
    A.g.fillStyle = "#fff";
    A.g.fillRect(0, 0, AW, AW);
    const cut = Math.max(hole, tear > 0 && !cracked ? tear : 0);
    if (cut > 0) {
      A.g.fillStyle = "#000";
      A.g.beginPath();
      for (let k = 0; k <= 64; k++) {
        const ang = (k / 64) * Math.PI * 2;
        const jag = tear > 0 ? 0.12 : 0.07;
        const r = cut * (1 + jag * edgeNoise[k % 64]) * apx;
        const px = AW / 2 + Math.cos(ang) * r;
        const py = AW / 2 + Math.sin(ang) * r;
        if (k === 0) A.g.moveTo(px, py);
        else A.g.lineTo(px, py);
      }
      A.g.fill();
    }
    A.tx.needsUpdate = true;

    // isima: sicak bolgeler
    const E = tex.emis;
    E.g.fillStyle = "#000";
    E.g.fillRect(0, 0, AW, AW);
    let any = false;
    const grd2 = E.g.createRadialGradient(AW / 2, AW / 2, 0, AW / 2, AW / 2, AW / 2);
    for (let q = 0; q < NR_OUT; q++) {
      const T = s[NS + q];
      const l = clamp(glowLevel(T) * 1.6, 0, 1);
      if (l > 0.002) any = true;
      const c = blackbody(T).convertLinearToSRGB();
      grd2.addColorStop(clamp((q + 0.5) / NR_OUT / Math.SQRT2, 0, 1), `rgba(${Math.round(c.r * 255 * l)},${Math.round(c.g * 255 * l)},${Math.round(c.b * 255 * l)},1)`);
    }
    grd2.addColorStop(1, "rgba(0,0,0,1)");
    if (any) {
      E.g.fillStyle = grd2;
      E.g.fillRect(0, 0, AW, AW);
    }
    E.tx.needsUpdate = true;
    (material as MeshStandardMaterial).emissiveIntensity = any ? 2.2 : 0;
  });

  // ---- sehim
  useLayoutEffect(() => {
    const pos = geo.attributes.position as BufferAttribute;
    const arr = pos.array as Float32Array;
    const wv = fallen ? s[S.wp] : Math.max(w, 0);
    for (let k = 0; k < arr.length; k += 3) {
      const x = base0[k];
      const z = base0[k + 2];
      const r = Math.hypot(x, z);
      let dy = -wv * sheetShape(r, a);
      if (!fallen && y > -0.001 && sphere) {
        // kurenin altina uyum (levha cismin icine girmez)
        const surf = r < o.R ? -y + (o.R - Math.sqrt(o.R * o.R - r * r)) : 1;
        dy = Math.min(dy, surf - 0.0003);
      }
      arr[k + 1] = dy;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  });

  // ---- yirtik yapraklar (membran / sunek)
  const petals = useMemo(() => {
    const n = st.category === "folyo" ? 6 : st.category === "polimer" ? 4 : 5;
    const rng = new Rng(`${run.seed}|petal|${st.index}`);
    const cuts: number[] = [];
    for (let k = 0; k < n; k++) cuts.push(((k + rng.range(-0.25, 0.25)) / n) * Math.PI * 2);
    cuts.push(cuts[0] + Math.PI * 2);
    return cuts.slice(0, -1).map((a0, k) => {
      const a1 = cuts[k + 1];
      const NA = 6;
      const NRr = 8;
      const verts: number[] = [];
      const uvs: number[] = [];
      const idx: number[] = [];
      const flat: [number, number][] = [];
      for (let i = 0; i <= NRr; i++)
        for (let j = 0; j <= NA; j++) {
          const rr = i / NRr; // 0 = merkez, 1 = mafsal
          const ang = a0 + ((a1 - a0) * j) / NA;
          flat.push([rr, ang]);
          verts.push(0, 0, 0);
          uvs.push(0, 0);
        }
      for (let i = 0; i < NRr; i++)
        for (let j = 0; j < NA; j++) {
          const p = i * (NA + 1) + j;
          idx.push(p, p + 1, p + NA + 1, p + 1, p + NA + 2, p + NA + 1);
        }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(verts), 3));
      g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
      g.setIndex(idx);
      return { g, flat, max: rng.range(1.15, 1.45), curl: rng.range(0.2, 0.6) };
    });
  }, [st, run]);
  const torn = tear > 0 && !cracked;
  const tf = st.failTime ?? 0;
  useLayoutEffect(() => {
    if (!torn) return;
    const tau = Math.max(0, t - tf);
    for (const p of petals) {
      const phi = p.max * (1 - Math.exp(-tau / 0.05));
      const pos = p.g.attributes.position as BufferAttribute;
      const uv = p.g.attributes.uv as BufferAttribute;
      const arr = pos.array as Float32Array;
      const ua = uv.array as Float32Array;
      p.flat.forEach(([rr, ang], k) => {
        const rFlat = rr * tear;
        const d = tear - rFlat; // mafsala uzaklik
        const ph = phi * (1 + p.curl * (d / tear));
        const hy = -(s[S.wp] * sheetShape(tear, a));
        const rIn = tear - d * Math.cos(ph);
        arr[k * 3] = Math.cos(ang) * rIn;
        arr[k * 3 + 1] = hy - d * Math.sin(ph);
        arr[k * 3 + 2] = Math.sin(ang) * rIn;
        ua[k * 2] = 0.5 + (Math.cos(ang) * rFlat) / (2 * half);
        ua[k * 2 + 1] = 0.5 - (Math.sin(ang) * rFlat) / (2 * half);
      });
      pos.needsUpdate = true;
      uv.needsUpdate = true;
      p.g.computeVertexNormals();
    }
  });

  // ---- kirik parcalar (gevrek / kömürlesip cöken)
  const pieces = useMemo(() => {
    const rng = new Rng(`${run.seed}|piece|${st.index}`);
    const n = st.category === "seramik" ? 6 : 5;
    const cuts: number[] = [];
    const off = rng.range(0, Math.PI * 2);
    for (let k = 0; k < n; k++) cuts.push(off + ((k + rng.range(-0.28, 0.28)) / n) * Math.PI * 2);
    cuts.push(cuts[0] + Math.PI * 2);
    const cx = rng.range(-0.006, 0.006);
    const cz = rng.range(-0.006, 0.006);
    return cuts.slice(0, -1).map((a0, k) => {
      const a1 = cuts[k + 1];
      const shape = new Shape();
      shape.moveTo(cx, cz);
      // kare sinira kadar isinlar; kenar boyunca kose noktalari
      const pts: [number, number][] = [];
      const steps = 16;
      for (let j = 0; j <= steps; j++) {
        const ang = a0 + ((a1 - a0) * j) / steps;
        const dx = Math.cos(ang);
        const dz = Math.sin(ang);
        const tt = half / Math.max(Math.abs(dx), Math.abs(dz));
        const jag = j === 0 || j === steps ? 1 : 1;
        pts.push([dx * tt * jag, dz * tt * jag]);
      }
      // radyal kenarlar biraz kirik (zikzak)
      const zig = (x0: number, z0: number, x1: number, z1: number) => {
        const out: [number, number][] = [];
        for (let q = 1; q < 6; q++) {
          const f = q / 6;
          out.push([x0 + (x1 - x0) * f + rng.range(-0.003, 0.003), z0 + (z1 - z0) * f + rng.range(-0.003, 0.003)]);
        }
        return out;
      };
      for (const [px, pz] of zig(cx, cz, pts[0][0], pts[0][1])) shape.lineTo(px, pz);
      for (const [px, pz] of pts) shape.lineTo(px, pz);
      const back = zig(pts[pts.length - 1][0], pts[pts.length - 1][1], cx, cz);
      for (const [px, pz] of back) shape.lineTo(px, pz);
      shape.lineTo(cx, cz);
      const g = new ExtrudeGeometry(shape, { depth: Math.max(0.0008, st.t), bevelEnabled: false, curveSegments: 1 });
      // xz duzlemine yatir (y yukari), ust yuzey y=0
      g.rotateX(Math.PI / 2);
      g.translate(0, 0, 0);
      // uv: duz konumdan
      const pos = g.attributes.position as BufferAttribute;
      const uv = new Float32Array(pos.count * 2);
      for (let q = 0; q < pos.count; q++) {
        uv[q * 2] = 0.5 + pos.getX(q) / (2 * half);
        uv[q * 2 + 1] = 0.5 - pos.getZ(q) / (2 * half);
      }
      g.setAttribute("uv", new BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const mid = (a0 + a1) / 2;
      return { g, mid, max: rng.range(0.9, 1.35), delay: rng.range(0, 0.04), slide: rng.range(0.6, 1.0) };
    });
  }, [st, run, half]);
  const pieceMat = useMemo(() => {
    const m = (material as MeshStandardMaterial).clone();
    m.alphaMap = null;
    m.alphaTest = 0;
    m.side = DoubleSide;
    return m;
  }, [material]);

  const top = H + st.t;
  return (
    <group>
      {!cracked ? (
        <group position={[0, top, 0]}>
          <mesh geometry={geo} material={material} castShadow receiveShadow />
          {thick ? (
            <>
              <mesh geometry={geo} material={material} position={[0, -st.t, 0]} receiveShadow />
              <SheetEdges half={half} t={st.t} mat={sideMat} />
            </>
          ) : null}
          {torn ? petals.map((p, k) => <mesh key={k} geometry={p.g} material={material} castShadow />) : null}
        </group>
      ) : (
        <group position={[0, top, 0]}>
          {pieces.map((p, k) => (
            <PieceMesh key={k} p={p} mat={pieceMat} tau={Math.max(0, t - tf - p.delay)} a={a} H={H} />
          ))}
        </group>
      )}
    </group>
  );
};

const SheetEdges: React.FC<{ half: number; t: number; mat: Material }> = ({ half, t, mat }) => (
  <group position={[0, -t / 2, 0]}>
    {[0, 1, 2, 3].map((k) => (
      <mesh key={k} rotation={[0, (k * Math.PI) / 2, 0]} position={[Math.sin((k * Math.PI) / 2) * half, 0, Math.cos((k * Math.PI) / 2) * half]} material={mat} castShadow>
        <planeGeometry args={[half * 2, t]} />
      </mesh>
    ))}
  </group>
);

/** kirik parca: mesnet cemberindeki mafsal etrafinda iceri devrilir, sonra bardaga duser */
const PieceMesh: React.FC<{ p: { g: ExtrudeGeometry; mid: number; max: number; slide: number }; mat: Material; tau: number; a: number; H: number }> = ({ p, mat, tau, a, H }) => {
  const grp = useRef<Group>(null);
  const hx = Math.cos(p.mid) * a;
  const hz = Math.sin(p.mid) * a;
  // 1) mesnet cemberi uzerinde iceri devrilme (ic kisim asagi)
  const th1 = 0.75 * (1 - Math.exp(-Math.pow(tau / 0.07, 1.5)));
  // 2) parca agizdan kayip bardak icine duser, donmeye devam eder
  const tFall = Math.max(0, tau - 0.07);
  const drop = Math.min(H * 0.8, 4.9 * tFall * tFall * p.slide);
  const fall = drop / (H * 0.8);
  const th = th1 + (p.max - 0.75) * smooth(fall) + 0.35 * fall;
  const inward = 0.045 * smooth(tFall / 0.12);
  useLayoutEffect(() => {
    const g = grp.current!;
    const k = 1 - inward / a;
    g.position.set(hx * k, -drop, hz * k);
    const axis = new Vector3(-Math.sin(p.mid), 0, Math.cos(p.mid));
    g.quaternion.copy(new Quaternion().setFromAxisAngle(axis, th));
  });
  return (
    <group ref={grp}>
      <mesh geometry={p.g} material={mat} position={[-hx, 0, -hz]} castShadow receiveShadow />
    </group>
  );
};

// ------------------------------------------------------------------ duman / alev / kivilcim
const smokeBirths = (samples: (t: number) => number, simEnd: number, step: number) => {
  // cumSmoke(t) monoton artan; her 'step' artista bir parcacik
  const out: number[] = [];
  const total = samples(simEnd);
  const n = Math.min(160, Math.floor(total / step));
  let lo = 0;
  for (let j = 1; j <= n; j++) {
    const target = j * step;
    let a = lo;
    let b = simEnd;
    for (let it = 0; it < 40; it++) {
      const m = 0.5 * (a + b);
      if (samples(m) < target) a = m;
      else b = m;
    }
    out.push(b);
    lo = b;
  }
  return out;
};

export type SampleFn = (field: number, t: number) => number;

const Effects: React.FC<{ run: DlRun; vis: StationVis; shared: Shared; yS: number }> = ({ run, vis, shared, yS }) => {
  const { st, t, vt, s } = vis;
  const fieldAt = vis.fieldAt;
  const o = run.object;
  const births = useMemo(() => {
    if (!fieldAt) return { smoke: [], flame: [] };
    const smoke = smokeBirths((tt) => fieldAt(S.cumSmoke, tt), st.simEnd, 0.03);
    const flame = smokeBirths((tt) => fieldAt(S.cumFlame, tt), st.simEnd, 0.02);
    return { smoke, flame };
  }, [st, fieldAt]);
  const rngSeed = useMemo(() => new Rng(`${run.seed}|fx|${st.index}`), [run, st]);
  const smokeP = useMemo(
    () =>
      births.smoke.map(() => ({
        ang: rngSeed.range(0, Math.PI * 2),
        rr: rngSeed.next(),
        sway: rngSeed.range(0.5, 1.5),
        ph: rngSeed.range(0, 6.28),
        life: rngSeed.range(2.2, 3.4),
        size: rngSeed.range(0.8, 1.3),
        rot: rngSeed.range(-1, 1),
      })),
    [births, rngSeed],
  );
  const flameP = useMemo(() => births.flame.map(() => ({ ang: rngSeed.range(0, Math.PI * 2), rr: rngSeed.next(), life: rngSeed.range(0.25, 0.45), size: rngSeed.range(0.7, 1.3), ph: rngSeed.range(0, 6) })), [births, rngSeed]);
  const sparkP = useMemo(() => {
    const big = (st.stats.peakForce ?? 0) > 1500 && run.object.T0 > 700;
    if (!big) return [];
    const r = new Rng(`${run.seed}|spark|${st.index}`);
    return Array.from({ length: 28 }, () => ({ a: r.range(0, 6.28), v: r.range(0.4, 1.4), up: r.range(0.3, 1.2), life: r.range(0.25, 0.6) }));
  }, [st, run]);

  const smokeSprites = useMemo(
    () =>
      smokeP.map(() => {
        const m = new SpriteMaterial({ map: shared.smoke, transparent: true, depthWrite: false, blending: NormalBlending, opacity: 0 });
        const sp = new Sprite(m);
        sp.renderOrder = 10;
        return sp;
      }),
    [smokeP, shared],
  );
  const flameSprites = useMemo(
    () =>
      flameP.map(() => {
        const m = new SpriteMaterial({ map: shared.flame, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0, toneMapped: false });
        const sp = new Sprite(m);
        sp.renderOrder = 11;
        return sp;
      }),
    [flameP, shared],
  );
  const sparkSprites = useMemo(
    () =>
      sparkP.map(() => {
        const m = new SpriteMaterial({ map: shared.spark, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0, toneMapped: false });
        return new Sprite(m);
      }),
    [sparkP, shared],
  );
  const group = useMemo(() => {
    const g = new Group();
    for (const sp of [...smokeSprites, ...flameSprites, ...sparkSprites]) g.add(sp);
    return g;
  }, [smokeSprites, flameSprites, sparkSprites]);

  const fallen = st.fallStart != null && t >= st.fallStart;
  const yc = yS - s[S.y] + o.height / 2;
  const ballR = o.halfWidth;
  const tear = s[S.tear];
  const rc = s[S.rc];
  const organicSmoke = st.category === "polimer" ? new Color("#8d8780") : new Color("#d6d0c8");
  const Tb = s[S.Tb];
  const warm = blackbody(Tb).convertLinearToSRGB();
  const lvl = glowLevel(Tb);

  useLayoutEffect(() => {
    // duman
    births.smoke.forEach((bt, j) => {
      const sp = smokeSprites[j];
      const m = sp.material as SpriteMaterial;
      const bv = videoTimeOf(run, st.index, bt);
      if (bv == null || bv > vt || !vis.active) {
        m.opacity = 0;
        sp.visible = false;
        return;
      }
      const p = smokeP[j];
      const age = vt - bv;
      if (age > p.life) {
        sp.visible = false;
        return;
      }
      sp.visible = true;
      const k = age / p.life;
      // dogus: temas cevresi (ya da yirtik/delik kenari)
      const r0 = fallen ? Math.max(0.01, tear * (0.6 + 0.5 * p.rr)) : Math.max(rc + 0.004, 0.008) + p.rr * 0.02;
      const rise = 0.035 * age + 0.03 * age * age;
      let r = r0 + 0.012 * age * p.sway;
      if (!fallen && run.object.shape === "kure") {
        const hy = rise - (yc - ballR - yS); // kure tabanina gore yukseklik
        if (hy > 0 && hy < 2 * ballR) r = Math.max(r, Math.sqrt(Math.max(0, ballR * ballR - (hy - ballR) * (hy - ballR))) + 0.006);
      }
      const sway = Math.sin(age * 2.2 + p.ph) * 0.01 * age;
      sp.position.set(Math.cos(p.ang) * r + sway, yS + 0.002 + rise, Math.sin(p.ang) * r);
      const sc = (0.016 + 0.05 * age) * p.size;
      sp.scale.set(sc, sc, 1);
      m.rotation = p.rot * age;
      const fade = Math.min(1, age / 0.2) * Math.pow(1 - k, 1.4);
      m.opacity = 0.42 * fade;
      const heat = clamp(lvl * Math.exp(-rise / 0.05) * 0.6, 0, 0.6);
      m.color.setRGB(
        organicSmoke.r * (1 - heat) + warm.r * heat,
        organicSmoke.g * (1 - heat) + warm.g * heat,
        organicSmoke.b * (1 - heat) + warm.b * heat,
      );
    });
    // alev
    births.flame.forEach((bt, j) => {
      const sp = flameSprites[j];
      const m = sp.material as SpriteMaterial;
      const bv = videoTimeOf(run, st.index, bt);
      const p = flameP[j];
      if (bv == null || bv > vt || !vis.active || vt - bv > p.life) {
        sp.visible = false;
        return;
      }
      sp.visible = true;
      const age = vt - bv;
      const k = age / p.life;
      let r: number;
      let y0 = yS + 0.003;
      if (st.category === "kagit" && tear > 0) {
        r = tear * (0.55 + 0.5 * p.rr);
        y0 = yS - tear * 0.45 * (1 - p.rr);
      } else {
        r = Math.max(rc + 0.012, 0.015) + p.rr * 0.025;
      }
      sp.position.set(Math.cos(p.ang) * r, y0 + 0.012 + 0.16 * age, Math.sin(p.ang) * r);
      const h = 0.028 * p.size * (1 - k * 0.5) * (0.8 + 0.4 * Math.sin(age * 40 + p.ph));
      sp.scale.set(h * 0.55, h, 1);
      m.opacity = Math.min(1, age / 0.05) * (1 - k) * 0.9;
    });
    // kivilcim (darbe aninda oksit tabakasi pullanmasi)
    sparkP.forEach((p, j) => {
      const sp = sparkSprites[j];
      const m = sp.material as SpriteMaterial;
      const tau = t - st.contactTime;
      if (tau < 0 || tau > p.life || !vis.active) {
        sp.visible = false;
        return;
      }
      sp.visible = true;
      const r = ballR * 0.35 + p.v * tau;
      sp.position.set(Math.cos(p.a) * r, yS + 0.003 + p.up * tau - 4.9 * tau * tau, Math.sin(p.a) * r);
      const sc = 0.004 * (1 - tau / p.life) + 0.0015;
      sp.scale.set(sc, sc, 1);
      const c = blackbody(Tb - 300 * (tau / p.life));
      m.color.copy(c).multiplyScalar(3);
      m.opacity = 1 - tau / p.life;
    });
  });
  return <primitive object={group} />;
};

