/** Kazanan icin 3D kutlama sahnesi: altin kupa, podyum, konfeti, spot isiklar. */
import { useThree } from "@react-three/fiber";
import React, { useLayoutEffect, useMemo } from "react";
import { Color, LatheGeometry, type MeshPhysicalMaterial, type PerspectiveCamera, Vector2, Vector3 } from "three";
import type { Palette } from "../config";
import { buildEnvironment, Confetti } from "./RaceScene";

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const back = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  x = Math.min(1, Math.max(0, x));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

const Trophy: React.FC<{ scale: number; rot: number }> = ({ scale, rot }) => {
  const cup = useMemo(() => {
    const pts = [
      [0.0, 0.0],
      [0.55, 0.0],
      [0.55, 0.12],
      [0.42, 0.18],
      [0.38, 0.32],
      [0.14, 0.42],
      [0.11, 0.9],
      [0.16, 1.0],
      [0.5, 1.12],
      [0.78, 1.45],
      [0.9, 1.95],
      [0.95, 2.35],
      [0.9, 2.36],
      [0.84, 1.98],
      [0.72, 1.5],
      [0.45, 1.2],
      [0.0, 1.17],
    ].map(([x, y]) => new Vector2(x, y));
    return new LatheGeometry(pts, 96);
  }, []);
  return (
    <group scale={scale} rotation={[0, rot, 0]}>
      <mesh geometry={cup} castShadow receiveShadow>
        <meshPhysicalMaterial color="#ffcf4a" metalness={0.92} roughness={0.22} clearcoat={1} clearcoatRoughness={0.05} side={2} emissive="#5a3a00" emissiveIntensity={0.35} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.98, 1.78, 0]} rotation={[0, 0, s > 0 ? -0.15 : Math.PI + 0.15]} castShadow>
          <torusGeometry args={[0.34, 0.06, 16, 48, Math.PI * 1.25]} />
          <meshPhysicalMaterial color="#ffc93c" metalness={1} roughness={0.14} clearcoat={1} />
        </mesh>
      ))}
      {/* kaide */}
      <mesh position={[0, -0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.5, 0.7, 1.5]} />
        <meshPhysicalMaterial color="#15161f" metalness={0.6} roughness={0.25} clearcoat={1} />
      </mesh>
      <mesh position={[0, -0.35, 0.752]}>
        <planeGeometry args={[1.0, 0.36]} />
        <meshPhysicalMaterial color="#ffd23f" metalness={1} roughness={0.2} />
      </mesh>
      <mesh position={[0, 2.62, 0]}>
        <octahedronGeometry args={[0.16, 0]} />
        <meshBasicMaterial color="#fff6c8" toneMapped={false} />
      </mesh>
    </group>
  );
};

const Pedestal: React.FC<{ x: number; h: number; color: string; z?: number }> = ({ x, h, color, z = 0 }) => (
  <mesh position={[x, h / 2 - 1.05, z]} castShadow receiveShadow>
    <cylinderGeometry args={[0.95, 1.05, h, 64]} />
    <meshPhysicalMaterial color={color} metalness={0.85} roughness={0.22} clearcoat={1} />
  </mesh>
);

export const Celebration3D: React.FC<{
  palette: Palette;
  time: number;
  seed: string;
  winnerMat: MeshPhysicalMaterial;
  secondMat?: MeshPhysicalMaterial;
  thirdMat?: MeshPhysicalMaterial;
}> = ({ palette, time, seed, winnerMat, secondMat, thirdMat }) => {
  const cam = useThree((s) => s.camera) as PerspectiveCamera;
  const { scene, gl } = useThree();
  const env = useMemo(() => buildEnvironment(gl, palette), [gl, palette]);
  useLayoutEffect(() => {
    scene.environment = env;
    scene.environmentIntensity = 1.8;
    // yavas yorunge + ileri itme
    const a = -0.3 + time * 0.11;
    const d = 12.5 - ease(time / 4.5) * 1.8;
    cam.position.set(Math.sin(a) * d, 3.6 - time * 0.1, Math.cos(a) * d);
    cam.fov = 40;
    cam.lookAt(0, 3.3, 0);
    cam.updateProjectionMatrix();
    scene.fog = null;
    scene.background = new Color(palette.skyTop);
  });
  const pop = back(time / 0.7);
  const hover = Math.sin(time * 2.2) * 0.08;
  const colors = useMemo(() => [palette.accent, palette.neon, ...palette.track, "#ffffff"], [palette]);
  const center = useMemo(() => new Vector3(0, 5.5, 0), []);
  return (
    <>
      <hemisphereLight args={["#ffffff", palette.ground, 0.5]} />
      <spotLight position={[0, 11, 4]} angle={0.42} penumbra={0.6} intensity={260} color="#fff4dc" castShadow shadow-mapSize={[2048, 2048]} />
      <spotLight position={[-7, 6, -3]} angle={0.5} penumbra={0.8} intensity={120} color={palette.neon} />
      <spotLight position={[7, 6, -3]} angle={0.5} penumbra={0.8} intensity={120} color={palette.rimLight} />
      <directionalLight position={[3, 5, 8]} intensity={2.2} />
      <pointLight position={[0, 2.2, 3.5]} intensity={40} distance={10} color="#fff1c9" />
      {/* zemin: parlak koyu disk + neon halka */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.06, 0]} receiveShadow>
        <circleGeometry args={[14, 96]} />
        <meshPhysicalMaterial color="#10121c" metalness={0.4} roughness={0.25} clearcoat={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.04, 0]}>
        <ringGeometry args={[3.6, 3.7, 128]} />
        <meshBasicMaterial color={palette.neon} toneMapped={false} />
      </mesh>
      {/* kupa (kazanan bilye kupanin ustunde suzulur) */}
      <group position={[0, -0.35 + (1 - pop) * -3, 0]} scale={Math.max(0.001, pop)}>
        <Trophy scale={1} rot={time * 0.6} />
      </group>
      <mesh
        position={[0, 3.45 + hover + (1 - back((time - 0.25) / 0.7)) * 4, 0]}
        rotation={[0.25, time * 1.8, 0.1]}
        material={winnerMat}
        scale={Math.max(0.001, back((time - 0.25) / 0.7))}
        castShadow
      >
        <sphereGeometry args={[0.72, 64, 48]} />
      </mesh>
      {/* 2. ve 3. */}
      {secondMat ? (
        <group position={[-3.0, 0, -1.2]}>
          <Pedestal x={0} h={1.5} color="#c9d1dc" />
          <mesh position={[0, 0.95, 0]} rotation={[0.2, time * 1.4, 0]} material={secondMat} scale={ease((time - 0.5) / 0.6)} castShadow>
            <sphereGeometry args={[0.55, 48, 32]} />
          </mesh>
        </group>
      ) : null}
      {thirdMat ? (
        <group position={[3.0, 0, -1.2]}>
          <Pedestal x={0} h={1.1} color="#cd7f4b" />
          <mesh position={[0, 0.6, 0]} rotation={[0.2, -time * 1.4, 0]} material={thirdMat} scale={ease((time - 0.7) / 0.6)} castShadow>
            <sphereGeometry args={[0.55, 48, 32]} />
          </mesh>
        </group>
      ) : null}
      <Confetti seed={seed} time={time} colors={colors} center={center} count={420} spread={7} />
    </>
  );
};
