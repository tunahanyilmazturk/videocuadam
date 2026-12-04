/**
 * Bir run'dan secili kareleri PNG olarak cikarir (gorsel kontrol icin).
 *   npx tsx scripts/stills.ts <runId> <kompozisyon> <kare1,kare2,...> [cikti-klasoru]
 */
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const [runId, compId, framesArg, outArg] = process.argv.slice(2);
if (!runId || !compId || !framesArg) throw new Error("kullanim: stills.ts <runId> <kompozisyon> <kareler> [klasor]");
const outDir = resolve(outArg ?? join(root, "out", "stills", runId));
mkdirSync(outDir, { recursive: true });

const serveUrl = await bundle({ entryPoint: join(root, "src", "index.ts"), publicDir: join(root, "public") });
const inputProps = { runId };
const composition = await selectComposition({ serveUrl, id: compId, inputProps, chromiumOptions: { gl: "angle" } });
for (const f of framesArg.split(",").map(Number)) {
  const output = join(outDir, `f${String(f).padStart(5, "0")}.png`);
  await renderStill({ serveUrl, composition, inputProps, frame: f, output, chromiumOptions: { gl: "angle" }, scale: 0.5 });
  console.log(output);
}
