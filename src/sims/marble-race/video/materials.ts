import {
  CanvasTexture,
  Color,
  DoubleSide,
  type Material,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import type { Palette } from "../config";
import type { MaterialKey } from "../track/types";

const checkerTexture = () => {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  const n = 8;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? "#111111" : "#f5f5f5";
      g.fillRect((x * 256) / n, (y * 256) / n, 256 / n, 256 / n);
    }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(2, 1);
  t.colorSpace = SRGBColorSpace;
  return t;
};

/** Malzeme fabrikasi: anahtar+renk basina tek ornek (paylasimli). */
export class MaterialLibrary {
  private cache = new Map<string, Material>();
  constructor(private palette: Palette) {}

  get(key: MaterialKey, color?: string): Material {
    const id = `${key}|${color ?? ""}`;
    let m = this.cache.get(id);
    if (m) return m;
    const P = this.palette;
    switch (key) {
      case "track":
        m = new MeshPhysicalMaterial({ color: color ?? P.track[0], roughness: 0.32, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.18 });
        break;
      case "trackAlt":
        m = new MeshPhysicalMaterial({
          color: new Color(color ?? P.track[1]).lerp(new Color("#ffffff"), 0.35),
          roughness: 0.3,
          clearcoat: 0.7,
        });
        break;
      case "white":
        m = new MeshPhysicalMaterial({ color: color ?? P.trackInner, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.25 });
        break;
      case "metal":
        m = new MeshStandardMaterial({ color: P.metal, metalness: 1, roughness: 0.2 });
        break;
      case "gold":
        m = new MeshPhysicalMaterial({ color: "#ffc93c", metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
        break;
      case "glass":
        m = new MeshPhysicalMaterial({
          color: P.glass,
          metalness: 0,
          roughness: 0.04,
          transparent: true,
          opacity: 0.16,
          clearcoat: 1,
          side: DoubleSide,
          depthWrite: false,
          envMapIntensity: 1.6,
        });
        break;
      case "neon":
        m = new MeshBasicMaterial({ color: new Color(color ?? P.neon).multiplyScalar(1.6), toneMapped: false });
        break;
      case "accent":
        m = new MeshPhysicalMaterial({ color: color ?? P.accent, roughness: 0.25, clearcoat: 1, metalness: 0.1 });
        break;
      case "dark":
        m = new MeshStandardMaterial({ color: "#1b1d2a", roughness: 0.45, metalness: 0.5 });
        break;
      case "rubber":
        m = new MeshStandardMaterial({ color: "#20222c", roughness: 0.9 });
        break;
      case "checker":
        m = new MeshStandardMaterial({ map: checkerTexture(), roughness: 0.5 });
        break;
    }
    if (key === "track" || key === "trackAlt") (m as MeshPhysicalMaterial).side = DoubleSide;
    this.cache.set(id, m!);
    return m!;
  }
}
