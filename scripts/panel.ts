/**
 * Yerel kontrol paneli. Sadece 127.0.0.1 uzerinden erisilir.
 *
 *   npm run panel        -> http://localhost:4000
 *
 * Panel, scripts/produce.ts'i alt surec olarak calistirir; ilerlemeyi
 * ciktisindan okur. Ayni anda tek is calisir.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { COUNTRIES } from "../src/sims/marble-race/countries";
import { DEFAULT_CONFIG, mergeConfig, PALETTES } from "../src/sims/marble-race/config";

const root = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."));
const PORT = Number(process.env.PANEL_PORT ?? 4000);
const HOST = "127.0.0.1";
const jobsDir = join(root, "panel-jobs");
mkdirSync(jobsDir, { recursive: true });

type Job = {
  id: string;
  label: string;
  status: "running" | "done" | "error" | "cancelled";
  startedAt: number;
  endedAt?: number;
  stage: string;
  progress: number; // 0-100
  log: string[];
  outputs: string[];
  child?: ChildProcess;
};

const jobs = new Map<string, Job>();
let current: Job | null = null;

const json = (res: ServerResponse, code: number, data: unknown) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
};

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolveBody, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 64 * 1024) {
        reject(new Error("istek cok buyuk"));
        req.destroy();
      }
    });
    req.on("end", () => resolveBody(data));
    req.on("error", reject);
  });

const SEED_RE = /^[A-Za-z0-9._-]{1,40}$/;

const listVideos = () => {
  const out = join(root, "out");
  if (!existsSync(out)) return [];
  return readdirSync(out)
    .filter((f) => extname(f).toLowerCase() === ".mp4")
    .map((f) => {
      const st = statSync(join(out, f));
      return { name: f, size: st.size, mtime: st.mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
};

const listRuns = () => {
  const runs = join(root, "public", "runs");
  if (!existsSync(runs)) return [];
  return readdirSync(runs)
    .filter((d) => existsSync(join(runs, d, "manifest.json")))
    .map((d) => {
      const m = JSON.parse(readFileSync(join(runs, d, "manifest.json"), "utf8"));
      return { runId: d, seed: m.seed, summary: m.summary, durationInFrames: m.durationInFrames, createdAt: m.createdAt };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
};

const listConfigs = () => {
  const dir = join(root, "configs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json"));
};

type StartBody = {
  seeds?: string;
  duration?: number;
  palette?: string;
  marbleCount?: number;
  countries?: string[];
  preview?: boolean;
  bakeOnly?: boolean;
  configFile?: string;
};

const buildJobConfig = (b: StartBody) => {
  const cfg: Record<string, unknown> = {};
  const mr: Record<string, unknown> = {};
  if (b.palette && b.palette !== "auto") {
    if (!(b.palette in PALETTES)) throw new Error("gecersiz palet");
    mr.palette = b.palette;
  }
  if (b.marbleCount != null) {
    const n = Math.round(b.marbleCount);
    if (!(n >= 2 && n <= COUNTRIES.length)) throw new Error(`yarisci sayisi 2-${COUNTRIES.length} arasinda olmali`);
    mr.marbleCount = n;
  }
  if (b.countries?.length) {
    const valid = new Set(COUNTRIES.map((c) => c.iso2));
    if (!b.countries.every((c) => valid.has(c))) throw new Error("gecersiz ulke kodu");
    mr.countries = b.countries;
  }
  if (Object.keys(mr).length) cfg["marble-race"] = mr;
  if (b.duration != null) {
    const d = Number(b.duration);
    if (!(d >= 20 && d <= 60)) throw new Error("sure 20-60 saniye arasinda olmali");
    cfg.video = { targetDuration: d };
  }
  return cfg;
};

const startJob = (b: StartBody): Job => {
  if (current && current.status === "running") throw new Error("baska bir is calisiyor");
  const seeds = (b.seeds ?? "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
  if (seeds.length === 0) throw new Error("en az bir seed girin");
  if (seeds.length > 10) throw new Error("bir seferde en fazla 10 seed");
  for (const s of seeds) if (!SEED_RE.test(s)) throw new Error(`gecersiz seed: ${s} (harf, rakam, . _ - kullanin)`);

  const id = randomUUID().slice(0, 8);
  const cfgPath = join(jobsDir, `${id}.json`);
  let base: Record<string, unknown> = {};
  if (b.configFile) {
    const f = join(root, "configs", b.configFile);
    if (!f.startsWith(join(root, "configs")) || !existsSync(f)) throw new Error("ayar dosyasi bulunamadi");
    base = JSON.parse(readFileSync(f, "utf8"));
  }
  // hazir dosya temel alinir, paneldeki secimler onu ezer
  const cfg = mergeConfig(base, buildJobConfig(b));
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

  const args = ["node_modules/tsx/dist/cli.mjs", "scripts/produce.ts", "--seed", seeds[0], "--config", cfgPath];
  // birden fazla seed: her biri icin ayri surec calistirilir (asagida)
  if (b.preview) args.push("--preview");
  if (b.bakeOnly) args.push("--no-render");

  const job: Job = {
    id,
    label: `${seeds.join(", ")}${b.preview ? " (onizleme)" : ""}${b.bakeOnly ? " (sadece fizik)" : ""}`,
    status: "running",
    startedAt: Date.now(),
    stage: "baslatiliyor",
    progress: 0,
    log: [],
    outputs: [],
  };
  jobs.set(id, job);
  current = job;

  const runSeeds = async () => {
    for (const seed of seeds) {
      if (job.status === "cancelled") return;
      const a = [...args];
      a[a.indexOf("--seed") + 1] = seed;
      job.log.push(`== seed ${seed}`);
      const code = await new Promise<number>((done) => {
        const child = spawn(process.execPath, a, { cwd: root, windowsHide: true });
        job.child = child;
        const onLine = (chunk: Buffer) => {
          for (const line of chunk.toString("utf8").split(/\r?\n/)) {
            if (!line.trim()) continue;
            job.log.push(line);
            if (job.log.length > 2000) job.log.splice(0, 500);
            parseLine(job, line, seed);
          }
        };
        child.stdout.on("data", onLine);
        child.stderr.on("data", onLine);
        child.on("close", (c) => done(c ?? 1));
        child.on("error", (e) => {
          job.log.push(`HATA: ${e.message}`);
          done(1);
        });
      });
      if (code !== 0) {
        job.status = "error";
        job.endedAt = Date.now();
        job.stage = "hata";
        return;
      }
    }
    job.status = "done";
    job.endedAt = Date.now();
    job.stage = "tamamlandi";
    job.progress = 100;
  };
  runSeeds().catch((e) => {
    job.status = "error";
    job.endedAt = Date.now();
    job.log.push(`HATA: ${e instanceof Error ? e.message : String(e)}`);
  });
  return job;
};

const STAGES: [RegExp, string][] = [
  [/Remotion paketi/, "Remotion paketi hazırlanıyor"],
  [/deneme \d+/, "Parkur ve fizik hesaplanıyor"],
  [/kamera hesaplaniyor/, "Kamera hesaplanıyor"],
  [/ses sentezleniyor/, "Ses üretiliyor"],
  [/bake tamam/, "Fizik tamam, render başlıyor"],
  [/render %/, "Render"],
];

const parseLine = (job: Job, line: string, seed: string) => {
  for (const [re, label] of STAGES) if (re.test(line)) job.stage = label;
  const p = line.match(/render %(\d+)/);
  if (p) job.progress = Number(p[1]);
  const m = line.match(/MP4 hazir: (.+?) \(/);
  if (m) {
    const name = m[1].split(/[\\/]/).pop()!;
    job.outputs.push(name);
    job.stage = `hazır: ${seed}`;
  }
};

const serveStatic = (res: ServerResponse, file: string, type: string) => {
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  createReadStream(file).pipe(res);
};

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".mp4": "video/mp4",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
    const path = url.pathname;

    if (req.method === "GET" && path === "/") {
      return serveStatic(res, join(root, "panel", "index.html"), TYPES[".html"]);
    }

    if (req.method === "GET" && path === "/api/meta") {
      return json(res, 200, {
        palettes: Object.keys(PALETTES),
        countries: COUNTRIES.map((c) => ({ iso2: c.iso2, code: c.code, name: c.name })),
        defaults: { marbleCount: DEFAULT_CONFIG.marbleCount, duration: 34, palette: "auto" },
        configs: listConfigs(),
        videos: listVideos(),
        runs: listRuns(),
        busy: current?.status === "running",
      });
    }

    if (req.method === "POST" && path === "/api/jobs") {
      const body = JSON.parse((await readBody(req)) || "{}") as StartBody;
      const job = startJob(body);
      return json(res, 200, { id: job.id });
    }

    if (req.method === "GET" && path.startsWith("/api/jobs/")) {
      const job = jobs.get(path.split("/")[3]);
      if (!job) return json(res, 404, { error: "is bulunamadi" });
      const tail = url.searchParams.get("tail") === "1";
      return json(res, 200, {
        id: job.id,
        label: job.label,
        status: job.status,
        stage: job.stage,
        progress: job.progress,
        outputs: job.outputs,
        elapsed: Math.round(((job.endedAt ?? Date.now()) - job.startedAt) / 1000),
        log: tail ? job.log.slice(-80) : undefined,
      });
    }

    if (req.method === "POST" && path.startsWith("/api/jobs/") && path.endsWith("/cancel")) {
      const job = jobs.get(path.split("/")[3]);
      if (!job || job.status !== "running") return json(res, 404, { error: "calisan is yok" });
      job.status = "cancelled";
      job.child?.kill();
      job.endedAt = Date.now();
      job.stage = "iptal edildi";
      return json(res, 200, { ok: true });
    }

    if (req.method === "GET" && path.startsWith("/out/")) {
      const f = normalize(join(root, "out", decodeURIComponent(path.slice(5))));
      if (!f.startsWith(join(root, "out")) || !existsSync(f)) return json(res, 404, { error: "yok" });
      res.writeHead(200, { "Content-Type": TYPES[extname(f)] ?? "application/octet-stream", "Content-Length": statSync(f).size });
      return createReadStream(f).pipe(res);
    }

    json(res, 404, { error: "bulunamadi" });
  } catch (e) {
    json(res, 400, { error: e instanceof Error ? e.message : String(e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Kontrol paneli: http://localhost:${PORT}`);
  console.log("Durdurmak icin Ctrl+C");
});
