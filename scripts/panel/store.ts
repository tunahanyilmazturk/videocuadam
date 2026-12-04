/**
 * Kalici durum deposu. Kuyruk, kutuphane meta verisi, sablonlar ve ayarlar
 * panel-data/state.json dosyasinda tutulur. Panel kapansa da kaybolmaz.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { root } from "./paths";

export type QueueStatus = "queued" | "running" | "done" | "failed" | "cancelled";
export type Quality = "taslak" | "standart" | "yuksek";
export type VideoStatus = "taslak" | "hazir" | "paylasildi";

export type QueueItem = {
  id: string;
  simId: string;
  title: string;
  settings: Record<string, unknown>;
  status: QueueStatus;
  stage: string;
  progress: number;
  log: string[];
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  quality: Quality;
  runId: string;
  output?: string;
  error?: string;
  batchId?: string;
  /** render icin tahmini kalan sure (sn) */
  eta?: number;
};

export type LibraryMeta = {
  runId: string;
  simId: string;
  title: string;
  settings: Record<string, unknown>;
  createdAt: number;
  favorite: boolean;
  status: VideoStatus;
};

export type Template = {
  id: string;
  name: string;
  simId: string;
  settings: Record<string, unknown>;
  builtin?: boolean;
};

export type RenderLoad = "dusuk" | "normal" | "yuksek";

export type AppSettings = {
  parallel: number;
  /** render sirasinda bilgisayara binen yuk (Remotion isci sayisi + surec onceligi) */
  renderLoad: RenderLoad;
  /** duraklatildiginda yeni is baslatilmaz; calisan is devam eder */
  paused: boolean;
  brandName: string;
  brandSignature: string;
};

export type State = {
  queue: QueueItem[];
  library: Record<string, LibraryMeta>;
  templates: Template[];
  settings: AppSettings;
};

const DATA_DIR = join(root, "panel-data");
const FILE = join(DATA_DIR, "state.json");

const EMPTY: State = {
  queue: [],
  library: {},
  templates: [],
  settings: { parallel: 1, renderLoad: "normal", paused: false, brandName: "", brandSignature: "" },
};

export const dataPath = (...p: string[]) => join(DATA_DIR, ...p);

export const loadState = (): State => {
  mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(FILE)) return structuredClone(EMPTY);
  try {
    const raw = JSON.parse(readFileSync(FILE, "utf8")) as Partial<State>;
    return { ...structuredClone(EMPTY), ...raw, settings: { ...EMPTY.settings, ...(raw.settings ?? {}) } };
  } catch {
    // bozuk dosyayi yedekle, temiz basla
    renameSync(FILE, FILE + ".bozuk-" + Date.now());
    return structuredClone(EMPTY);
  }
};

let state = loadState();
let timer: NodeJS.Timeout | null = null;

export const getState = () => state;

/** Degisiklikleri kisa gecikmeyle diske yazar (cok sik yazmamak icin). */
export const save = () => {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    mkdirSync(dirname(FILE), { recursive: true });
    const tmp = FILE + ".tmp";
    writeFileSync(tmp, JSON.stringify(state, null, 2));
    renameSync(tmp, FILE);
  }, 250);
};
