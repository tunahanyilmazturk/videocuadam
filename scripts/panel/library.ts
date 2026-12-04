/**
 * Video kutuphanesi: out/ klasorunu tarar, meta veriyi birlestirir ve
 * dosya islemlerini (yeniden adlandirma, silme, kapak, sosyal metin) yapar.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { getState, save, type VideoStatus } from "./store";
import { coversDir, outDir, runsDir } from "./paths";
import { QUALITY_LABELS, SIMS } from "./sims";
import { COUNTRIES } from "../../src/sims/marble-race/countries";
import { WORLD_NAMES } from "../../src/sims/marble-race/config";

type Manifest = {
  durationInFrames: number;
  video: { fps: number; width: number; height: number };
  summary: Record<string, unknown> & { winner?: string; podium?: { country: string; time: number }[]; segments?: string[]; leadChanges?: number; trackLength?: number };
  seed: string;
};

const readManifest = (runId: string): Manifest | null => {
  const p = join(runsDir, runId, "manifest.json");
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as Manifest;
};

const runIdFromFile = (file: string) => file.replace(/\.mp4$/, "").replace(/-preview$/, "");
const simFromFile = (file: string) =>
  file.startsWith("last-ball-standing-") ? "last-ball-standing" : file.startsWith("durability-lab-") ? "durability-lab" : "marble-race";

const coverFor = (file: string) => {
  const p = join(coversDir, file.replace(/\.mp4$/, ".jpg"));
  return existsSync(p) ? `/covers/${encodeURIComponent(file.replace(/\.mp4$/, ".jpg"))}` : null;
};

type RunLite = { countries?: { iso2: string; name: string; tr?: string }[]; winner?: number; style?: string; world?: string };
const runCache = new Map<string, { mtime: number; run: RunLite | null }>();
const readRunLite = (runId: string): RunLite | null => {
  const p = join(runsDir, runId, "run.json");
  if (!existsSync(p)) return null;
  const mtime = statSync(p).mtimeMs;
  const hit = runCache.get(runId);
  if (hit && hit.mtime === mtime) return hit.run;
  let run: RunLite | null = null;
  try {
    const j = JSON.parse(readFileSync(p, "utf8"));
    run = { countries: j.countries, winner: j.winner, style: j.style, world: j.world };
  } catch {
    run = null;
  }
  runCache.set(runId, { mtime, run });
  return run;
};

const trCountry = (name: string) => COUNTRIES.find((c) => c.name === name)?.tr ?? name;
const cap = (s: string) => s.charAt(0).toLocaleUpperCase("tr") + s.slice(1).toLocaleLowerCase("tr");

/** Videonun icerigini anlatan Turkce baslik ve etiketler (manifestten turetilir). */
export const describeVideo = (simId: string, runId: string) => {
  const man = readManifest(runId);
  const run = readRunLite(runId);
  const s = (man?.summary ?? {}) as Record<string, unknown>;
  const tags: string[] = [];
  let title = "";
  let winner: string | null = null;
  let flag: string | null = null;
  if (simId === "marble-race") {
    const n = run?.countries?.length ?? 0;
    const w = run?.countries && run.winner != null ? run.countries[run.winner] : null;
    winner = w ? (w.tr ?? trCountry(w.name)) : s.winner ? trCountry(String(s.winner)) : null;
    flag = w?.iso2 ?? null;
    title = `${n ? n + " Ülke Yarışı" : "Ülke Yarışı"}${winner ? " · " + winner + " kazandı" : ""}`;
    const wn = run?.world && run.world in WORLD_NAMES ? WORLD_NAMES[run.world as keyof typeof WORLD_NAMES] : null;
    tags.push(wn && run?.world !== "studyo" ? wn : run?.style === "gala" ? "Gala" : "Klasik");
    const lc = Number(s.leadChanges ?? 0);
    if (lc) tags.push(`${lc} lider değişimi`);
    const pod = s.podium as { time: number }[] | undefined;
    if (pod && pod.length > 1 && pod[1].time - pod[0].time < 0.5) tags.push("Foto finiş");
  } else if (simId === "last-ball-standing") {
    winner = s.winner ? cap(String(s.winner)) : null;
    title = `${s.balls ?? "?"} Top Arenası${winner ? " · " + winner + " hayatta kaldı" : ""}`;
    if (s.teams) tags.push(`${s.teams} renk`);
    if (s.difficulty) tags.push(cap(String(s.difficulty)));
  } else if (simId === "durability-lab") {
    const results = (s.results as { result: string }[] | undefined) ?? [];
    const held = results.filter((r) => r.result === "DAYANDI").length;
    title = `${s.object ?? "Sıcak cisim"} · ${results.length} malzeme`;
    winner = held ? String(s.winner ?? "") : "Hiçbiri dayanmadı";
    tags.push(`${held}/${results.length} dayandı`);
  }
  return { title: title || runId, winner, flag, tags, man };
};

/** Dosya adi onerisi: "16 Ülke Yarışı - Fas kazandı" (cakisirsa sonuna sayi eklenir). */
export const suggestFileName = (simId: string, runId: string, current?: string) => {
  const d = describeVideo(simId, runId);
  const base = d.title
    .replace(/·/g, "-")
    .replace(/[^\p{L}\p{N} ._-]+/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 70) || runId;
  let name = `${base}.mp4`;
  for (let i = 2; existsSync(join(outDir, name)) && name !== current; i++) name = `${base} ${i}.mp4`;
  return name;
};

// eksik kapaklari arka planda sirayla uret (bir seferde bir ffmpeg)
const coverPending = new Set<string>();
let coverChain: Promise<unknown> = Promise.resolve();
const ensureCover = (file: string) => {
  if (coverPending.has(file)) return;
  coverPending.add(file);
  coverChain = coverChain.then(() => makeCover(file).catch(() => undefined)).finally(() => coverPending.delete(file));
};

export const listLibrary = () => {
  const st = getState();
  if (!existsSync(outDir)) return [];
  return readdirSync(outDir)
    .filter((f) => f.toLowerCase().endsWith(".mp4"))
    .map((file) => {
      const stat = statSync(join(outDir, file));
      const meta = st.library[file];
      const runId = meta?.runId ?? runIdFromFile(file);
      const simId = meta?.simId ?? simFromFile(file);
      const d = describeVideo(simId, runId);
      const man = d.man;
      const quality = file.endsWith("-preview.mp4") ? "taslak" : "standart";
      const cover = coverFor(file);
      if (!cover) ensureCover(file);
      return {
        file,
        title: d.title,
        name: file.replace(/\.mp4$/, ""),
        simId,
        category: SIMS.find((s) => s.id === simId)?.title ?? simId,
        runId,
        size: stat.size,
        createdAt: meta?.createdAt ?? stat.mtimeMs,
        durationSec: man ? Math.round((man.durationInFrames / man.video.fps) * 10) / 10 : null,
        fps: man?.video.fps ?? null,
        resolution: man ? `${man.video.width}×${man.video.height}` : null,
        quality: QUALITY_LABELS[quality],
        favorite: meta?.favorite ?? false,
        status: (meta?.status ?? "taslak") as VideoStatus,
        settings: meta?.settings ?? null,
        winner: d.winner,
        flag: d.flag,
        tags: d.tags,
        suggestedName: suggestFileName(simId, runId, file).replace(/\.mp4$/, ""),
        seed: man?.seed ?? null,
        cover,
        coverPending: !cover,
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
};

const safeName = (s: string) => {
  const base = s.trim().replace(/\.mp4$/i, "");
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}$/u.test(base)) throw new Error("Ad 1–80 karakter olmalı; harf, rakam, boşluk, nokta, tire ve alt çizgi içerebilir.");
  return base + ".mp4";
};

const resolveFile = (file: string) => {
  if (file.includes("/") || file.includes("\\") || file.includes("..")) throw new Error("Geçersiz dosya adı.");
  const p = join(outDir, file);
  if (!existsSync(p)) throw new Error("Video bulunamadı.");
  return p;
};

export const updateVideo = (file: string, patch: { name?: string; favorite?: boolean; status?: VideoStatus }) => {
  const st = getState();
  resolveFile(file);
  let target = file;
  // panel disinda (komut satirindan) uretilen videolarin run baglantisini ad degismeden once sabitle
  if (!st.library[file]) {
    st.library[file] = {
      runId: runIdFromFile(file),
      simId: simFromFile(file),
      title: file.replace(/\.mp4$/, ""),
      settings: {},
      createdAt: statSync(join(outDir, file)).mtimeMs,
      favorite: false,
      status: "taslak" as VideoStatus,
    };
  }
  if (patch.name !== undefined) {
    const next = safeName(patch.name);
    if (next !== file) {
      if (existsSync(join(outDir, next))) throw new Error("Bu adda bir video zaten var.");
      renameSync(join(outDir, file), join(outDir, next));
      const cov = join(coversDir, file.replace(/\.mp4$/, ".jpg"));
      if (existsSync(cov)) renameSync(cov, join(coversDir, next.replace(/\.mp4$/, ".jpg")));
      if (st.library[file]) {
        st.library[next] = st.library[file];
        delete st.library[file];
      }
      target = next;
    }
  }
  const meta = st.library[target] ?? {
    runId: runIdFromFile(target),
    simId: simFromFile(target),
    title: target.replace(/\.mp4$/, ""),
    settings: {},
    createdAt: statSync(join(outDir, target)).mtimeMs,
    favorite: false,
    status: "taslak" as VideoStatus,
  };
  if (patch.name !== undefined) meta.title = target.replace(/\.mp4$/, "");
  if (patch.favorite !== undefined) meta.favorite = patch.favorite;
  if (patch.status !== undefined) meta.status = patch.status;
  st.library[target] = meta;
  save();
  return target;
};

export const deleteVideo = (file: string) => {
  const st = getState();
  const p = resolveFile(file);
  rmSync(p);
  const cov = join(coversDir, file.replace(/\.mp4$/, ".jpg"));
  if (existsSync(cov)) rmSync(cov);
  delete st.library[file];
  save();
};

export const revealVideo = (file: string) => {
  const p = resolveFile(file);
  if (process.platform === "win32") spawn("explorer.exe", ["/select,", p], { detached: true, stdio: "ignore" }).unref();
  else if (process.platform === "darwin") spawn("open", ["-R", p], { detached: true, stdio: "ignore" }).unref();
  else spawn("xdg-open", [outDir], { detached: true, stdio: "ignore" }).unref();
};

/** Videonun kapak karesi: celebration baslangicinin biraz sonrasi (kupa gorunur). */
export const makeCover = (file: string): Promise<string> => {
  const p = resolveFile(file);
  const meta = getState().library[file];
  const runId = meta?.runId ?? runIdFromFile(file);
  const runJson = join(runsDir, runId, "run.json");
  let seek: string[] = ["-sseof", "-2.5"]; // veri yoksa: sonuc ekrani (bitise 2,5 sn kala)
  if (existsSync(runJson)) {
    try {
      const run = JSON.parse(readFileSync(runJson, "utf8")) as { timeline?: { parts: { phase: string; videoStart: number }[] } };
      const cel = run.timeline?.parts.find((x) => x.phase === "celebration");
      if (cel) seek = ["-ss", (cel.videoStart + 1.2).toFixed(2)];
    } catch {
      /* varsayilan kare */
    }
  }
  mkdirSync(coversDir, { recursive: true });
  const outJpg = join(coversDir, file.replace(/\.mp4$/, ".jpg"));
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", "-loglevel", "error", ...seek, "-i", p, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", outJpg], { windowsHide: true });
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    child.on("error", () => reject(new Error("ffmpeg bulunamadı. Kapak için ffmpeg PATH üzerinde olmalı.")));
    child.on("close", (code) => (code === 0 && existsSync(outJpg) ? resolve(`/covers/${encodeURIComponent(file.replace(/\.mp4$/, ".jpg"))}`) : reject(new Error("Kapak üretilemedi: " + err.trim().split("\n").pop()))));
  });
};

const asciiTag = (s: string) =>
  s
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]/g, "");

/** Sablon tabanli sosyal medya metni (yapay zeka degil; yarisin verisinden uretilir). */
export const socialText = (file: string) => {
  const st = getState();
  const meta = st.library[file];
  const runId = meta?.runId ?? runIdFromFile(file);
  const man = readManifest(runId);
  if (!man) throw new Error("Bu video için yarış verisi bulunamadı.");
  const s = man.summary;
  const winner = s.winner ? trCountry(s.winner) : "Bilinmeyen";
  if ((meta?.simId ?? simFromFile(file)) === "last-ball-standing") return arenaSocial(st.settings.brandSignature?.trim(), man);
  if ((meta?.simId ?? simFromFile(file)) === "durability-lab") return labSocial(st.settings.brandSignature?.trim(), man);
  const countries = Number(meta?.settings?.marbleCount ?? 16);
  const segs = (s.segments ?? []).filter((x) => x !== "start" && x !== "finish").length;
  const tag = asciiTag(winner);
  const seedNum = man.seed ?? "";
  const pick = (arr: string[]) => arr[Math.abs([...seedNum].reduce((a, c) => a + c.charCodeAt(0), 0)) % arr.length];
  const brand = st.settings.brandSignature?.trim();

  const titles = [
    `${winner} kazandı! ${countries} ülke, ${segs} engel`,
    `Bu parkurda kim kazanır? Sonuç ${winner}`,
    `${countries} ülke aynı parkur: kazanan ${winner}`,
  ];
  const instagram = [
    `${winner} bu yarışı kazandı. ${countries} ülke, ${segs} engelli parkur ve fizik motorunun belirlediği sonuç.`,
    pick(["Sence hangi ülke kazanır? Yorumlara yaz!", "Tahminini yorumlarda paylaş, sonucu kim bilecek?"]),
    brand ? brand : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const hashtags = ["#marblerace", "#fizik", "#physicsvideo", "#simulasyon", "#reels", "#shorts", "#tiktok", tag ? `#${tag}` : ""].filter(Boolean);
  const english = `${s.winner ?? winner} won this ${countries}-country race through a ${segs}-obstacle physics track. Who do you think will win? Tell us in the comments!`;
  return { titles, instagram, hashtags, english, winner, seed: seedNum };
};


/** Hayatta Kalma Arenasi icin sablon tabanli metin. */
const arenaSocial = (brand: string | undefined, man: Manifest) => {
  const s = man.summary as Record<string, unknown>;
  const winner = String(s.winner ?? "?");
  const balls = Number(s.balls ?? 0);
  const teams = Number(s.teams ?? 0);
  const order = (s.teamOrder as string[] | undefined) ?? [];
  const seedNum = man.seed ?? "";
  const pick = (arr: string[]) => arr[Math.abs([...seedNum].reduce((a, c) => a + c.charCodeAt(0), 0)) % arr.length];
  const tr: Record<string, string> = { KIRMIZI: "Red", "MAVİ": "Blue", "YEŞİL": "Green", SARI: "Yellow", MOR: "Purple", TURUNCU: "Orange", PEMBE: "Pink", TURKUAZ: "Turquoise", BEYAZ: "White", ALTIN: "Gold" };
  const titles = [`${balls} top, tek kazanan: ${winner}!`, `Son kalan top hangi renk? Cevap: ${winner}`, `${teams} renk, ${balls} top, 1 kazanan`];
  const instagram = [
    `${balls} top arenaya düştü, sadece biri ayakta kaldı: ${winner}! İlk elenen renk ${order[0] ?? "-"} oldu.`,
    pick(["Videonun başında hangi rengi seçtin? Yorumlara yaz!", "Rengini seçtin mi? Kazandıysan yorumda söyle!"]),
    brand ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const hashtags = ["#lastballstanding", "#fizik", "#physics", "#simulasyon", "#satisfying", "#reels", "#shorts", "#tiktok", `#${winner.toLowerCase().replace(/[^a-zçğıöşü]/g, "")}`];
  const english = `${balls} balls, ${teams} colors, only one survives: ${tr[winner] ?? winner} wins! Which color did you pick?`;
  return { titles, instagram, hashtags, english, winner, seed: seedNum };
};

/** Dayaniklilik testi icin sablon tabanli metin. Simulasyon oldugu acikca belirtilir. */
const labSocial = (brand: string | undefined, man: Manifest) => {
  const s = man.summary as Record<string, unknown>;
  const results = (s.results as { material: string; thicknessMm: number; result: string }[] | undefined) ?? [];
  const obj = String(s.object ?? "sıcak cisim");
  const held = results.filter((r) => r.result === "DAYANDI").map((r) => r.material);
  const winner = held.length ? held.join(", ") : "hiçbiri";
  const seedNum = man.seed ?? "";
  const pick = (arr: string[]) => arr[Math.abs([...seedNum].reduce((a, c) => a + c.charCodeAt(0), 0)) % arr.length];
  const titles = [`${obj} vs ${results.length} malzeme: hangisi dayandı?`, `Kızgın top testi: dayanan ${winner}`, `${results.length} malzeme, tek soru: hangisi dayanır?`];
  const lines = results.map((r) => `${r.material} ${r.thicknessMm} mm → ${r.result}`).join("\n");
  const instagram = [
    `${obj} aynı yükseklikten ${results.length} farklı malzemeye bırakıldı.\n${lines}`,
    "Not: Bu bir 3D fizik simülasyonudur (basitleştirilmiş ısı iletimi + plaka mekaniği modeli), gerçek laboratuvar deneyi değildir.",
    pick(["Sence hangisi dayanırdı? Yorumlara yaz!", "Tahminin tuttu mu? Yorumda söyle!"]),
    brand ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const hashtags = ["#hanphysicsai", "#fizik", "#physics", "#simulasyon", "#bilim", "#malzeme", "#reels", "#shorts", "#tiktok"];
  const english = `A hot ${obj} object dropped onto ${results.length} materials. Survived: ${winner}. 3D physics simulation, not a real experiment.`;
  return { titles, instagram, hashtags, english, winner, seed: seedNum };
};
