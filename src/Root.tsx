/**
 * Remotion kompozisyon kaydi. Her simulasyon turu bir kompozisyondur; hangi
 * yarisin (run) cizilecegi inputProps.runId ile secilir. runId bos ise
 * public/runs/latest.json kullanilir.
 */
import React from "react";
import { type CalculateMetadataFunction, Composition, staticFile } from "remotion";
import { DEFAULT_VIDEO } from "./core/types";
import { DurabilityLab } from "./sims/durability-lab/video/DurabilityLab";
import { LastBallStanding } from "./sims/last-ball-standing/video/LastBallStanding";
import { MarbleRace, type MarbleRaceProps } from "./sims/marble-race/video/MarbleRace";

const resolveRun: CalculateMetadataFunction<MarbleRaceProps> = async ({ props }) => {
  let runId = props.runId;
  if (!runId) {
    const latest = await fetch(staticFile("runs/latest.json")).then((r) => r.json());
    runId = latest.runId;
  }
  const run = await fetch(staticFile(`runs/${runId}/run.json`)).then((r) => {
    if (!r.ok) throw new Error(`run bulunamadi: ${runId}. Once "npm run produce -- --seed <seed>" calistirin.`);
    return r.json();
  });
  return {
    durationInFrames: run.durationInFrames,
    fps: run.fps,
    width: run.width,
    height: run.height,
    props: { ...props, runId },
  };
};

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="MarbleRace"
      component={MarbleRace}
      durationInFrames={DEFAULT_VIDEO.fps * DEFAULT_VIDEO.targetDuration}
      fps={DEFAULT_VIDEO.fps}
      width={DEFAULT_VIDEO.width}
      height={DEFAULT_VIDEO.height}
      defaultProps={{ runId: "" }}
      calculateMetadata={resolveRun}
    />
    <Composition
      id="LastBallStanding"
      component={LastBallStanding}
      durationInFrames={DEFAULT_VIDEO.fps * 35}
      fps={DEFAULT_VIDEO.fps}
      width={DEFAULT_VIDEO.width}
      height={DEFAULT_VIDEO.height}
      defaultProps={{ runId: "" }}
      calculateMetadata={resolveRun}
    />
    <Composition
      id="DurabilityLab"
      component={DurabilityLab}
      durationInFrames={DEFAULT_VIDEO.fps * 45}
      fps={DEFAULT_VIDEO.fps}
      width={DEFAULT_VIDEO.width}
      height={DEFAULT_VIDEO.height}
      defaultProps={{ runId: "" }}
      calculateMetadata={resolveRun}
    />
  </>
);
