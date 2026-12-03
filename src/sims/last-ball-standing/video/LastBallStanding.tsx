import "@fontsource/inter/400.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";
import "@fontsource/bebas-neue/400.css";
import { ThreeCanvas } from "@remotion/three";
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Vector3 } from "three";
import { simTimeAt } from "../../../core/timeline";
import { Confetti } from "../../marble-race/video/RaceScene";
import { useAsset, waitForFonts } from "../../marble-race/video/loaders";
import { ballSampler, BALL_STRIDE, bodySampler, type LbsRun, type PoseSampler } from "../run";
import { CelebrationHud, RaceHud } from "./Hud";
import { Arena, Atmosphere, Balls, CameraRig, Lights, useMaterials, WinnerGlow } from "./Scene3D";

export type LastBallProps = { runId: string };

type Loaded = { run: LbsRun; camera: Float32Array; balls: PoseSampler; bodies: PoseSampler };
const cache = new Map<string, Promise<Loaded>>();

const load = (runId: string): Promise<Loaded> => {
  let p = cache.get(runId);
  if (!p) {
    p = (async () => {
      const run: LbsRun = await fetch(staticFile(`runs/${runId}/run.json`)).then((r) => {
        if (!r.ok) throw new Error(`run bulunamadi: ${runId}`);
        return r.json();
      });
      const [b, d, c] = await Promise.all(
        [run.files.balls, run.files.bodies, run.files.camera].map((f) => fetch(staticFile(f)).then((r) => r.arrayBuffer())),
      );
      return { run, balls: ballSampler(new Float32Array(b), run), bodies: bodySampler(new Float32Array(d), run), camera: new Float32Array(c) };
    })();
    cache.set(runId, p);
  }
  return p;
};

export const LastBallStanding: React.FC<LastBallProps> = ({ runId }) => {
  const data = useAsset(
    "arena verisi + fontlar",
    async () => {
      const [l] = await Promise.all([load(runId), waitForFonts()]);
      return l;
    },
    [runId],
  );
  if (!data) return <AbsoluteFill style={{ background: "#0e0f13" }} />;
  return <Scene data={data} />;
};

const Scene: React.FC<{ data: Loaded }> = ({ data }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const { run, camera } = data;
  const vt = frame / fps;
  const { t, part } = simTimeAt(run.timeline, vt);
  const balls = data.balls.at(t);
  const bodies = data.bodies.at(t);
  const mats = useMaterials(run);
  const celebrating = part.phase === "celebration";
  const celTime = celebrating ? vt - part.videoStart : 0;

  const wo = run.winner * BALL_STRIDE;
  const wpos = new Vector3(balls[wo], balls[wo + 1], balls[wo + 2]);
  const finalK = t >= run.winnerTime ? Math.min(1, (t - run.winnerTime) / 0.6) : 0;
  const lift = celebrating ? { b: run.winner, y: 0.18 * Math.min(1, celTime / 0.8) + Math.sin(celTime * 3) * 0.03, spin: celTime * 2.2 } : undefined;
  const winHex = run.teams[run.winnerTeam].hex;
  const confettiColors = useMemo(() => [winHex, "#ffffff", run.theme.accent], [winHex, run]);
  const confettiCenter = useMemo(() => new Vector3(wpos.x, wpos.y - 0.8, wpos.z), [celebrating]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AbsoluteFill style={{ background: run.theme.background }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        dpr={1}
        gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
        camera={{ fov: 46, near: 0.1, far: 400, position: [0, 20, 20] }}
      >
        <Atmosphere theme={run.theme} />
        <Lights theme={run.theme} radius={run.arena.r3} />
        <Arena run={run} bodies={bodies} t={t} mats={mats} />
        <Balls run={run} sample={balls} lift={lift} />
        {finalK > 0 ? <WinnerGlow pos={wpos} color={winHex} k={finalK} r={run.ballRadius} /> : null}
        {celebrating ? (
          <>
            <pointLight color={winHex} intensity={6} distance={5} decay={2} position={[wpos.x, wpos.y + 1.2, wpos.z]} />
            <Confetti seed={run.seed} time={celTime} colors={confettiColors} count={320} center={confettiCenter} spread={2.6} size={[0.07, 0.11]} gravity={6} />
          </>
        ) : null}
        <CameraRig camera={camera} frame={frame} />
      </ThreeCanvas>
      {celebrating ? <CelebrationHud run={run} time={celTime} fps={fps} /> : <RaceHud run={run} t={t} vt={vt} fps={fps} phase={part.phase} />}
      <Audio src={staticFile(run.files.audio)} />
    </AbsoluteFill>
  );
};
