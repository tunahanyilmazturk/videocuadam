import "@fontsource/inter/400.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";
import "@fontsource/bebas-neue/400.css";
import { ThreeCanvas } from "@remotion/three";
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { MeshPhysicalMaterial } from "three";
import { simTimeAt } from "../../../core/timeline";
import { beatPulse, dramaTimes, leadPunch } from "../drama";
import { CAM_STRIDE, rankAt } from "../run";
import { Celebration3D } from "./Celebration3D";
import { GalaCelebrationHud, GalaRaceHud } from "./GalaHud";
import { Scenery } from "./Scenery";
import { CelebrationHud, RaceHud } from "./Hud";
import { loadFlagTextures, loadRun, useAsset, waitForFonts } from "./loaders";
import { MaterialLibrary } from "./materials";
import { Atmosphere, CameraRig, camFocus, Dust, Lights, Marbles, Track } from "./RaceScene";

export type MarbleRaceProps = { runId: string };

const camPosAt = (camera: Float32Array, frame: number): [number, number, number] => {
  const o = Math.min(frame, camera.length / CAM_STRIDE - 1) * CAM_STRIDE;
  return [camera[o], camera[o + 1], camera[o + 2]];
};

export const MarbleRace: React.FC<MarbleRaceProps> = ({ runId }) => {
  const loaded = useAsset("run verisi", () => loadRun(runId), [runId]);
  const textures = useAsset(
    "bayraklar + fontlar",
    async () => {
      const l = await loadRun(runId);
      const [tex] = await Promise.all([loadFlagTextures(l.run.countries), waitForFonts()]);
      return tex;
    },
    [runId],
  );
  if (!loaded || !textures) return <AbsoluteFill style={{ background: "#000" }} />;
  return <Scene loaded={loaded} textures={textures} />;
};

const Scene: React.FC<{ loaded: NonNullable<Awaited<ReturnType<typeof loadRun>>>; textures: Awaited<ReturnType<typeof loadFlagTextures>> }> = ({ loaded, textures }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { run, camera, sampler } = loaded;
  const { t, part } = simTimeAt(run.timeline, frame / fps);
  const sample = sampler.at(t);
  const order = rankAt(sample.s, run.finishTimes, t);

  const lib = useMemo(() => new MaterialLibrary(run.palette), [run]);
  const marbleMats = useMemo(
    () =>
      textures.map(
        (tex) =>
          new MeshPhysicalMaterial({
            map: tex,
            roughness: 0.14,
            metalness: 0.02,
            clearcoat: 1,
            clearcoatRoughness: 0.04,
            envMapIntensity: 1.2,
          }),
      ),
    [textures],
  );

  const celebrating = part.phase === "celebration";
  const celTime = celebrating ? frame / fps - part.videoStart : 0;
  const podium = run.finishTimes
    .map((ft, m) => ({ ft, m }))
    .filter((x) => x.ft != null)
    .sort((a, b) => a.ft! - b.ft!);
  const focus = camFocus(camera, frame);

  // gala: lider degisiminde kisa yakinlasma, finalde yavas itis + nabiz
  const drama = useMemo(
    () => (run.style === "gala" ? dramaTimes({ timeline: run.timeline, sampler, track: run.track, finishTimes: run.finishTimes, leadChanges: run.leadChanges }) : null),
    [run, sampler],
  );
  let fovOffset = 0;
  if (drama && part.phase === "race") {
    const vt = frame / fps;
    fovOffset -= 3.2 * leadPunch(drama.leadVs, vt);
    if (drama.finalV != null && vt >= drama.finalV && vt < drama.slowV) {
      const k = Math.min(1, (vt - drama.finalV) / Math.max(0.5, drama.slowV - drama.finalV));
      fovOffset -= 4 * k * k + 0.8 * beatPulse(drama.beats, vt);
    }
  }

  return (
    <AbsoluteFill style={{ background: run.palette.skyBottom }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        dpr={1}
        gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
        camera={{ fov: 42, near: 0.05, far: 900, position: [0, 5, 10] }}
      >
        {celebrating ? (
          <Celebration3D
            palette={run.palette}
            time={celTime}
            seed={run.seed}
            winnerMat={marbleMats[run.winner]}
            secondMat={podium[1] ? marbleMats[podium[1].m] : undefined}
            thirdMat={podium[2] ? marbleMats[podium[2].m] : undefined}
          />
        ) : (
          <>
            <Atmosphere palette={run.palette} fogNear={run.world && run.world !== "studyo" ? 26 : 22} fogFar={run.world === "sehir" ? 120 : run.world === "kanyon" ? 140 : run.world === "japonya" ? 150 : 85} />
            <Scenery run={run} frame={frame} focus={focus} camPos={camPosAt(camera, frame)} />
            <Lights palette={run.palette} focus={focus} />
            <Track run={run} t={t} lib={lib} />
            <Marbles run={run} sample={sample} materials={marbleMats} leader={order[0]} frame={frame} />
            <Dust run={run} frame={frame} color={run.palette.neon} />
            <CameraRig camera={camera} frame={frame} fovOffset={fovOffset} />
          </>
        )}
      </ThreeCanvas>
      {run.style === "gala" ? (
        celebrating ? (
          <GalaCelebrationHud run={run} sampler={sampler} time={celTime} fps={fps} />
        ) : (
          <GalaRaceHud run={run} sampler={sampler} frame={frame} fps={fps} t={t} part={part} order={order} s={sample.s} />
        )
      ) : celebrating ? (
        <CelebrationHud run={run} time={celTime} fps={fps} />
      ) : (
        <RaceHud run={run} sampler={sampler} frame={frame} fps={fps} t={t} phase={part.phase} order={order} s={sample.s} />
      )}
      <Audio src={staticFile(run.files.audio)} />
    </AbsoluteFill>
  );
};
