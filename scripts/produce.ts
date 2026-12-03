/**
 * Uretim CLI'si.
 *
 *   npm run produce -- --seed 2026-12-03
 *   npm run produce -- --seed 42 --config configs/kisa.json --concurrency 6
 *   npm run produce -- --seed 42 --no-render          (yalnizca bake)
 *   npm run produce -- --seed 42 --quality taslak|standart|yuksek
 *   npm run produce -- --seed 42 --name ozel-ad       (dosya adi = marble-race-ozel-ad)
 *   npm run produce -- --seed 42 --frames 0-299       (kare araligi)
 *   npm run produce -- --batch 5 --seed gunluk        (5 farkli video: gunluk-1..5)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { DEFAULT_VIDEO, type VideoSettings } from "../src/core/types";
import { mergeConfig } from "../src/sims/marble-race/config";
import { PRODUCERS } from "./registry";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string, def?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};

const simId = opt("sim", "marble-race")!;
const producer = PRODUCERS[simId];
if (!producer) throw new Error(`Bilinmeyen simulasyon: ${simId}. Mevcut: ${Object.keys(PRODUCERS).join(", ")}`);

const configPath = opt("config");
const fileCfg = configPath ? JSON.parse(readFileSync(resolve(configPath), "utf8")) : {};
const config = mergeConfig(producer.defaultConfig, fileCfg[simId] ?? fileCfg.sim ?? fileCfg);
const video: VideoSettings = mergeConfig(DEFAULT_VIDEO, fileCfg.video ?? {});
if (opt("duration")) video.targetDuration = Number(opt("duration"));

const baseSeed = opt("seed", new Date().toISOString().slice(0, 10))!;
const batch = Number(opt("batch", "1"));
const seeds = batch > 1 ? Array.from({ length: batch }, (_, i) => `${baseSeed}-${i + 1}`) : [baseSeed];
const quality = (opt("quality", flag("preview") ? "taslak" : "standart") ?? "standart") as "taslak" | "standart" | "yuksek";
const preview = quality === "taslak";
const concurrency = Number(opt("concurrency", String(Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))))));

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9-_]+/g, "-").replace(/-+/g, "-");

let serveUrl: string | null = null;
const getBundle = async () => {
  if (serveUrl) return serveUrl;
  console.log("Remotion paketi hazirlaniyor...");
  serveUrl = await bundle({ entryPoint: join(root, "src", "index.ts"), publicDir: join(root, "public") });
  return serveUrl;
};

for (const seed of seeds) {
  const runId = opt("name") && seeds.length === 1 ? `${simId}-${slug(opt("name")!)}` : `${simId}-${slug(seed)}`;
  const outDir = join(root, "public", "runs", runId);
  const t0 = Date.now();
  console.log(`\n=== ${producer.title} | seed "${seed}" | run ${runId}`);
  const manifest = await producer.produce({ seed, runId, outDir, video, log: (m) => console.log(m) }, config);
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  writeFileSync(join(root, "public", "runs", "latest.json"), JSON.stringify({ runId, simId }, null, 2));
  console.log(`  bake tamam (${((Date.now() - t0) / 1000).toFixed(1)} sn):`, JSON.stringify(manifest.summary));
  console.log(`  sure: ${(manifest.durationInFrames / video.fps).toFixed(2)} sn, ${manifest.durationInFrames} kare`);

  if (flag("no-render")) continue;

  const url = await getBundle();
  const inputProps = { runId };
  const composition = await selectComposition({ serveUrl: url, id: producer.compositionId, inputProps, chromiumOptions: { gl: "angle" } });
  const outFile = join(root, "out", `${runId}${preview ? "-preview" : ""}.mp4`);
  mkdirSync(dirname(outFile), { recursive: true });
  const range = opt("frames");
  const frameRange = range ? (range.split("-").map(Number) as [number, number]) : null;
  const t1 = Date.now();
  let lastLog = 0;
  await renderMedia({
    composition,
    serveUrl: url,
    codec: "h264",
    crf: quality === "taslak" ? 26 : quality === "yuksek" ? 14 : 17,
    pixelFormat: "yuv420p",
    audioCodec: "aac",
    audioBitrate: "192k",
    imageFormat: "jpeg",
    jpegQuality: quality === "taslak" ? 80 : quality === "yuksek" ? 96 : 94,
    scale: quality === "taslak" ? 0.5 : 1,
    concurrency,
    frameRange,
    inputProps,
    outputLocation: outFile,
    chromiumOptions: { gl: "angle" },
    timeoutInMilliseconds: 120000,
    x264Preset: quality === "taslak" ? "veryfast" : quality === "yuksek" ? "slow" : "medium",
    onProgress: ({ progress, renderedFrames }) => {
      const now = Date.now();
      if (now - lastLog > 10000 || progress === 1) {
        lastLog = now;
        const el = (now - t1) / 1000;
        console.log(`  render %${Math.round(progress * 100)} (${renderedFrames} kare, ${el.toFixed(0)} sn)`);
      }
    },
  });
  console.log(`  MP4 hazir: ${outFile} (${((Date.now() - t1) / 1000).toFixed(0)} sn)`);
  if (!existsSync(outFile)) throw new Error("cikti dosyasi bulunamadi");
}
