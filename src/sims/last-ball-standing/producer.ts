/**
 * Hayatta Kalma Arenasi uretim hatti (Node):
 * seed -> arena -> Rapier bake (dogrulamali) -> kamera -> ses -> dosyalar.
 *
 * Dogrulama: her deneme tek kazananla bitmeli, kazanan zeminde kalmali ve
 * yaris suresi hedef araliga dusmeli. Gecersiz denemeler (sikisma, ayni
 * anda dusen son toplar, sure asimi) loglanir ve seed'den turetilmis yeni
 * bir arena varyantiyla tekrar denenir. Ayni seed her zaman ayni sonucu verir.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashSeed } from "../../core/rng";
import { buildTimeline } from "../../core/timeline";
import type { RunManifest, SimulationProducer } from "../../core/types";
import { generateArena } from "./arena";
import { synthesizeAudio } from "./audio";
import { bakeArena, type BakeResult } from "./bake";
import { computeCamera } from "./camera";
import { DEFAULT_CONFIG, type LastBallConfig, teamColors, THEMES, validateConfig } from "./config";
import { ballSampler, type LbsRun } from "./run";

export const lastBallProducer: SimulationProducer<LastBallConfig> = {
  id: "last-ball-standing",
  title: "Hayatta Kalma Arenası – Son Top Kazanır",
  compositionId: "LastBallStanding",
  defaultConfig: DEFAULT_CONFIG,

  async produce(ctx, cfg): Promise<RunManifest> {
    const { seed, video, log } = ctx;
    validateConfig(cfg);
    const N = cfg.ballCount;
    const teams = teamColors(cfg);
    const teamOf = Array.from({ length: N }, (_, b) => b % teams.length);
    const theme = THEMES[cfg.theme] ?? THEMES.antrasit;

    const slowWin = 1.4;
    const slowExtra = cfg.finish.slowMotion ? slowWin * (1 / cfg.finish.slowMotionRate - 1) : 0;
    const overhead = cfg.finish.afterWinner + slowExtra + cfg.finish.celebration;
    const targetRace = Math.max(10, video.targetDuration - overhead);
    const minRace = Math.max(8, video.minDuration - overhead);
    const maxRace = video.maxDuration - overhead - 0.3;

    let T = targetRace;
    let best: { arena: ReturnType<typeof generateArena>; bake: BakeResult; err: number } | null = null;
    const rejected: string[] = [];
    for (let attempt = 0; attempt < 8; attempt++) {
      const arena = generateArena(seed, cfg, attempt);
      const t0 = Date.now();
      const bake = await bakeArena(arena, cfg, teamOf, { targetRace: T, log });
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (!bake.ok) {
        log(`  deneme ${attempt}: GECERSIZ – ${bake.reason} (${secs} sn)`);
        rejected.push(`${attempt}: ${bake.reason}`);
        continue;
      }
      const Tw = bake.winnerTime;
      const err = Math.abs(Tw - targetRace);
      log(`  deneme ${attempt}: kazanan ${teams[teamOf[bake.winner]].name} top #${bake.winner + 1}, ${Tw.toFixed(2)} sn, elenen ${bake.eliminations.length}, darbe ${bake.impacts.length} (${secs} sn)`);
      if (Tw >= minRace && Tw <= maxRace && (!best || err < best.err)) best = { arena, bake, err };
      if (best && best.err < 2.5) break;
      T = Math.max(8, T * (targetRace / Tw));
    }
    if (!best) throw new Error(`Gecerli yaris uretilemedi (${rejected.join("; ") || "sure araligi disinda"}). Farkli seed deneyin.`);
    const { arena, bake } = best;
    const Tw = bake.winnerTime;

    // takimlarin tamamen elendigi anlar
    const left = teams.map((_, i) => teamOf.filter((x) => x === i).length);
    const teamOut: (number | null)[] = teams.map(() => null);
    for (const e of bake.eliminations) {
      left[e.team]--;
      if (left[e.team] === 0) teamOut[e.team] = e.t;
    }

    const specs = [];
    if (cfg.finish.slowMotion) {
      const a = Math.max(0.5, Tw - 1.1);
      const b = a + slowWin;
      specs.push({ phase: "race" as const, rate: 1, simStart: 0, simEnd: a });
      specs.push({ phase: "slowmo" as const, rate: cfg.finish.slowMotionRate, simStart: a, simEnd: b });
      specs.push({ phase: "race" as const, rate: 1, simStart: b, simEnd: Tw + cfg.finish.afterWinner });
    } else {
      specs.push({ phase: "race" as const, rate: 1, simStart: 0, simEnd: Tw + cfg.finish.afterWinner });
    }
    specs.push({ phase: "celebration" as const, rate: 0, simStart: Tw + cfg.finish.afterWinner, duration: cfg.finish.celebration });
    const timeline = buildTimeline(specs);
    const frames = Math.ceil(timeline.duration * video.fps);

    const run0 = { ballCount: N, recordHz: bake.recordHz, records: bake.records };
    const balls = ballSampler(bake.balls, run0);
    log(`  kamera hesaplaniyor (${frames} kare)`);
    const camera = computeCamera({
      arena,
      balls,
      timeline,
      fps: video.fps,
      frames,
      eliminations: bake.eliminations,
      drops: bake.drops,
      impacts: bake.impacts,
      winner: bake.winner,
      winnerTime: Tw,
      cfg,
      seed: hashSeed(seed),
    });

    mkdirSync(ctx.outDir, { recursive: true });
    log("  ses sentezleniyor");
    synthesizeAudio({
      seed,
      cfg,
      timeline,
      camera,
      fps: video.fps,
      frames,
      balls: ballSampler(bake.balls, run0),
      ctrl: bake.ctrl,
      recordHz: bake.recordHz,
      impacts: bake.impacts,
      eliminations: bake.eliminations,
      teamOut,
      drops: bake.drops,
      swings: bake.swings,
      winnerTime: Tw,
      outPath: join(ctx.outDir, "audio.wav"),
    });

    const write = (name: string, a: Float32Array) => writeFileSync(join(ctx.outDir, name), Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    write("balls.bin", bake.balls);
    write("bodies.bin", bake.bodies);
    write("camera.bin", camera);

    const winnerTeam = teamOf[bake.winner];
    const stats = {
      winner: teams[winnerTeam].name,
      winnerBall: bake.winner + 1,
      winnerTime: Tw,
      balls: N,
      teams: teams.length,
      teamOrder: teamOut
        .map((t, i) => ({ t, name: teams[i].name }))
        .filter((x) => x.t != null)
        .sort((a, b) => a.t! - b.t!)
        .map((x) => x.name),
      impacts: bake.impacts.length,
      drops: bake.drops.length,
      rejectedAttempts: rejected,
      difficulty: cfg.difficulty,
      theme: cfg.theme,
    };
    const base = `runs/${ctx.runId}`;
    const run: LbsRun = {
      version: 1,
      simId: "last-ball-standing",
      runId: ctx.runId,
      seed,
      fps: video.fps,
      width: video.width,
      height: video.height,
      durationInFrames: frames,
      timeline,
      arena,
      theme,
      teams,
      teamOf,
      ballCount: N,
      ballRadius: cfg.physics.ballRadius,
      recordHz: bake.recordHz,
      records: bake.records,
      bodyIds: bake.bodyIds,
      eliminations: bake.eliminations,
      drops: bake.drops,
      teamOut,
      winner: bake.winner,
      winnerTeam,
      winnerTime: Tw,
      files: { balls: `${base}/balls.bin`, bodies: `${base}/bodies.bin`, camera: `${base}/camera.bin`, audio: `${base}/audio.wav` },
      stats,
    };
    writeFileSync(join(ctx.outDir, "run.json"), JSON.stringify(run));

    return {
      simId: "last-ball-standing",
      runId: ctx.runId,
      seed,
      createdAt: new Date().toISOString(),
      video,
      durationInFrames: frames,
      files: { run: `${base}/run.json`, ...run.files },
      summary: stats,
    };
  },
};
