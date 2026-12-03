import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Proje kok klasoru (scripts/panel/ ustu) */
export const root = resolve(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
export const outDir = join(root, "out");
export const coversDir = join(root, "out", "covers");
export const runsDir = join(root, "public", "runs");
