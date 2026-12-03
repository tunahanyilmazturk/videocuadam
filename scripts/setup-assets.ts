/** flag-icons paketindeki bayrak SVG'lerini public/flags altina kopyalar. */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COUNTRIES } from "../src/sims/marble-race/countries";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "flag-icons", "flags", "4x3");
const dst = join(root, "public", "flags");
mkdirSync(dst, { recursive: true });
let n = 0;
for (const c of COUNTRIES) {
  const f = join(src, `${c.iso2}.svg`);
  if (!existsSync(f)) {
    console.warn(`bayrak yok: ${c.iso2}`);
    continue;
  }
  copyFileSync(f, join(dst, `${c.iso2}.svg`));
  n++;
}
console.log(`${n} bayrak public/flags altina kopyalandi`);
