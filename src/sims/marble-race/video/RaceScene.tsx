/**
 * Yaris 3D sahnesi. Her sey useCurrentFrame()'den turetilir; useFrame
 * kullanilmaz (Remotion deterministik render kurali).
 */
import { useThree } from "@react-three/fiber";
import React, { useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Scene,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
  Color,
  type DirectionalLight,
  Fog,
  type InstancedMesh,
  type MeshPhysicalMaterial,
  Object3D,
  type PerspectiveCamera,
  PMREMGenerator,
  ShaderMaterial,
  Vector3,
} from "three";
import { Rng } from "../../../core/rng";
import type { Palette } from "../config";
import { CAM_STRIDE, type MarbleSample, type RunData } from "../run";
import { poseAt } from "../track/motion";
import type { BodySpec } from "../track/types";
import { mergeVisuals } from "./geometry";
import { MaterialLibrary } from "./materials";

// ------------------------------------------------------------------ ortam
/**
 * Yansimalar icin prosedurel "studyo" ortam haritasi: yumusak gradyan +
 * yuvarlak softbox'lar. Kure yuzeylerinde premium, yuvarlak parlamalar verir.
 */
export const buildEnvironment = (gl: WebGLRenderer, palette: Palette): Texture => {
  const scene = new Scene();
  const sky = new Mesh(
    new SphereGeometry(50, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      uniforms: { top: { value: new Color(palette.skyTop).lerp(new Color("#ffffff"), 0.35) }, bottom: { value: new Color(palette.ground) } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vDir; void main(){ float h = vDir.y*0.5+0.5; gl_FragColor = vec4(mix(bottom, top, smoothstep(0.2,1.0,h)), 1.0); }`,
    }),
  );
  scene.add(sky);
  const box = (pos: [number, number, number], r: number, color: string, k: number) => {
    const m = new Mesh(new CircleGeometry(r, 48), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k), side: DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  box([0, 30, 8], 12, "#ffffff", 3.2); // ana tepe softbox
  box([-30, 12, 10], 6, palette.keyLight, 2.2);
  box([28, 8, -14], 7, palette.rimLight, 2.0);
  box([10, 4, 32], 4, palette.neon, 1.6);
  const pm = new PMREMGenerator(gl);
  const tex = pm.fromScene(scene, 0.02).texture;
  pm.dispose();
  return tex;
};

export const Atmosphere: React.FC<{ palette: Palette; fogNear?: number; fogFar?: number; envIntensity?: number }> = ({ palette, fogNear = 22, fogFar = 85, envIntensity = 1 }) => {
  const { gl, scene } = useThree();
  useMemo(() => {
    scene.environment = buildEnvironment(gl, palette);
    scene.environmentIntensity = envIntensity;
    scene.background = new Color(palette.skyBottom);
    scene.fog = new Fog(palette.fog, fogNear, fogFar);
  }, [gl, scene, palette, fogNear, fogFar, envIntensity]);

  const skyMat = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new Color(palette.skyTop) }, bottom: { value: new Color(palette.skyBottom) }, glow: { value: new Color(palette.neon) } },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 glow; varying vec3 vDir;
          void main(){ float h = clamp(vDir.y*0.5+0.5,0.0,1.0); vec3 c = mix(bottom, top, smoothstep(0.25,0.9,h));
          c += glow * 0.08 * exp(-pow((h-0.42)*7.0,2.0)); gl_FragColor = vec4(c,1.0); }`,
      }),
    [palette],
  );
  return (
    <mesh material={skyMat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[480, 32, 16]} />
    </mesh>
  );
};

/** Isik duzeni: anahtar isik golgeleri kamerayi takip eder. */
export const Lights: React.FC<{ palette: Palette; focus: Vector3 }> = ({ palette, focus }) => {
  const key = useRef<DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = key.current!;
    l.position.set(focus.x + 7, focus.y + 14, focus.z + 5);
    l.target.position.copy(focus);
    l.target.updateMatrixWorld();
    l.shadow.camera.updateProjectionMatrix();
  });
  return (
    <>
      <hemisphereLight args={[palette.keyLight, palette.ground, 0.65]} />
      <directionalLight
        ref={key}
        color={palette.keyLight}
        intensity={2.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
        shadow-camera-near={1}
        shadow-camera-far={45}
      />
      <directionalLight color={palette.rimLight} intensity={1.3} position={[focus.x - 10, focus.y + 4, focus.z - 12]} />
      <pointLight color={palette.neon} intensity={18} distance={14} decay={2} position={[focus.x, focus.y + 3.5, focus.z]} />
    </>
  );
};

// ------------------------------------------------------------------ parkur
export const Track: React.FC<{ run: RunData; t: number; lib: MaterialLibrary }> = ({ run, t, lib }) => {
  const statics = useMemo(() => {
    const vis = run.track.bodies.filter((b) => !b.motion).flatMap((b) => b.visuals);
    return mergeVisuals(vis);
  }, [run]);
  const movers = useMemo(() => run.track.bodies.filter((b) => b.motion).map((b) => ({ body: b, parts: mergeVisuals(b.visuals) })), [run]);
  return (
    <>
      {statics.map((s) => (
        <mesh
          key={s.key}
          geometry={s.geometry}
          material={lib.get(s.visual.material, "color" in s.visual ? s.visual.color : undefined)}
          castShadow={s.castShadow && s.visual.material !== "glass"}
          receiveShadow={s.visual.material !== "neon" && s.visual.material !== "glass"}
          renderOrder={s.visual.material === "glass" ? 5 : 0}
        />
      ))}
      {movers.map((m) => (
        <Mover key={m.body.id} body={m.body} parts={m.parts} t={t} lib={lib} />
      ))}
    </>
  );
};

const Mover: React.FC<{ body: BodySpec; parts: ReturnType<typeof mergeVisuals>; t: number; lib: MaterialLibrary }> = ({ body, parts, t, lib }) => {
  const pose = poseAt(body, t);
  return (
    <group position={pose.position} quaternion={pose.rotation}>
      {parts.map((s) => (
        <mesh
          key={s.key}
          geometry={s.geometry}
          material={lib.get(s.visual.material, "color" in s.visual ? s.visual.color : undefined)}
          castShadow={s.castShadow}
          receiveShadow
        />
      ))}
    </group>
  );
};

// ------------------------------------------------------------------ bilyeler
export const Marbles: React.FC<{
  run: RunData;
  sample: MarbleSample;
  materials: MeshPhysicalMaterial[];
  leader: number;
  frame: number;
}> = ({ run, sample, materials, leader, frame }) => {
  const r = run.marbleRadius;
  const N = run.countries.length;
  const lp: [number, number, number] = [sample.pos[leader * 3], sample.pos[leader * 3 + 1], sample.pos[leader * 3 + 2]];
  const bob = Math.sin(frame * 0.12) * 0.05;
  return (
    <>
      {Array.from({ length: N }, (_, m) => (
        <mesh
          key={m}
          position={[sample.pos[m * 3], sample.pos[m * 3 + 1], sample.pos[m * 3 + 2]]}
          quaternion={[sample.quat[m * 4], sample.quat[m * 4 + 1], sample.quat[m * 4 + 2], sample.quat[m * 4 + 3]]}
          material={materials[m]}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[r, 48, 32]} />
        </mesh>
      ))}
      {/* lider gostergesi: altin ters koni */}
      <group position={[lp[0], lp[1] + r + 0.42 + bob, lp[2]]} rotation={[Math.PI, frame * 0.05, 0]}>
        <mesh material={undefined}>
          <coneGeometry args={[0.13, 0.26, 4]} />
          <meshPhysicalMaterial color="#ffd23f" metalness={1} roughness={0.15} emissive="#ffb800" emissiveIntensity={0.6} />
        </mesh>
      </group>
    </>
  );
};

// ------------------------------------------------------------------ toz / bokeh
export const Dust: React.FC<{ run: RunData; frame: number; color: string }> = ({ run, frame, color }) => {
  const { geometry, texture } = useMemo(() => {
    const rng = new Rng(`${run.seed}|dust`);
    const b = run.track.bounds;
    const n = 420;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rng.range(b.min[0] - 25, b.max[0] + 25);
      pos[i * 3 + 1] = rng.range(b.min[1] - 12, b.max[1] + 15);
      pos[i * 3 + 2] = rng.range(b.min[2] - 25, b.max[2] + 25);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d")!;
    const grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.35, "rgba(255,255,255,0.35)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = grd;
    x.fillRect(0, 0, 64, 64);
    return { geometry: g, texture: new CanvasTexture(c) };
  }, [run]);
  return (
    <points geometry={geometry} position={[Math.sin(frame * 0.004) * 0.8, frame * 0.004, Math.cos(frame * 0.003) * 0.8]} frustumCulled={false}>
      <pointsMaterial size={0.35} map={texture} color={color} transparent opacity={0.5} depthWrite={false} blending={AdditiveBlending} sizeAttenuation fog={false} />
    </points>
  );
};

// ------------------------------------------------------------------ kamera
export const CameraRig: React.FC<{ camera: Float32Array; frame: number; fovOffset?: number }> = ({ camera, frame, fovOffset = 0 }) => {
  const cam = useThree((s) => s.camera) as PerspectiveCamera;
  const o = Math.min(frame, camera.length / CAM_STRIDE - 1) * CAM_STRIDE;
  useLayoutEffect(() => {
    cam.position.set(camera[o], camera[o + 1], camera[o + 2]);
    cam.fov = Math.max(12, camera[o + 6] + fovOffset);
    cam.near = 0.05;
    cam.far = 900;
    cam.up.set(0, 1, 0);
    cam.lookAt(camera[o + 3], camera[o + 4], camera[o + 5]);
    cam.updateProjectionMatrix();
  });
  return null;
};

export const camFocus = (camera: Float32Array, frame: number) => {
  const o = Math.min(frame, camera.length / CAM_STRIDE - 1) * CAM_STRIDE;
  return new Vector3(camera[o + 3], camera[o + 4], camera[o + 5]);
};

// ------------------------------------------------------------------ konfeti (kutlama icin de kullanilir)
export const Confetti: React.FC<{ seed: string; time: number; colors: string[]; count?: number; center: Vector3; spread?: number; size?: [number, number]; gravity?: number }> = ({
  seed,
  time,
  colors,
  count = 380,
  center,
  spread = 6,
  size = [0.16, 0.26],
  gravity = 5,
}) => {
  const ref = useRef<InstancedMesh>(null);
  const parts = useMemo(() => {
    const rng = new Rng(`${seed}|confetti`);
    return Array.from({ length: count }, () => ({
      p: new Vector3(rng.range(-spread, spread), rng.range(-1, 2), rng.range(-spread * 0.6, spread * 0.6)),
      v: new Vector3(rng.range(-2.5, 2.5), rng.range(5, 11), rng.range(-2, 2)),
      spin: new Vector3(rng.range(-9, 9), rng.range(-9, 9), rng.range(-9, 9)),
      delay: rng.range(0, 0.5),
      color: new Color(rng.pick(colors)),
      sway: rng.range(0.5, 1.6),
      phase: rng.range(0, 6.28),
    }));
  }, [seed, count, colors, spread]);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new Object3D();
    parts.forEach((p, i) => {
      const t = Math.max(0, time - p.delay);
      // yukari firlama + hava direnci ile salinarak dusus
      const drag = 1.8;
      const vy = p.v.y * Math.exp(-drag * t) - (gravity / drag) * (1 - Math.exp(-drag * t));
      const y = (p.v.y / drag) * (1 - Math.exp(-drag * t)) - (gravity / drag) * (t - (1 - Math.exp(-drag * t)) / drag);
      o.position.set(
        center.x + p.p.x + (p.v.x / drag) * (1 - Math.exp(-drag * t)) + Math.sin(t * 3 + p.phase) * 0.25 * p.sway,
        center.y + p.p.y + y,
        center.z + p.p.z + (p.v.z / drag) * (1 - Math.exp(-drag * t)) + Math.cos(t * 2.6 + p.phase) * 0.25 * p.sway,
      );
      o.rotation.set(p.spin.x * t, p.spin.y * t, p.spin.z * t + vy * 0.01);
      const s = time < p.delay ? 0 : 1;
      o.scale.set(s, s, s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, p.color);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <planeGeometry args={size} />
      <meshStandardMaterial side={2} roughness={0.4} metalness={0.3} emissiveIntensity={0.2} />
    </instancedMesh>
  );
};

