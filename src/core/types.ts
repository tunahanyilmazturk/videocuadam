/**
 * Motorun genisletme sozlesmesi.
 *
 * Her simulasyon turu (marble race, domino, eleme yarisi, spiral kule ...) iki
 * parcadan olusur:
 *   1. Node tarafi  (SimulationProducer): seed + config -> parkur uretimi ->
 *      Rapier ile fizik "bake" -> ses sentezi -> public/runs/<runId>/ altina
 *      deterministik veri dosyalari.
 *   2. Render tarafi (Remotion kompozisyonu): bu dosyalari okuyup her kareyi
 *      saf bir fonksiyon olarak cizer. Render sirasinda fizik HESAPLANMAZ;
 *      bu sayede paralel ve tekrarlanabilir render garanti edilir.
 */

export type VideoSettings = {
  width: number;
  height: number;
  fps: number;
  /** hedef video suresi araligi (saniye) */
  minDuration: number;
  maxDuration: number;
  /** ideal sure: parkur uzunlugu buna gore ayarlanir */
  targetDuration: number;
};

export const DEFAULT_VIDEO: VideoSettings = {
  width: 1080,
  height: 1920,
  fps: 60,
  minDuration: 25,
  maxDuration: 45,
  targetDuration: 34,
};

export type RunManifest = {
  simId: string;
  runId: string;
  seed: string;
  createdAt: string;
  video: VideoSettings;
  durationInFrames: number;
  /** public/ klasorune gore dosya yollari */
  files: Record<string, string>;
  summary: Record<string, unknown>;
};

export type ProduceContext = {
  seed: string;
  runId: string;
  /** mutlak yol: public/runs/<runId> */
  outDir: string;
  video: VideoSettings;
  log: (msg: string) => void;
};

export interface SimulationProducer<Config = unknown> {
  id: string;
  title: string;
  /** Remotion kompozisyon id'si */
  compositionId: string;
  defaultConfig: Config;
  produce(ctx: ProduceContext, config: Config): Promise<RunManifest>;
}
