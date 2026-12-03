/**
 * Prosedurel (deterministik) dokular: malzeme yuzeyleri, oksit tabakasi,
 * duman / alev / parilti sprite'lari, cam catlaklari. Dis gorsel dosya yok.
 */
import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { Rng } from "../../../core/rng";

const canvas = (w: number, h = w) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

const tex = (c: HTMLCanvasElement, srgb = true): CanvasTexture => {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

/** degerli gurultu (value noise), 0..1 */
const valueNoise = (rng: Rng, size: number, cell: number) => {
  const n = Math.ceil(size / cell) + 2;
  const g = Array.from({ length: n * n }, () => rng.next());
  return (x: number, y: number) => {
    const fx = x / cell;
    const fy = y / cell;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const at = (a: number, b: number) => g[((b % n) + n) % n * n + (((a % n) + n) % n)];
    const top = at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx;
    const bot = at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx;
    return top * (1 - sy) + bot * sy;
  };
};

const fbm = (fns: ((x: number, y: number) => number)[], x: number, y: number) => {
  let s = 0;
  let a = 0.5;
  let tot = 0;
  for (const f of fns) {
    s += f(x, y) * a;
    tot += a;
    a *= 0.5;
  }
  return s / tot;
};

/** Malzeme yuzeyi (renk haritasi). */
export const materialBase = (kind: string, base: string, seed: string): HTMLCanvasElement => {
  const S = 512;
  const c = canvas(S);
  const g = c.getContext("2d")!;
  const rng = new Rng(`${seed}|mat|${kind}`);
  const col = new Color(base);
  const img = g.createImageData(S, S);
  const n1 = valueNoise(rng, S, 64);
  const n2 = valueNoise(rng, S, 16);
  const n3 = valueNoise(rng, S, 4);
  const n4 = valueNoise(rng, S, 2);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 1;
      let tint = 0;
      if (kind === "kagit") {
        v = 0.94 + 0.05 * fbm([n2, n3, n4], x, y) + 0.02 * (n4(x * 3, y * 0.4) - 0.5);
      } else if (kind === "folyo") {
        // burusuk folyo: keskin parlaklik degisimleri
        const f = fbm([n1, n2, n3], x, y);
        v = 0.75 + 0.45 * Math.abs(Math.sin(f * 18)) * 0.6 + 0.1 * n4(x, y);
      } else if (kind === "polikarbonat") {
        v = 0.97 + 0.03 * n2(x, y);
      } else if (kind === "kontrplak") {
        // yillik halkalar (huş: ince, acik renk)
        const w = fbm([n1, n2], x, y) * 22;
        const ring = 0.5 + 0.5 * Math.sin((y * 0.11 + w) * 1.0);
        v = 0.82 + 0.12 * ring + 0.06 * n3(x * 0.3, y * 2);
        tint = 0.04 * (n1(x, y) - 0.5);
      } else if (kind === "aluminyum") {
        // fircalanmis yuzey: yatay cizgiler
        v = 0.86 + 0.1 * n4(x * 0.05, y * 6) + 0.04 * n2(x, y);
      } else if (kind === "seramik") {
        v = 0.93 + 0.04 * fbm([n1, n2], x, y);
        if (n4(x, y) > 0.93) v -= 0.18; // benekler
        if (n3(x * 1.3, y * 1.3) > 0.96) v -= 0.08;
      }
      const o = (y * S + x) * 4;
      img.data[o] = Math.min(255, col.r * 255 * v * (1 + tint));
      img.data[o + 1] = Math.min(255, col.g * 255 * v);
      img.data[o + 2] = Math.min(255, col.b * 255 * v * (1 - tint));
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
};

/** Sicak demir: oksit tabakasi (koyu pullar) + parlak catlaklar. Emissive harita. */
export const oxideTexture = (seed: string): CanvasTexture => {
  const W = 1024;
  const H = 512;
  const c = canvas(W, H);
  const g = c.getContext("2d")!;
  const rng = new Rng(`${seed}|oxide`);
  const n1 = valueNoise(rng, W, 48);
  const n2 = valueNoise(rng, W, 12);
  const n3 = valueNoise(rng, W, 3);
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const f = fbm([n1, n2, n3], x, y);
      // oksit pullari: daha soguk (koyu) bolgeler
      // oksit pullari daha soguk ve koyu; pullar arasi catlaklar sicak ve parlak
      const scale = Math.pow(f, 1.6);
      let v = 0.42 + 0.75 * scale;
      const crack = Math.abs(n2(x * 1.7, y * 1.7) - 0.5);
      if (crack < 0.025) v += 0.35 * (1 - crack / 0.025);
      v = Math.min(1, Math.max(0.25, v));
      const o = (y * W + x) * 4;
      img.data[o] = 255 * v;
      img.data[o + 1] = 255 * v;
      img.data[o + 2] = 255 * v;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = tex(c, false);
  t.wrapS = RepeatWrapping;
  return t;
};

/** Pürüzlülük haritasi (oksit tabakali demir) */
export const roughTexture = (seed: string): CanvasTexture => {
  const S = 256;
  const c = canvas(S);
  const g = c.getContext("2d")!;
  const rng = new Rng(`${seed}|rough`);
  const n = valueNoise(rng, S, 8);
  const img = g.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const v = 150 + 90 * n(i % S, Math.floor(i / S));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, false);
};

export const radialSprite = (stops: [number, string][], size = 256): CanvasTexture => {
  const c = canvas(size);
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return tex(c);
};

/** yumusak, duzensiz duman puf'u */
export const smokeSprite = (seed: string): CanvasTexture => {
  const S = 256;
  const c = canvas(S);
  const g = c.getContext("2d")!;
  const rng = new Rng(`${seed}|smoke`);
  const n1 = valueNoise(rng, S, 40);
  const n2 = valueNoise(rng, S, 12);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - S / 2) / (S / 2);
      const dy = (y - S / 2) / (S / 2);
      const r = Math.sqrt(dx * dx + dy * dy);
      const f = fbm([n1, n2], x, y);
      const a = Math.max(0, 1 - r * (1.1 + 0.6 * (1 - f))) ** 1.6 * (0.55 + 0.6 * f);
      const o = (y * S + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.min(255, a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c);
};

/** alev dili: dikey damla gradyani */
export const flameSprite = (): CanvasTexture => {
  const W = 128;
  const H = 256;
  const c = canvas(W, H);
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x - W / 2) / (W / 2);
      const v = y / H; // 0 ust, 1 alt
      const width = 0.15 + 0.85 * Math.pow(v, 0.7) * (1 - Math.pow(v, 6));
      const d = Math.abs(u) / Math.max(0.05, width);
      const a = Math.max(0, 1 - d) ** 1.4 * Math.min(1, (1 - v) * 4) * Math.min(1, v * 2.5);
      const hot = Math.max(0, 1 - d * 1.4) * v;
      const o = (y * W + x) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 150 + 100 * hot;
      img.data[o + 2] = 40 + 160 * hot * hot;
      img.data[o + 3] = Math.min(255, a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c);
};

/** cam catlaklari: seffaf zemin uzerine ince beyaz kirik cizgiler (dallanan) */
export const crackTexture = (seed: string, origin: [number, number] = [0.5, 0.05], count = 7): CanvasTexture => {
  const W = 1024;
  const H = 512;
  const c = canvas(W, H);
  const g = c.getContext("2d")!;
  const rng = new Rng(`${seed}|crack`);
  g.lineCap = "round";
  const branch = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    let cx = x;
    let cy = y;
    g.beginPath();
    g.moveTo(cx, cy);
    const steps = Math.ceil(len / 10);
    for (let s = 0; s < steps; s++) {
      ang += rng.range(-0.35, 0.35);
      cx += Math.cos(ang) * 10;
      cy += Math.sin(ang) * 10;
      g.lineTo(cx, cy);
      if (depth < 3 && rng.chance(0.06)) branch(cx, cy, ang + rng.sign() * rng.range(0.4, 1.0), len * 0.45, w * 0.7, depth + 1);
    }
    g.lineWidth = w;
    g.strokeStyle = "rgba(255,255,255,0.95)";
    g.stroke();
  };
  for (let k = 0; k < count; k++) {
    const x0 = origin[0] * W + rng.range(-40, 40);
    const y0 = origin[1] * H;
    branch(x0, y0, Math.PI / 2 + rng.range(-0.9, 0.9), rng.range(160, 380), rng.range(1.2, 2.4), 0);
  }
  const t = tex(c, false);
  t.wrapS = RepeatWrapping;
  return t;
};

/** istasyon etiketi (tezgah uzerinde) */
export const labelTexture = (lines: string[], accent: string): CanvasTexture => {
  const c = canvas(512, 160);
  const g = c.getContext("2d")!;
  g.fillStyle = "#15171b";
  g.fillRect(0, 0, 512, 160);
  g.fillStyle = accent;
  g.fillRect(0, 0, 10, 160);
  g.fillStyle = "#e9ecf1";
  g.font = "800 54px Inter";
  g.fillText(lines[0], 34, 70);
  g.fillStyle = "#9aa3ae";
  g.font = "600 36px Inter";
  g.fillText(lines[1] ?? "", 34, 126);
  return tex(c);
};

/** arka duvar: koyu panel + ince yatay derz */
export const wallTexture = (seed: string, base: string): CanvasTexture => {
  const S = 512;
  const c = canvas(S);
  const g = c.getContext("2d")!;
  const rng = new Rng(`${seed}|wall`);
  const n = valueNoise(rng, S, 32);
  const col = new Color(base);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const v = 0.85 + 0.25 * n(x, y) - (y % 128 < 2 ? 0.25 : 0) - (x % 256 < 2 ? 0.2 : 0);
      const o = (y * S + x) * 4;
      img.data[o] = col.r * 255 * v;
      img.data[o + 1] = col.g * 255 * v;
      img.data[o + 2] = col.b * 255 * v;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = tex(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
};

export type { Texture };
