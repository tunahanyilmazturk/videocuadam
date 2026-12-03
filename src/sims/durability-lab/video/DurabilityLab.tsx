import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";
import "@fontsource/bebas-neue/400.css";
import { ThreeCanvas } from "@remotion/three";
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { useAsset, waitForFonts } from "../../marble-race/video/loaders";
import { type DlRun, sampleStation, segmentAt, STRIDE, stationTimeAt, stationX } from "../run";
import { Brand, FinalHud, Footnote, IntroHud, TestHud } from "./Hud";
import { Atmosphere, CameraRig, LabLights, Room, Station, type StationVis, useShared } from "./Lab3D";

export type DurabilityProps = { runId: string };

type Loaded = { run: DlRun; samples: Float32Array; camera: Float32Array };
const cache = new Map<string, Promise<Loaded>>();

const load = (runId: string): Promise<Loaded> => {
  let p = cache.get(runId);
  if (!p) {
    p = (async () => {
      const run: DlRun = await fetch(staticFile(`runs/${runId}/run.json`)).then((r) => {
        if (!r.ok) throw new Error(`run bulunamadi: ${runId}`);
        return r.json();
      });
      const [a, c] = await Promise.all([run.files.samples, run.files.camera].map((f) => fetch(staticFile(f)).then((r) => r.arrayBuffer())));
      return { run, samples: new Float32Array(a), camera: new Float32Array(c) };
    })();
    cache.set(runId, p);
  }
  return p;
};

export const DurabilityLab: React.FC<DurabilityProps> = ({ runId }) => {
  const data = useAsset(
    "dayaniklilik verisi + fontlar",
    async () => {
      const [l] = await Promise.all([load(runId), waitForFonts()]);
      return l;
    },
    [runId],
  );
  if (!data) return <AbsoluteFill style={{ background: "#07080a" }} />;
  return <Scene data={data} />;
};

const Scene: React.FC<{ data: Loaded }> = ({ data }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { run, samples, camera } = data;
  const vt = frame / fps;
  const seg = segmentAt(run, vt);
  const shared = useShared(run);
  const fieldFns = useMemo(
    () =>
      run.stations.map((st) => {
        const buf = new Float32Array(STRIDE);
        return (field: number, t: number) => sampleStation(samples, st, t, buf)[field];
      }),
    [run, samples],
  );
  const vis: StationVis[] = run.stations.map((st, i) => {
    const t = stationTimeAt(run, i, vt);
    return { st, s: sampleStation(samples, st, t), t, vt, active: seg.station === i || seg.kind === "final", fieldAt: fieldFns[i] };
  });
  const active = seg.station >= 0 ? seg.station : -1;
  const focusX = active >= 0 ? stationX(run, active) : 0;

  return (
    <AbsoluteFill style={{ background: run.theme.background }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        dpr={1}
        gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
        camera={{ fov: 30, near: 0.01, far: 20, position: [0.6, 0.5, 0.9] }}
      >
        <Atmosphere run={run} />
        <Room run={run} />
        <LabLights run={run} focusX={focusX} wide={active < 0} />
        {vis.map((v) => (
          <Station key={v.st.index} run={run} vis={v} shared={shared} />
        ))}
        <CameraRig camera={camera} frame={frame} />
      </ThreeCanvas>
      {/* kenar kararmasi (vinyet) */}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)" }} />
      {/* HUD 1080 genislik icin tasarlandi; diger cozunurluklerde orantili olceklenir */}
      <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: (1080 * height) / width, transform: `scale(${width / 1080})`, transformOrigin: "0 0" }}>
        {seg.kind === "intro" ? <IntroHud run={run} vt={vt} seg={seg} /> : null}
        {active >= 0 ? <TestHud run={run} st={run.stations[active]} s={vis[active].s} t={vis[active].t} vt={vt} seg={seg} fps={fps} /> : null}
        {seg.kind === "final" ? <FinalHud run={run} vt={vt} seg={seg} /> : null}
        <Footnote vt={vt} seg={seg} />
        <Brand run={run} />
      </div>
      <Audio src={staticFile(run.files.audio)} />
    </AbsoluteFill>
  );
};
