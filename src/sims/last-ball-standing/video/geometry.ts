/**
 * Arena gorsel geometrileri (tarayici). Fizik govdeleriyle ayni yerel
 * koordinatlarda uretilir; kayitli pozlar dogrudan uygulanir.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import { Rng } from "../../../core/rng";
import { FENCE, type TileBody } from "../arena";

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  /** dortgen ekler; sarim yonu verilen normale gore duzeltilir */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3, uv: [number, number][]) {
    const ab = b.clone().sub(a);
    const ac = c.clone().sub(a);
    const flip = ab.cross(ac).dot(n) < 0;
    const tri = (p: Vector3[], u: [number, number][]) => {
      const order = flip ? [0, 2, 1] : [0, 1, 2];
      for (const i of order) {
        this.pos.push(p[i].x, p[i].y, p[i].z);
        this.nor.push(n.x, n.y, n.z);
        this.uv.push(u[i][0], u[i][1]);
      }
    };
    tri([a, b, c], [uv[0], uv[1], uv[2]]);
    tri([a, c, d], [uv[0], uv[2], uv[3]]);
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uv), 2));
    return g;
  }
}

const P = (r: number, a: number, y: number) => new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
const UVS = 0.22;

/** Halka dilimi (ust, alt, ic/dis duvar, yan duvarlar). */
export const sectorGeometry = (r0: number, r1: number, a0: number, a1: number, top: number, bottom: number, seg = 14) => {
  const B = new Builder();
  const up = new Vector3(0, 1, 0);
  const down = new Vector3(0, -1, 0);
  for (let i = 0; i < seg; i++) {
    const t0 = a0 + ((a1 - a0) * i) / seg;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / seg;
    const tm = (t0 + t1) / 2;
    const pu = (p: Vector3): [number, number] => [p.x * UVS, p.z * UVS];
    const q = [P(r0, t0, top), P(r1, t0, top), P(r1, t1, top), P(r0, t1, top)];
    B.quad(q[0], q[1], q[2], q[3], up, q.map(pu));
    const w = [P(r0, t0, bottom), P(r1, t0, bottom), P(r1, t1, bottom), P(r0, t1, bottom)];
    B.quad(w[0], w[1], w[2], w[3], down, w.map(pu));
    const out = new Vector3(Math.cos(tm), 0, Math.sin(tm));
    const s0 = t0 * r1 * UVS;
    const s1 = t1 * r1 * UVS;
    B.quad(P(r1, t0, bottom), P(r1, t1, bottom), P(r1, t1, top), P(r1, t0, top), out, [
      [s0, bottom * UVS],
      [s1, bottom * UVS],
      [s1, top * UVS],
      [s0, top * UVS],
    ]);
    const inn = out.clone().negate();
    B.quad(P(r0, t0, bottom), P(r0, t1, bottom), P(r0, t1, top), P(r0, t0, top), inn, [
      [s0, bottom * UVS],
      [s1, bottom * UVS],
      [s1, top * UVS],
      [s0, top * UVS],
    ]);
  }
  for (const [a, sgn] of [
    [a0, -1],
    [a1, 1],
  ] as const) {
    const n = new Vector3(-Math.sin(a) * sgn, 0, Math.cos(a) * sgn);
    B.quad(P(r0, a, bottom), P(r1, a, bottom), P(r1, a, top), P(r0, a, top), n, [
      [r0 * UVS, bottom * UVS],
      [r1 * UVS, bottom * UVS],
      [r1 * UVS, top * UVS],
      [r0 * UVS, top * UVS],
    ]);
  }
  return B.build();
};

export const tileGeometry = (t: TileBody) => sectorGeometry(t.r0, t.r1, t.a0, t.a1, t.top, t.bottom);
export const fenceGeometry = (t: TileBody) => sectorGeometry(t.r1 - FENCE.thick, t.r1, t.a0, t.a1, t.top, t.top + FENCE.height, 10);
/** dilimin ic kenarinda ince parlak serit (katman sinirlarini belirginlestirir) */
export const trimGeometry = (t: TileBody) => sectorGeometry(t.r0, t.r0 + 0.06, t.a0, t.a1, t.top + 0.004, t.top - 0.02, 10);

/**
 * Metal plaka dokusu: panel cizgileri, percinler ve hafif firca izi.
 * Renk malzeme rengiyle carpilir (doku acik gri tonlarindadir).
 */
export const plateTexture = (seed: string) => {
  const rng = new Rng(`${seed}|plate`);
  const S = 1024;
  const cv = document.createElement("canvas");
  cv.width = S;
  cv.height = S;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#c8c8c8";
  g.fillRect(0, 0, S, S);
  // firca izi
  for (let i = 0; i < 2600; i++) {
    const y = rng.range(0, S);
    const x = rng.range(-50, S);
    const l = rng.range(40, 260);
    const v = Math.round(rng.range(176, 226));
    g.strokeStyle = `rgba(${v},${v},${v},0.35)`;
    g.lineWidth = rng.range(0.5, 1.6);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + l, y + rng.range(-2, 2));
    g.stroke();
  }
  // panel cizgileri + percinler
  const cell = S / 2;
  for (let k = 0; k <= 2; k++) {
    for (const [x0, y0, x1, y1] of [
      [k * cell, 0, k * cell, S],
      [0, k * cell, S, k * cell],
    ]) {
      g.strokeStyle = "rgba(60,60,60,0.9)";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      g.strokeStyle = "rgba(240,240,240,0.5)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x0 + 3, y0 + 3);
      g.lineTo(x1 + 3, y1 + 3);
      g.stroke();
    }
  }
  for (let cx = 0; cx < 2; cx++) {
    for (let cy = 0; cy < 2; cy++) {
      for (const [dx, dy] of [
        [28, 28],
        [cell - 28, 28],
        [28, cell - 28],
        [cell - 28, cell - 28],
      ]) {
        const x = cx * cell + dx;
        const y = cy * cell + dy;
        const gr = g.createRadialGradient(x - 3, y - 3, 1, x, y, 11);
        gr.addColorStop(0, "#f4f4f4");
        gr.addColorStop(1, "#6a6a6a");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, 9, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const t = new CanvasTexture(cv);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
