/**
 * Physics Video Studio — yerel kontrol paneli.
 *
 *   npm run panel        ->  http://localhost:4000
 *
 * Yalnizca 127.0.0.1 uzerinden erisilir. Is kuyrugu (scripts/panel/queue.ts),
 * kutuphane (library.ts) ve kalici durum (store.ts) ayri moduller.
 */
import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, readdirSync, statSync, statfsSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { cpus, freemem, totalmem, platform, release, uptime } from "node:os";
import { extname, join, normalize } from "node:path";
import { getState, save, type Quality, type Template, type VideoStatus } from "./store";
import { coversDir, outDir, root, runsDir } from "./paths";
import {
  cancelItem,
  clearFinished,
  enqueue,
  enqueueBatch,
  moveItem,
  recoverOnStart,
  removeItem,
  retryItem,
  stopAll,
  tick,
  type BatchRules,
} from "./queue";
import { deleteVideo, listLibrary, makeCover, revealVideo, socialText, updateVideo } from "./library";
import { defaultSettings, QUALITY_LABELS, SIMS, simById, validateSettings, COUNTRY_COUNT } from "./sims";
import { PALETTES } from "../../src/sims/marble-race/config";
import { SHEET_MATERIALS } from "../../src/sims/durability-lab/materials";
import { previewDurability } from "../../src/sims/durability-lab/producer";
import type { DurabilityConfig } from "../../src/sims/durability-lab/config";
import { buildConfig } from "./sims";
import { concurrencyFor } from "./queue";
import { COUNTRIES } from "../../src/sims/marble-race/countries";

const PORT = Number(process.env.PANEL_PORT ?? 4000);
const HOST = "127.0.0.1";

// ---------------------------------------------------------------- sistem ölçümü
let cpuPercent: number | null = null;
let lastCpu = cpus().map((c) => c.times);
setInterval(() => {
  const now = cpus().map((c) => c.times);
  let idle = 0;
  let total = 0;
  now.forEach((t, i) => {
    const p = lastCpu[i];
    const dIdle = t.idle - p.idle;
    const dTotal = Object.values(t).reduce((a, b) => a + b, 0) - Object.values(p).reduce((a, b) => a + b, 0);
    idle += dIdle;
    total += dTotal;
  });
  lastCpu = now;
  if (total > 0) cpuPercent = Math.round((1 - idle / total) * 100);
}, 2000).unref();

const systemSnapshot = () => {
  let disk: { totalGB: number; freeGB: number; percentUsed: number } | null = null;
  try {
    const s = statfsSync(root);
    const total = s.blocks * s.bsize;
    const free = s.bavail * s.bsize;
    disk = { totalGB: +(total / 1e9).toFixed(1), freeGB: +(free / 1e9).toFixed(1), percentUsed: Math.round((1 - free / total) * 100) };
  } catch {
    disk = null;
  }
  const memTotal = totalmem();
  const memFree = freemem();
  return {
    cpu: { cores: cpus().length, model: cpus()[0]?.model?.trim() ?? "bilinmiyor", percent: cpuPercent },
    ram: { totalGB: +(memTotal / 1e9).toFixed(1), usedGB: +((memTotal - memFree) / 1e9).toFixed(1), percentUsed: Math.round(((memTotal - memFree) / memTotal) * 100) },
    disk,
    gpu: null as null | string,
    os: `${platform()} ${release()}`,
    uptimeHours: +(uptime() / 3600).toFixed(1),
  };
};

const ffmpegAvailable = () => {
  try {
    return spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status === 0;
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------- yardımcılar
const json = (res: ServerResponse, code: number, data: unknown) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
};

const readBody = (req: IncomingMessage) =>
  new Promise<Record<string, unknown>>((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 256 * 1024) {
        reject(new Error("İstek çok büyük."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(data ? (JSON.parse(data) as Record<string, unknown>) : {});
      } catch {
        reject(new Error("Geçersiz istek biçimi."));
      }
    });
    req.on("error", reject);
  });

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".mp4": "video/mp4",
  ".jpg": "image/jpeg",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

const serveFile = (res: ServerResponse, file: string) => {
  if (!existsSync(file)) return json(res, 404, { error: "Bulunamadı." });
  const st = statSync(file);
  res.writeHead(200, { "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "Content-Length": st.size, "Cache-Control": "no-cache" });
  createReadStream(file).pipe(res);
};

const builtinTemplates: Template[] = [
  {
    id: "builtin-neon-arena",
    name: "Neon Arena",
    simId: "marble-race",
    builtin: true,
    settings: { ...defaultSettings("marble-race"), palette: "midnight", duration: 30, marbleCount: 16 },
  },
  {
    id: "builtin-minimal-studio",
    name: "Minimal Studio",
    simId: "marble-race",
    builtin: true,
    settings: { ...defaultSettings("marble-race"), palette: "arctic", duration: 30, shake: false },
  },
  {
    id: "builtin-gercekci-fizik",
    name: "Gerçekçi Fizik",
    simId: "marble-race",
    builtin: true,
    settings: { ...defaultSettings("marble-race"), gravity: 9.81, duration: 40 },
  },
  {
    id: "builtin-renkli-dunya",
    name: "Renkli Dünya",
    simId: "marble-race",
    builtin: true,
    settings: { ...defaultSettings("marble-race"), palette: "candy", marbleCount: 20 },
  },
  {
    id: "builtin-karanlik-lab",
    name: "Karanlık Laboratuvar",
    simId: "marble-race",
    builtin: true,
    settings: { ...defaultSettings("marble-race"), palette: "midnight", musicVolume: 0.2, marbleCount: 12, duration: 28 },
  },
  {
    id: "builtin-arena-klasik",
    name: "Arena · 96 Top Klasik",
    simId: "last-ball-standing",
    builtin: true,
    settings: { ...defaultSettings("last-ball-standing") },
  },
  {
    id: "builtin-arena-bakir-zor",
    name: "Arena · Bakır Zor Mod",
    simId: "last-ball-standing",
    builtin: true,
    settings: { ...defaultSettings("last-ball-standing"), theme: "bakir", difficulty: "zor", duration: 32 },
  },
  {
    id: "builtin-arena-pastel",
    name: "Arena · Pastel 5 Takım",
    simId: "last-ball-standing",
    builtin: true,
    settings: { ...defaultSettings("last-ball-standing"), colorSet: "pastel", teams: 5, ballCount: 100, theme: "celik", difficulty: "kolay" },
  },
  {
    id: "builtin-dayaniklilik-klasik",
    name: "Dayanıklılık · 10 kg 1000 °C demir top vs 6 malzeme",
    simId: "durability-lab",
    builtin: true,
    settings: { ...defaultSettings("durability-lab") },
  },
  {
    id: "builtin-dayaniklilik-celik-kup",
    name: "Dayanıklılık · 5 kg 800 °C çelik küp, 4 malzeme",
    simId: "durability-lab",
    builtin: true,
    settings: { ...defaultSettings("durability-lab"), objShape: "kup", objMaterial: "celik", massKg: 5, temperatureC: 800, materialCount: 4, theme: "grafit" },
  },
];

const allTemplates = () => [...builtinTemplates, ...getState().templates];

const itemView = (q: ReturnType<typeof getState>["queue"][number], full: boolean) => {
  const elapsed = Math.round(((q.endedAt ?? Date.now()) - (q.startedAt ?? q.createdAt)) / 1000);
  return {
    id: q.id,
    simId: q.simId,
    title: q.title,
    status: q.status,
    stage: q.stage,
    progress: q.status === "done" ? 100 : q.progress,
    quality: q.quality,
    qualityLabel: QUALITY_LABELS[q.quality],
    settings: q.settings,
    createdAt: q.createdAt,
    startedAt: q.startedAt ?? null,
    endedAt: q.endedAt ?? null,
    elapsed: q.startedAt ? elapsed : 0,
    output: q.output ?? null,
    error: q.error ?? null,
    eta: q.status === "running" ? (q.eta ?? null) : null,
    batchId: q.batchId ?? null,
    log: full ? q.log.slice(-120) : undefined,
  };
};

// ---------------------------------------------------------------- yönlendirme
const route = async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
  const path = url.pathname;
  const method = req.method ?? "GET";
  const st = getState();

  if (method === "GET" && (path === "/" || path === "/index.html")) return serveFile(res, join(root, "panel", "index.html"));
  if (method === "GET" && (path === "/app.js" || path === "/app.css")) return serveFile(res, join(root, "panel", path.slice(1)));
  // yazi tipleri: projede zaten kurulu @fontsource paketleri (internet gerekmez)
  if (method === "GET" && path.startsWith("/fonts/")) {
    const fontRoot = join(root, "node_modules", "@fontsource");
    const f = normalize(join(fontRoot, decodeURIComponent(path.slice(7))));
    if (!f.startsWith(fontRoot) || !/\.(css|woff2?)$/.test(f)) return json(res, 403, { error: "Erişim reddedildi." });
    return serveFile(res, f);
  }

  if (method === "GET" && path === "/api/bootstrap") {
    return json(res, 200, {
      version: "2.0",
      sims: SIMS.map((s) => ({ id: s.id, title: s.title, status: s.status, description: s.description, note: s.note ?? null, fields: s.fields })),
      qualities: Object.entries(QUALITY_LABELS).map(([value, label]) => ({ value, label })),
      palettes: Object.keys(PALETTES),
      paletteSwatches: Object.fromEntries(Object.entries(PALETTES).map(([k, p]) => [k, p.track.slice(0, 4)])),
      countries: COUNTRIES.map((c) => ({ iso2: c.iso2, code: c.code, name: c.name })),
      countryCount: COUNTRY_COUNT,
      ffmpeg: ffmpegAvailable(),
      settings: st.settings,
      labMaterials: Object.fromEntries(
        Object.entries(SHEET_MATERIALS).map(([k, m]) => [k, { name: m.name, defaultThicknessMm: m.defaultThicknessMm, category: m.category, mech: m.mech, sources: m.sources.length }]),
      ),
      loads: (["dusuk", "normal", "yuksek"] as const).map((k) => ({ value: k, workers: concurrencyFor(k) })),
    });
  }

  if (method === "POST" && path === "/api/preview") {
    const b = await readBody(req);
    const simId = String(b.simId ?? "");
    if (simId !== "durability-lab") throw new Error("Hızlı ön hesap yalnızca Fizik Dayanıklılık Testleri için var.");
    const settings = validateSettings(simId, (b.settings as Record<string, unknown>) ?? {}, { requireSeed: false });
    const cfg = buildConfig(simId, settings)["durability-lab"] as DurabilityConfig;
    return json(res, 200, previewDurability(cfg));
  }

  if (method === "GET" && path === "/api/overview") {
    const lib = listLibrary();
    const today = new Date().toDateString();
    const q = st.queue;
    return json(res, 200, {
      totals: {
        videos: lib.length,
        favorites: lib.filter((v) => v.favorite).length,
        today: lib.filter((v) => new Date(v.createdAt).toDateString() === today).length,
        queued: q.filter((x) => x.status === "queued").length,
        running: q.filter((x) => x.status === "running").length,
        failed: q.filter((x) => x.status === "failed").length,
      },
      recent: lib.slice(0, 6),
      running: q.filter((x) => x.status === "running").map((x) => itemView(x, false)),
      system: systemSnapshot(),
    });
  }

  if (method === "GET" && path === "/api/system") return json(res, 200, systemSnapshot());

  if (method === "GET" && path === "/api/templates") return json(res, 200, { templates: allTemplates() });

  if (method === "POST" && path === "/api/templates") {
    const b = await readBody(req);
    const simId = String(b.simId ?? "marble-race");
    const name = String(b.name ?? "").trim();
    if (!name || name.length > 40) throw new Error("Şablon adı 1–40 karakter olmalı.");
    const settings = validateSettings(simId, (b.settings as Record<string, unknown>) ?? {}, { requireSeed: false });
    delete settings.seed;
    const t: Template = { id: `t-${Date.now().toString(36)}`, name, simId, settings };
    st.templates.push(t);
    save();
    return json(res, 200, { template: t });
  }

  if (method === "DELETE" && path.startsWith("/api/templates/")) {
    const id = path.split("/")[3];
    st.templates = st.templates.filter((t) => t.id !== id);
    save();
    return json(res, 200, { ok: true });
  }

  if (method === "GET" && path === "/api/queue") {
    return json(res, 200, { items: st.queue.map((q) => itemView(q, false)), parallel: st.settings.parallel, paused: st.settings.paused, renderLoad: st.settings.renderLoad });
  }

  if (method === "GET" && path.startsWith("/api/queue/") && path.split("/").length === 4) {
    const item = st.queue.find((q) => q.id === path.split("/")[3]);
    if (!item) return json(res, 404, { error: "Üretim bulunamadı." });
    return json(res, 200, { item: itemView(item, true) });
  }

  if (method === "POST" && path === "/api/queue") {
    const b = await readBody(req);
    const simId = String(b.simId ?? "marble-race");
    simById(simId);
    const quality = (String(b.quality ?? "standart") as Quality);
    if (!["taslak", "standart", "yuksek"].includes(quality)) throw new Error("Geçersiz kalite.");
    const item = enqueue(simId, (b.settings as Record<string, unknown>) ?? {}, quality);
    return json(res, 200, { item: itemView(item, false) });
  }

  if (method === "POST" && path === "/api/queue/batch") {
    const b = await readBody(req);
    const simId = String(b.simId ?? "marble-race");
    simById(simId);
    const rules = b.rules as BatchRules;
    if (!rules) throw new Error("Toplu üretim kuralları eksik.");
    const count = Math.round(Number(rules.count));
    if (!(count >= 1 && count <= 50)) throw new Error("Toplu üretimde 1–50 video seçilebilir.");
    if (!/^[A-Za-z0-9._-]{1,30}$/.test(String(rules.base ?? ""))) throw new Error("Toplu üretim için temel seed harf, rakam, nokta, alt çizgi ve tire içermeli.");
    if (!(rules.marbleMin >= 2 && rules.marbleMax <= 40 && rules.marbleMin <= rules.marbleMax)) throw new Error("Yarışçı aralığı 2–40 olmalı.");
    if (!(rules.durationMin >= 25 && rules.durationMax <= 45 && rules.durationMin <= rules.durationMax)) throw new Error("Süre aralığı 25–45 sn olmalı.");
    const quality = String(b.quality ?? "standart") as Quality;
    const base = b.settings && typeof b.settings === "object" ? (b.settings as Record<string, unknown>) : {};
    const result = enqueueBatch(simId, { ...rules, count }, quality, base);
    return json(res, 200, result);
  }

  const qAction = path.match(/^\/api\/queue\/([^/]+)\/(cancel|retry|up|down)$/);
  if (method === "POST" && qAction) {
    const [, id, act] = qAction;
    if (act === "cancel") cancelItem(id);
    if (act === "retry") retryItem(id);
    if (act === "up") moveItem(id, -1);
    if (act === "down") moveItem(id, 1);
    return json(res, 200, { ok: true });
  }

  if (method === "DELETE" && path.startsWith("/api/queue/") && path.split("/").length === 4) {
    removeItem(path.split("/")[3]);
    return json(res, 200, { ok: true });
  }

  if (method === "POST" && path === "/api/queue/clear-finished") {
    clearFinished();
    return json(res, 200, { ok: true });
  }

  if (method === "GET" && path === "/api/library") return json(res, 200, { videos: listLibrary() });
  // otomatik adli (bosluksuz, kisa-cizgili) dosyalari anlamli adlara cevir
  if (method === "POST" && path === "/api/library-autoname") {
    const b = (await readBody(req)) as { files?: string[] };
    const wanted = new Set(Array.isArray(b.files) ? b.files : []);
    const done: { from: string; to: string }[] = [];
    for (const v of listLibrary()) {
      if (!wanted.has(v.file) || v.suggestedName === v.name) continue;
      try {
        const to = updateVideo(v.file, { name: v.suggestedName });
        done.push({ from: v.file, to });
      } catch {
        /* cakisma vb.: atla */
      }
    }
    return json(res, 200, { renamed: done });
  }

  const vMatch = path.match(/^\/api\/library\/([^/]+)(?:\/(cover|reveal|social))?$/);
  if (vMatch) {
    const file = decodeURIComponent(vMatch[1]);
    const action = vMatch[2];
    if (method === "PATCH" && !action) {
      const b = await readBody(req);
      const patch: { name?: string; favorite?: boolean; status?: VideoStatus } = {};
      if (typeof b.name === "string") patch.name = b.name;
      if (typeof b.favorite === "boolean") patch.favorite = b.favorite;
      if (typeof b.status === "string") {
        if (!["taslak", "hazir", "paylasildi"].includes(b.status)) throw new Error("Geçersiz durum.");
        patch.status = b.status as VideoStatus;
      }
      const name = updateVideo(file, patch);
      return json(res, 200, { file: name });
    }
    if (method === "DELETE" && !action) {
      deleteVideo(file);
      return json(res, 200, { ok: true });
    }
    if (method === "POST" && action === "reveal") {
      revealVideo(file);
      return json(res, 200, { ok: true });
    }
    if (method === "POST" && action === "cover") {
      const cover = await makeCover(file);
      return json(res, 200, { cover });
    }
    if (method === "GET" && action === "social") {
      return json(res, 200, socialText(file));
    }
  }

  if (method === "GET" && path === "/api/settings") return json(res, 200, { settings: st.settings });

  if (method === "PUT" && path === "/api/settings") {
    const b = await readBody(req);
    const parallel = Math.round(Number(b.parallel ?? st.settings.parallel));
    if (!(parallel >= 1 && parallel <= 3)) throw new Error("Eş zamanlı üretim 1–3 arasında olmalı.");
    st.settings.parallel = parallel;
    if (b.renderLoad !== undefined) {
      if (!["dusuk", "normal", "yuksek"].includes(String(b.renderLoad))) throw new Error("Geçersiz bilgisayar yükü.");
      st.settings.renderLoad = String(b.renderLoad) as typeof st.settings.renderLoad;
    }
    if (typeof b.paused === "boolean") st.settings.paused = b.paused;
    if (typeof b.brandName === "string") st.settings.brandName = b.brandName.slice(0, 40);
    if (typeof b.brandSignature === "string") st.settings.brandSignature = b.brandSignature.slice(0, 200);
    save();
    return json(res, 200, { settings: st.settings });
  }

  // statik medya
  if (method === "GET" && path.startsWith("/out/")) {
    const f = normalize(join(outDir, decodeURIComponent(path.slice(5))));
    if (!f.startsWith(outDir)) return json(res, 403, { error: "Erişim reddedildi." });
    return serveFile(res, f);
  }
  if (method === "GET" && /^\/flags\/[a-z]{2}\.svg$/.test(path)) {
    return serveFile(res, join(root, "public", "flags", path.slice(7)));
  }
  if (method === "GET" && path.startsWith("/covers/")) {
    const f = normalize(join(coversDir, decodeURIComponent(path.slice(8))));
    if (!f.startsWith(coversDir)) return json(res, 403, { error: "Erişim reddedildi." });
    return serveFile(res, f);
  }

  if (method === "GET" && path === "/api/runs") {
    const dirs = existsSync(runsDir) ? readdirSync(runsDir).filter((d) => existsSync(join(runsDir, d, "manifest.json"))) : [];
    return json(res, 200, { count: dirs.length });
  }

  json(res, 404, { error: "Bulunamadı." });
};

const server = createServer((req, res) => {
  route(req, res).catch((e) => {
    json(res, 400, { error: e instanceof Error ? e.message : String(e) });
  });
});

// ---------------------------------------------------------------- başlangıç
recoverOnStart();
setInterval(() => tick(), 1000).unref();

server.listen(PORT, HOST, () => {
  console.log(`Physics Video Studio: http://localhost:${PORT}`);
  console.log("Durdurmak için Ctrl+C");
});

const shutdown = () => {
  stopAll();
  save();
  setTimeout(() => process.exit(0), 300);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
