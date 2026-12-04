/**
 * Marble Race uretim hatti (Node): seed -> parkur -> fizik bake -> kamera ->
 * ses -> public/runs/<runId>/ dosyalari. Yaris suresi hedefin disindaysa
 * parkur uzunlugu ayarlanarak (deterministik sekilde) yeniden uretilir.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Rng } from "../../core/rng";
import { buildTimeline, type TimelineSpec } from "../../core/timeline";
import type { RunManifest, SimulationProducer } from "../../core/types";
import { synthesizeAudio } from "./audio";
import { bakeRace, type BakeResult } from "./bake";
import { computeCamera } from "./camera";
import { DEFAULT_CONFIG, type MarbleRaceConfig, PALETTES, type PaletteName } from "./config";
import { COUNTRIES, countryByIso } from "./countries";
import { MarbleSampler, type RunData } from "./run";
import { generateTrack, type GeneratedTrack } from "./track/generator";

export const marbleRaceProducer: SimulationProducer<MarbleRaceConfig> = {
  id: "marble-race",
  title: "Marble Race – Ülkelerin Top Yarışı",
  compositionId: "MarbleRace",
  defaultConfig: DEFAULT_CONFIG,

  async produce(ctx, cfg): Promise<RunManifest> {
    const { seed, video, log } = ctx;
    const rng = new Rng(`${seed}|race`);
    const N = cfg.marbleCount;

    const palette = cfg.palette === "auto" ? PALETTES[rng.pick(Object.keys(PALETTES) as PaletteName[])] : PALETTES[cfg.palette];
    // zorunlu ulkeler her zaman yarisir; kalan yerler seed ile secilir
    const must = cfg.mustInclude.map(countryByIso);
    const isMust = (iso: string) => must.some((m) => m.iso2 === iso);
    const pool = cfg.countries.length ? cfg.countries.map(countryByIso) : rng.fork("countries").shuffle(COUNTRIES);
    // liste sirasi da karistirilir: zorunlu ulke (or. Turkiye) hep ilk sirada/ilk bayrakta gorunmesin
    const countries = rng.fork("order").shuffle([...must, ...pool.filter((c) => !isMust(c.iso2))].slice(0, N));
    if (countries.length < N) throw new Error(`${N} yarisci icin yeterli ulke yok`);
    // adalet: baslangic pozisyonlari seed ile karistirilir; fizik parametreleri herkes icin ayni
    const slotOrder = rng.fork("slots").shuffle(Array.from({ length: N }, (_, i) => i));

    const slowWin = 1.2;
    const slowExtra = cfg.finish.slowMotion ? slowWin * (1 / cfg.finish.slowMotionRate - 1) : 0;
    const intro = Math.max(0, cfg.presentation?.intro ?? 0);
    const overhead = intro + cfg.finish.afterWinner + slowExtra + cfg.finish.celebration;
    const targetTw = video.targetDuration - overhead;
    const minTw = video.minDuration - overhead;
    const maxTw = video.maxDuration - overhead - 0.5;

    let scale = cfg.track.lengthScale * 0.78;
    let best: { g: GeneratedTrack; bake: BakeResult; err: number } | null = null;
    for (let attempt = 0; attempt < 14; attempt++) {
      const g = generateTrack(seed, cfg, palette, attempt, scale);
      if (g.warnings.length && attempt < 12) {
        log(`  deneme ${attempt}: parkur cakismasi (${g.warnings.join(", ")}), yeniden uretiliyor`);
        continue;
      }
      const bake = await bakeRace(g.spec, cfg, slotOrder, { afterWinner: cfg.finish.afterWinner + 4 });
      const Tw = bake.winnerTime;
      const finished = bake.finishTimes.filter((x) => x != null).length;
      log(
        `  deneme ${attempt}: olcek ${scale.toFixed(2)}, parkur ${g.spec.finishS.toFixed(0)}m, kazanan ${Number.isFinite(Tw) ? Tw.toFixed(2) + "s" : "yok"}, bitiren ${finished}/${N}, itme ${bake.nudges}, geri-koyma ${bake.respawns}`,
      );
      const err = Number.isFinite(Tw) ? Math.abs(Tw - targetTw) + (bake.respawns > 2 ? 3 : 0) + (finished < 3 ? 5 : 0) : 999;
      if (Number.isFinite(Tw) && Tw >= minTw && Tw <= maxTw && (!best || err < best.err)) best = { g, bake, err };
      if (best && best.err < 3.5) break;
      scale *= Number.isFinite(Tw) ? Math.max(0.6, Math.min(1.5, targetTw / Tw)) : 0.7;
      scale = Math.max(0.35, Math.min(2, scale));
    }
    if (!best) throw new Error("Hedef sureye uygun yaris uretilemedi; farkli seed deneyin.");
    const { g, bake } = best;
    const Tw = bake.winnerTime;

    // zaman cizelgesi
    const specs: TimelineSpec[] = [];
    // giris: yaris donuk (t = 0) beklerken tanitim ve geri sayim
    if (intro > 0) specs.push({ phase: "intro", rate: 0, simStart: 0, duration: intro });
    if (cfg.finish.slowMotion) {
      const a = Tw - 0.8;
      const b = a + slowWin;
      specs.push({ phase: "race", rate: 1, simStart: 0, simEnd: a });
      specs.push({ phase: "slowmo", rate: cfg.finish.slowMotionRate, simStart: a, simEnd: b });
      specs.push({ phase: "race", rate: 1, simStart: b, simEnd: Tw + cfg.finish.afterWinner });
    } else {
      specs.push({ phase: "race", rate: 1, simStart: 0, simEnd: Tw + cfg.finish.afterWinner });
    }
    specs.push({ phase: "celebration", rate: 0, simStart: Tw + cfg.finish.afterWinner, duration: cfg.finish.celebration });
    const timeline = buildTimeline(specs);
    const frames = Math.ceil(timeline.duration * video.fps);

    log(`  kamera hesaplaniyor (${frames} kare)`);
    const sampler = new MarbleSampler(bake.data, N, bake.recordHz, bake.records);
    const camera = computeCamera({
      track: g.spec,
      sampler,
      finishTimes: bake.finishTimes,
      leadChanges: bake.leadChanges,
      impacts: bake.impacts,
      timeline,
      fps: video.fps,
      frames,
      cfg,
    });

    mkdirSync(ctx.outDir, { recursive: true });
    log("  ses sentezleniyor");
    synthesizeAudio({
      seed,
      cfg,
      track: g.spec,
      timeline,
      camera,
      fps: video.fps,
      frames,
      sampler,
      impacts: bake.impacts,
      finishTimes: bake.finishTimes,
      leadChanges: bake.leadChanges,
      outPath: join(ctx.outDir, "audio.wav"),
    });

    writeFileSync(join(ctx.outDir, "marbles.bin"), Buffer.from(bake.data.buffer, bake.data.byteOffset, bake.data.byteLength));
    writeFileSync(join(ctx.outDir, "camera.bin"), Buffer.from(camera.buffer, camera.byteOffset, camera.byteLength));

    const order = bake.finishTimes
      .map((t, m) => ({ t, m }))
      .filter((x) => x.t != null)
      .sort((a, b) => a.t! - b.t!);
    const stats = {
      plan: g.plan,
      segments: g.spec.segments.map((s) => s.type),
      trackLength: Math.round(g.spec.finishS),
      winner: countries[bake.winner].name,
      winnerTime: Tw,
      podium: order.slice(0, 3).map((x) => ({ country: countries[x.m].name, time: x.t })),
      impacts: bake.impacts.length,
      leadChanges: bake.leadChanges.length,
      nudges: bake.nudges,
      respawns: bake.respawns,
    };
    const base = `runs/${ctx.runId}`;
    const run: RunData = {
      version: 1,
      simId: "marble-race",
      runId: ctx.runId,
      seed,
      fps: video.fps,
      width: video.width,
      height: video.height,
      durationInFrames: frames,
      timeline,
      palette,
      countries,
      marbleRadius: cfg.physics.marbleRadius,
      recordHz: bake.recordHz,
      records: bake.records,
      finishTimes: bake.finishTimes,
      winner: bake.winner,
      winnerTime: Tw,
      leadChanges: bake.leadChanges,
      track: g.spec,
      style: cfg.presentation?.style ?? "klasik",
      world: cfg.world ?? "studyo",
      focus: (() => {
        const iso = (cfg.presentation?.focus || "").toLowerCase();
        if (!iso) return undefined;
        const i = countries.findIndex((c) => c.iso2 === iso);
        return i >= 0 ? i : undefined;
      })(),
      files: { marbles: `${base}/marbles.bin`, camera: `${base}/camera.bin`, audio: `${base}/audio.wav` },
      stats,
    };
    writeFileSync(join(ctx.outDir, "run.json"), JSON.stringify(run));

    return {
      simId: "marble-race",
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
