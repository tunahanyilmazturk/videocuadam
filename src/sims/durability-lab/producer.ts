/**
 * Fizik Dayaniklilik Testleri uretim hatti (Node):
 * config -> her malzeme icin isil-mekanik cozum -> video segmentleri -> kamera -> ses -> dosyalar.
 *
 * Sonuclar zorlanmaz: her istasyon ayni cisim/sicaklik/yukseklik/destek ile
 * bagimsiz cozulur; delinme, kirilma ya da dayanma tamamen cozucuden gelir.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashSeed } from "../../core/rng";
import type { RunManifest, SimulationProducer } from "../../core/types";
import { synthesizeAudio } from "./audio";
import { computeCamera } from "./camera";
import { DEFAULT_CONFIG, type DurabilityConfig, LAB_THEMES, resolveObject, resolveSheet, resolveSupport, validateConfig } from "./config";
import { MATERIAL_LIMITS, OBJECT_MATERIALS, SUPPORT_MATERIALS } from "./materials";
import { simulateStation } from "./model";
import { type DlRun, STRIDE, type StationRun } from "./run";
import { buildSegments } from "./timeline";

/**
 * Tum malzemeleri cozer (dosya yazmaz). Uretim ve panelin hizli on hesabi ayni
 * fonksiyonu kullanir; boylece onizlemede gorulen sonuc videodakiyle birebir aynidir.
 */
export const solveStations = (cfg: DurabilityConfig, log: (m: string) => void = () => {}) => {
  validateConfig(cfg);
  const obj = resolveObject(cfg);
  const sup = resolveSupport(cfg, obj);
  const omat = OBJECT_MATERIALS[cfg.object.material];
  const smat = SUPPORT_MATERIALS[cfg.support.type];
  log(`  cisim: ${obj.mass} kg ${omat.name} ${cfg.object.shape}, ${cfg.object.temperatureC} °C, boyut ${(obj.size * 100).toFixed(1)} cm; destek ${smat.name} (iç çap ${(sup.innerR * 200).toFixed(1)} cm)`);

  const stations: StationRun[] = [];
  const chunks: Float32Array[] = [];
  let offset = 0;
  for (let i = 0; i < cfg.materials.length; i++) {
    const slot = cfg.materials[i];
    const sh = resolveSheet(cfg, slot, sup);
    const t0 = Date.now();
    log(`  deneme ${i + 1}/${cfg.materials.length}: ${sh.mat.name} ${(sh.t * 1000).toFixed(2)} mm hesaplaniyor`);
    const r = simulateStation({
      obj,
      objT0: cfg.object.temperatureC,
      dropHeight: cfg.object.dropHeightCm / 100,
      mat: sh.mat,
      t: sh.t,
      half: sh.half,
      support: sup,
      maxTime: cfg.test.maxSeconds,
      ambientC: cfg.test.ambientC,
    });
    log(`    -> ${r.result} (${r.resultDetail})${r.failTime != null ? ` t=${r.failTime.toFixed(2)} sn` : ""}; bardak ${r.cup}; en yuksek yuzey ${Math.round(r.stats.maxTop)} °C (${((Date.now() - t0) / 1000).toFixed(2)} sn)`);
    chunks.push(r.samples);
    stations.push({
      index: i,
      materialId: sh.mat.id,
      name: sh.mat.name,
      short: sh.mat.short,
      category: sh.mat.category,
      mech: sh.mat.mech,
      thicknessMm: Math.round(sh.t * 1e6) / 1000,
      sizeCm: Math.round(sh.half * 2000) / 10,
      half: sh.half,
      t: sh.t,
      visual: sh.mat.visual,
      ignitionC: sh.mat.ignitionC ?? null,
      softeningC: sh.mat.softeningC ?? null,
      meltC: sh.mat.meltC ?? null,
      charC: sh.mat.charC ?? sh.mat.decompositionC ?? null,
      result: r.result,
      resultDetail: r.resultDetail,
      failTime: r.failTime,
      fallStart: r.fallStart,
      landTime: r.landTime,
      cup: r.cup,
      cupDetail: r.cupDetail,
      cupTime: r.cupTime,
      contactTime: r.contactTime,
      testEnd: r.testEnd,
      simEnd: r.simEnd,
      events: r.events,
      stats: r.stats,
      sampleOffset: offset,
      sampleCount: r.count,
      overridden: sh.overridden,
      sources: sh.mat.sources,
    });
    offset += r.count;
  }
  const all = new Float32Array(offset * STRIDE);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.length;
  }
  return { obj, sup, omat, smat, stations, all };
};

export const durabilityProducer: SimulationProducer<DurabilityConfig> = {
  id: "durability-lab",
  title: "Fizik Dayanıklılık Testleri",
  compositionId: "DurabilityLab",
  defaultConfig: DEFAULT_CONFIG,

  async produce(ctx, cfg): Promise<RunManifest> {
    const { seed, video, log } = ctx;
    const { obj, sup, omat, smat, stations, all } = solveStations(cfg, log);

    const { segments, duration } = buildSegments(stations, cfg);
    const frames = Math.ceil(duration * video.fps);
    const base = `runs/${ctx.runId}`;
    const theme = LAB_THEMES[cfg.theme];
    const summary = {
      winner: stations.filter((s) => s.result === "DAYANDI").map((s) => s.name).join(", ") || "yok",
      results: stations.map((s) => ({ material: s.name, thicknessMm: s.thicknessMm, result: s.result, detail: s.resultDetail, time: s.failTime, cup: s.cup, maxSurfaceC: Math.round(s.stats.maxTop) })),
      object: `${obj.mass} kg ${omat.name}, ${cfg.object.temperatureC} °C`,
      dropHeightCm: cfg.object.dropHeightCm,
      support: smat.name,
      maxSeconds: cfg.test.maxSeconds,
      materials: stations.length,
    };
    const run: DlRun = {
      version: 1,
      simId: "durability-lab",
      runId: ctx.runId,
      seed,
      fps: video.fps,
      width: video.width,
      height: video.height,
      durationInFrames: frames,
      brand: "HAN PHYSICS AI",
      object: { shape: obj.shape, materialId: obj.materialId, materialName: omat.name, mass: obj.mass, T0: cfg.object.temperatureC, R: Number.isFinite(obj.R) ? obj.R : 0, flatR: obj.flatR, halfWidth: obj.halfWidth, height: obj.height, size: obj.size },
      support: { type: sup.type, name: smat.name, glass: smat.glass, tint: smat.tint, innerR: sup.innerR, wall: sup.wall, height: sup.height, bottom: sup.bottom },
      dropHeight: cfg.object.dropHeightCm / 100,
      ambientC: cfg.test.ambientC,
      maxSeconds: cfg.test.maxSeconds,
      theme,
      cameraStyle: cfg.camera.style,
      spacing: Math.max(0.3, 2 * (sup.innerR + sup.wall) + 0.13, Math.max(...stations.map((s) => s.half * 2)) + 0.06),
      stations,
      segments,
      limits: MATERIAL_LIMITS,
      files: { samples: `${base}/samples.bin`, camera: `${base}/camera.bin`, audio: `${base}/audio.wav` },
      stats: summary,
    };

    mkdirSync(ctx.outDir, { recursive: true });
    log(`  kamera hesaplaniyor (${frames} kare)`);
    const camera = computeCamera(run, frames, hashSeed(seed), cfg.camera.shake);
    log("  ses sentezleniyor");
    synthesizeAudio(run, all, cfg, join(ctx.outDir, "audio.wav"));

    const write = (name: string, a: Float32Array) => writeFileSync(join(ctx.outDir, name), Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    write("samples.bin", all);
    write("camera.bin", camera);
    writeFileSync(join(ctx.outDir, "run.json"), JSON.stringify(run));

    return {
      simId: "durability-lab",
      runId: ctx.runId,
      seed,
      createdAt: new Date().toISOString(),
      video,
      durationInFrames: frames,
      files: { run: `${base}/run.json`, ...run.files },
      summary,
    };
  },
};

/** Panel icin hizli on hesap: video uretmeden sonuclari ve tahmini video suresini verir. */
export const previewDurability = (cfg: DurabilityConfig) => {
  const t0 = Date.now();
  const { obj, sup, omat, smat, stations } = solveStations(cfg);
  const { duration } = buildSegments(stations, cfg);
  return {
    object: { name: omat.name, shape: obj.shape, massKg: obj.mass, temperatureC: cfg.object.temperatureC, sizeCm: Math.round(obj.size * 1000) / 10 },
    support: { name: smat.name, innerDiameterCm: Math.round(sup.innerR * 2000) / 10 },
    durationSec: Math.round(duration * 10) / 10,
    computeMs: Date.now() - t0,
    results: stations.map((s) => ({
      name: s.name,
      short: s.short,
      thicknessMm: s.thicknessMm,
      result: s.result,
      detail: s.resultDetail,
      failTime: s.failTime,
      cup: s.cup,
      cupDetail: s.cupDetail,
      maxTopC: Math.round(s.stats.maxTop),
      overridden: s.overridden,
    })),
    limits: MATERIAL_LIMITS,
  };
};
