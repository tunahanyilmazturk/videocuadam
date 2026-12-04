/**
 * Uretim kuyrugu ve isci dongusu. Her is ayri bir alt surec olarak
 * scripts/produce.ts'i calistirir; arayuz bu sayede donmaz. Kuyruk diske
 * kaydedilir, panel kapanip acilinca kaldigi yerden gosterilir.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { constants as osConstants, cpus, setPriority } from "node:os";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Rng } from "../../src/core/rng";
import { DEFAULT_CONFIG, PALETTES } from "../../src/sims/marble-race/config";
import { generateTrack } from "../../src/sims/marble-race/track/generator";
import { arenaSignature } from "../../src/sims/last-ball-standing/arena";
import { DEFAULT_CONFIG as LBS_DEFAULT, type LastBallConfig } from "../../src/sims/last-ball-standing/config";
import { getState, save, dataPath, type Quality, type QueueItem, type RenderLoad } from "./store";
import { buildConfig, defaultSettings, QUALITY_LABELS, simById, slugify, validateSettings } from "./sims";
import { outDir, root } from "./paths";
import { suggestFileName } from "./library";

const children = new Map<string, ChildProcess>();

const STAGES: [RegExp, string][] = [
  [/Remotion paketi/, "Remotion paketi hazırlanıyor"],
  [/deneme \d+/, "Parkur ve fizik hesaplanıyor"],
  [/deneme \d+\/\d+: .* hesaplaniyor/, "Isı iletimi ve mekanik hesaplanıyor"],
  [/GECERSIZ/, "Geçersiz deneme atlandı, yeniden hesaplanıyor"],
  [/kamera hesaplaniyor/, "Kamera hesaplanıyor"],
  [/ses sentezleniyor/, "Ses üretiliyor"],
  [/bake tamam/, "Fizik tamam, render sırası"],
  [/render %/, "Render ediliyor"],
];

const pushLog = (item: QueueItem, line: string) => {
  item.log.push(line);
  if (item.log.length > 400) item.log.splice(0, 100);
};

const parseLine = (item: QueueItem, line: string) => {
  for (const [re, label] of STAGES) if (re.test(line)) item.stage = label;
  const p = line.match(/render %(\d+) \((\d+) kare, (\d+) sn\)/);
  if (p) {
    const pct = Number(p[1]);
    const sec = Number(p[3]);
    item.progress = pct;
    // ilk %3'te tahmin oynak oldugu icin gosterme
    item.eta = pct >= 3 && pct < 100 ? Math.round((sec * (100 - pct)) / pct) : undefined;
  } else {
    const p2 = line.match(/render %(\d+)/);
    if (p2) item.progress = Number(p2[1]);
  }
  const m = line.match(/MP4 hazir: (.+?) \(/);
  if (m) item.output = m[1].split(/[\\/]/).pop()!;
};

/** Yuk ayarina gore Remotion isci sayisi. "normal" produce.ts varsayilaniyla aynidir. */
export const concurrencyFor = (load: RenderLoad) => {
  const n = cpus().length;
  if (load === "dusuk") return Math.max(1, Math.round(n / 6));
  if (load === "yuksek") return Math.max(2, Math.min(12, n - 2));
  return Math.max(2, Math.min(8, Math.floor(n / 2)));
};

const runId = (simId: string, seed: string, id: string) => `${simId}-${slugify(seed)}-${id}`;

/** Kuyruga tek is ekler. */
export const enqueue = (simId: string, input: Record<string, unknown>, quality: Quality, batchId?: string): QueueItem => {
  const st = getState();
  const settings = validateSettings(simId, input, { requireSeed: true });
  const seed = String(settings.seed);
  const id = randomUUID().slice(0, 8);
  const item: QueueItem = {
    id,
    simId,
    title: `${simById(simId).title} · ${seed}`,
    settings,
    status: "queued",
    stage: "Sırada",
    progress: 0,
    log: [],
    createdAt: Date.now(),
    quality,
    runId: runId(simId, seed, id),
    batchId,
  };
  st.queue.push(item);
  save();
  return item;
};

export const findItem = (id: string) => getState().queue.find((q) => q.id === id);

export const cancelItem = (id: string) => {
  const item = findItem(id);
  if (!item) throw new Error("Üretim bulunamadı.");
  if (item.status === "queued") {
    item.status = "cancelled";
    item.stage = "İptal edildi";
    item.endedAt = Date.now();
  } else if (item.status === "running") {
    children.get(id)?.kill();
    item.status = "cancelled";
    item.stage = "İptal edildi";
    item.endedAt = Date.now();
  } else {
    throw new Error("Bu üretim zaten bitmiş.");
  }
  save();
};

export const retryItem = (id: string) => {
  const item = findItem(id);
  if (!item) throw new Error("Üretim bulunamadı.");
  if (item.status !== "failed" && item.status !== "cancelled") throw new Error("Yalnızca başarısız veya iptal edilmiş üretimler yeniden denenebilir.");
  Object.assign(item, { status: "queued", stage: "Sırada", progress: 0, log: [], error: undefined, output: undefined, startedAt: undefined, endedAt: undefined });
  save();
};

export const removeItem = (id: string) => {
  const st = getState();
  const item = findItem(id);
  if (!item) throw new Error("Üretim bulunamadı.");
  if (item.status === "running") throw new Error("Çalışan üretim kaldırılamaz. Önce iptal edin.");
  st.queue = st.queue.filter((q) => q.id !== id);
  save();
};

/** Bekleyen bir isi yukari (-1) veya asagi (+1) tasir. */
export const moveItem = (id: string, dir: -1 | 1) => {
  const st = getState();
  const idx = st.queue.findIndex((q) => q.id === id);
  if (idx < 0 || st.queue[idx].status !== "queued") throw new Error("Yalnızca bekleyen üretimler taşınabilir.");
  let j = idx + dir;
  while (j >= 0 && j < st.queue.length && st.queue[j].status !== "queued") j += dir;
  if (j < 0 || j >= st.queue.length) return;
  [st.queue[idx], st.queue[j]] = [st.queue[j], st.queue[idx]];
  save();
};

export const clearFinished = () => {
  const st = getState();
  st.queue = st.queue.filter((q) => q.status === "queued" || q.status === "running");
  save();
};

/** Ayni parkur dizilimi tekrar etmesin diye seed'i secer. */
const planSig = (seed: string, lengthScale: number) => {
  const cfg = { ...DEFAULT_CONFIG, track: { ...DEFAULT_CONFIG.track, lengthScale } };
  const g = generateTrack(seed, cfg, PALETTES.candy, 0, lengthScale * 0.78);
  return g.plan.join(",");
};

export type BatchRules = {
  count: number;
  base: string;
  marbleMin: number;
  marbleMax: number;
  durationMin: number;
  durationMax: number;
  paletteRotate: boolean;
  lengthVary: boolean;
};

/** Arena imzasi: ayni bosluk/buz/kol dizilimi tekrar uretilmesin. */
const arenaSig = (seed: string, s: Record<string, unknown>) => {
  const cfg: LastBallConfig = {
    ...LBS_DEFAULT,
    difficulty: (s.difficulty as LastBallConfig["difficulty"]) ?? LBS_DEFAULT.difficulty,
    arenaSize: (s.arenaSize as LastBallConfig["arenaSize"]) ?? LBS_DEFAULT.arenaSize,
    obstacles: { arms: s.arms !== false, hammers: s.hammers !== false, ice: s.ice !== false, tilt: s.tilt !== false, holes: s.holes !== false },
  };
  return `${cfg.difficulty}|${arenaSignature(seed, cfg)}`;
};

/** Hayatta Kalma Arenasi icin toplu uretim: farkli seed, sure, tema ve zorluk. */
const enqueueArenaBatch = (simId: string, rules: BatchRules, quality: Quality) => {
  const batchId = randomUUID().slice(0, 6);
  const themes = ["antrasit", "celik", "bakir"];
  const diffs = ["kolay", "orta", "zor"];
  const seen = new Set(getState().queue.filter((q) => q.simId === simId && q.status !== "cancelled" && q.status !== "failed").map((q) => arenaSig(String(q.settings.seed), q.settings)));
  const created: QueueItem[] = [];
  let skipped = 0;
  for (let i = 0; i < rules.count; i++) {
    const rng = new Rng(`${rules.base}|batch|${batchId}|${i}`);
    let made = false;
    for (let attempt = 0; attempt < 6 && !made; attempt++) {
      const seed = `${rules.base}-${i + 1}${attempt ? `-r${attempt}` : ""}`;
      const s = defaultSettings(simId);
      Object.assign(s, {
        seed,
        duration: rng.int(rules.durationMin, rules.durationMax),
        theme: rules.paletteRotate ? themes[i % themes.length] : s.theme,
        difficulty: rules.lengthVary ? rng.pick(diffs) : s.difficulty,
      });
      const sig = arenaSig(seed, s);
      if (seen.has(sig)) continue;
      seen.add(sig);
      created.push(enqueue(simId, s, quality, batchId));
      made = true;
    }
    if (!made) skipped++;
  }
  return { batchId, created: created.length, skipped };
};

/** Toplu uretim: farkli seed, yarisci, palet, sure ve parkur uzunlugu. */
/**
 * Dayaniklilik testi icin toplu uretim. Sonuclar seed'den bagimsiz oldugundan
 * cesitlilik tema ve kamera ile saglanir; fizik ayarlari formdaki gibi kalir.
 */
const enqueueDurabilityBatch = (simId: string, rules: BatchRules, quality: Quality, base: Record<string, unknown>) => {
  const batchId = randomUUID().slice(0, 6);
  const themes = ["karanlik", "grafit", "bakir"];
  const created: QueueItem[] = [];
  for (let i = 0; i < rules.count; i++) {
    const s: Record<string, unknown> = { ...defaultSettings(simId), ...base, seed: `${rules.base}-${i + 1}` };
    if (rules.paletteRotate) s.theme = themes[i % themes.length];
    if (rules.lengthVary) s.cameraStyle = i % 4 === 3 ? "sabit" : "sinematik";
    created.push(enqueue(simId, s, quality, batchId));
  }
  return { batchId, created: created.length, skipped: 0 };
};

export const enqueueBatch = (simId: string, rules: BatchRules, quality: Quality, base: Record<string, unknown> = {}) => {
  if (simId === "last-ball-standing") return enqueueArenaBatch(simId, rules, quality);
  if (simId === "durability-lab") return enqueueDurabilityBatch(simId, rules, quality, base);
  const batchId = randomUUID().slice(0, 6);
  const palettes = ["candy", "midnight", "sunset", "arctic"];
  const seen = new Set(getState().queue.filter((q) => q.simId === "marble-race" && q.status !== "cancelled" && q.status !== "failed").map((q) => planSig(String(q.settings.seed), Number(q.settings.lengthScale ?? 1))));
  const created: QueueItem[] = [];
  let skipped = 0;
  for (let i = 0; i < rules.count; i++) {
    const rng = new Rng(`${rules.base}|batch|${batchId}|${i}`);
    let made = false;
    for (let attempt = 0; attempt < 6 && !made; attempt++) {
      const seed = `${rules.base}-${i + 1}${attempt ? `-r${attempt}` : ""}`;
      const lengthScale = rules.lengthVary ? Math.round(rng.range(0.85, 1.2) * 20) / 20 : 1;
      const sig = planSig(seed, lengthScale);
      if (seen.has(sig)) continue;
      seen.add(sig);
      const s = defaultSettings(simId);
      Object.assign(s, {
        seed,
        marbleCount: rng.int(rules.marbleMin, rules.marbleMax),
        duration: rng.int(rules.durationMin, rules.durationMax),
        palette: rules.paletteRotate ? palettes[i % palettes.length] : "auto",
        lengthScale,
      });
      created.push(enqueue(simId, s, quality, batchId));
      made = true;
    }
    if (!made) skipped++;
  }
  return { batchId, created: created.length, skipped };
};

// ---------------------------------------------------------------- isci dongusu

const startItem = (item: QueueItem) => {
  const cfgDir = dataPath("jobs");
  mkdirSync(cfgDir, { recursive: true });
  const cfgPath = join(cfgDir, `${item.id}.json`);
  writeFileSync(cfgPath, JSON.stringify(buildConfig(item.simId, item.settings), null, 2));

  const name = `${slugify(String(item.settings.seed))}-${item.id}`;
  const args = [
    "node_modules/tsx/dist/cli.mjs",
    "scripts/produce.ts",
    "--sim",
    item.simId,
    "--seed",
    String(item.settings.seed),
    "--config",
    cfgPath,
    "--name",
    name,
    "--quality",
    item.quality,
    "--concurrency",
    String(concurrencyFor(getState().settings.renderLoad)),
  ];

  item.status = "running";
  item.stage = "Başlatılıyor";
  item.startedAt = Date.now();
  item.progress = 0;
  pushLog(item, `Kalite: ${QUALITY_LABELS[item.quality]}`);

  const load = getState().settings.renderLoad;
  pushLog(item, `Bilgisayar yükü: ${load} (${concurrencyFor(load)} işçi)`);
  const child = spawn(process.execPath, args, { cwd: root, windowsHide: true });
  children.set(item.id, child);
  // dusuk/normal: surec onceligini dusur; Chrome ve ffmpeg bu onceligi devralir,
  // boylece render surerken bilgisayar kullanilabilir kalir
  if (load !== "yuksek" && child.pid) {
    try {
      setPriority(child.pid, osConstants.priority.PRIORITY_BELOW_NORMAL);
    } catch {}
  }
  const onData = (chunk: Buffer) => {
    for (const line of chunk.toString("utf8").split(/\r?\n/)) {
      if (!line.trim()) continue;
      pushLog(item, line);
      parseLine(item, line);
    }
    save();
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("error", (e) => {
    pushLog(item, `HATA: ${e.message}`);
  });
  child.on("close", (code) => {
    children.delete(item.id);
    item.endedAt = Date.now();
    if (item.status === "cancelled") {
      save();
      return;
    }
    item.eta = undefined;
    if (code === 0 && item.output) {
      item.status = "done";
      item.stage = "Tamamlandı";
      item.progress = 100;
      recordLibrary(item);
    } else {
      item.status = "failed";
      item.stage = "Başarısız";
      const errLines = item.log.filter((l) => /HATA|Error|hata/i.test(l));
      item.error = errLines.length ? errLines[errLines.length - 1] : `Süreç ${code} koduyla kapandı.`;
    }
    save();
  });
};

const recordLibrary = (item: QueueItem) => {
  const st = getState();
  if (!item.output) return;
  // anlamli dosya adi: "16 Ülke Yarışı - Fas kazandı.mp4" (taslak kalite adini korur)
  if (!item.output.endsWith("-preview.mp4")) {
    try {
      const next = suggestFileName(item.simId, item.runId ?? item.output.replace(/\.mp4$/, ""));
      if (next !== item.output && !existsSync(join(outDir, next))) {
        renameSync(join(outDir, item.output), join(outDir, next));
        pushLog(item, `Dosya adı: ${next}`);
        item.output = next;
      }
    } catch {
      /* ad degistirilemezse eski adla devam */
    }
  }
  st.library[item.output] = {
    runId: item.runId,
    simId: item.simId,
    title: item.title,
    settings: item.settings,
    createdAt: item.endedAt ?? Date.now(),
    favorite: false,
    status: "taslak",
  };
};

export const tick = () => {
  const st = getState();
  if (st.settings.paused) return;
  const running = st.queue.filter((q) => q.status === "running").length;
  let slots = Math.max(1, st.settings.parallel) - running;
  for (const item of st.queue) {
    if (slots <= 0) break;
    if (item.status === "queued") {
      startItem(item);
      slots--;
    }
  }
};

/** Panel acilirken: yarida kalan isleri basarisiz olarak isaretle. */
export const recoverOnStart = () => {
  for (const item of getState().queue) {
    if (item.status === "running") {
      item.status = "failed";
      item.stage = "Başarısız";
      item.error = "Panel kapanmadan önce üretim yarıda kaldı. Yeniden dene ile tekrar başlatabilirsin.";
      item.endedAt = Date.now();
    }
  }
  save();
};

export const stopAll = () => {
  for (const [, c] of children) c.kill();
};
