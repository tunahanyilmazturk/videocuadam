/**
 * Isil-mekanik cozucu (Node, deterministik, seed'den bagimsiz).
 *
 * Bir test istasyonu: sicak cisim -> levha (bardak agzinda, cember mesnetli)
 * -> cam bardak. Hesaplananlar:
 *
 *  Mekanik (cismin dikey hareketi, m*y'' = m*g - F(y)):
 *   - plak egilme rijitligi (Roark, cember mesnetli dairesel plak, merkez yuk)
 *     + buyuk sehim membran sertlesmesi, F = k_b*d*(1 + 0.44*(d/t)^2)
 *   - plastik gocme yuku P_c = pi*sy*t^2/2 ve buyuk sehim pekleşmesi (rijit-plastik plak yaklasimi)
 *   - elasto-plastik kalici sehim (cismi kaldirinca kalan cokme)
 *   - hasar: membran cekme gerilmesi / kopma uzamasi (yirtilma), egilme gerilmesi
 *     + isil gerilme > dayanim (gevrek kirilma), isil delik (yanma/erime/bozunma)
 *  Isil (eksenel simetrik r-z sonlu farklar, acik yontem + yari kapali yuzey baglantisi):
 *   - cisim-levha: hava boslugu iletimi k_hava/bosluk (bosluk geometriden), radyasyon
 *     (gorus faktoru, iki yuzey yayicilik), temas boslugu yuzey purluzlugu ile sinirli
 *   - levha: kalinlik ve yaricap yonunde iletim, ust/alt yuzeyde dogal tasinim + radyasyon,
 *     bardak agzina temas iletimi
 *   - cisim: toplu kutle (lumped), sicakliga bagli ozgul isi (EN 1993-1-2), radyasyon + tasinim
 *   - bardak: agiz / govde / taban dugumleri; isil gerilme sigma = psi*E*alfa*dT/(1-nu)
 *   - kömürlesme, alev (oksijene acik yuzeyde tutusma sicakligi), duman, ergime
 *
 * Bilinen sinirlar (videoda ve README'de belirtilir): nem buharlasmasi, piroliz
 * isisi, sunme (zamana bagli akma), hiz etkileri, catlak ilerlemesi ve
 * istatistiksel dayanim (Weibull) modellenmez; cisim sicakligi homojen kabul edilir.
 */
import { lerpTable, OBJECT_MATERIALS, type SheetMaterial, SUPPORT_MATERIALS } from "./materials";
import type { ResolvedObject, ResolvedSupport } from "./config";

export const SIGMA = 5.670374e-8;
export const G = 9.81;
const K0 = 273.15;

import { NR_OUT, NS, S, STRIDE } from "./run";

import type { CupKind, EventKind, ResultKind, SimEvent } from "./run";
export type { CupKind, EventKind, ResultKind, SimEvent };

export type StationInput = {
  obj: ResolvedObject;
  objT0: number;
  dropHeight: number;
  mat: SheetMaterial;
  t: number;
  half: number;
  support: ResolvedSupport;
  maxTime: number;
  ambientC: number;
};

export type StationSim = {
  samples: Float32Array;
  count: number;
  events: SimEvent[];
  result: ResultKind;
  resultDetail: string;
  /** sonucun belirlendigi an (delinme/kirilma); dayanma/deformasyonda null */
  failTime: number | null;
  fallStart: number | null;
  landTime: number | null;
  cup: CupKind;
  cupDetail: string;
  cupTime: number | null;
  contactTime: number;
  testEnd: number;
  simEnd: number;
  stats: {
    peakForce: number;
    maxTop: number;
    maxBottom: number;
    maxSagMm: number;
    permanentSagMm: number;
    charDepthMm: number;
    finalTb: number;
    maxUtil: number;
    maxThermalStressMPa: number;
  };
};

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const kAir = (Tc: number) => 0.0241 * Math.pow((Tc + K0) / K0, 0.81);

/** Duz yuzey elemanindan paralel, eksenli diske gorus faktoru (dif. eleman -> disk). */
const fDisk = (h: number, r: number, a: number) => {
  const h2 = h * h;
  const s = h2 + r * r + a * a;
  return clamp(0.5 * (1 - (h2 + r * r - a * a) / Math.sqrt(Math.max(1e-18, s * s - 4 * r * r * a * a))), 0, 1);
};
/** Duz yuzey elemanindan kureye gorus faktoru (merkez yukseklik H, yatay uzaklik r). */
const fSphere = (H: number, r: number, R: number) => {
  if (H <= 0) return 0;
  const d = Math.hypot(r, H);
  if (d <= R) return 1;
  return clamp((R * R * H) / (d * d * d), 0, 1);
};

export const simulateStation = (inp: StationInput): StationSim => {
  const { obj, mat, t, half, support } = inp;
  const omat = OBJECT_MATERIALS[obj.materialId];
  const smat = SUPPORT_MATERIALS[support.type];
  const Ta = inp.ambientC;
  const m = obj.mass;
  const W = m * G;
  const sphere = obj.shape === "kure";
  const R = obj.R;
  const a = support.innerR + support.wall / 2; // mesnet yaricapi
  const floorDepth = support.height - support.bottom; // levha ustunden ic tabana

  // ------------------------------------------------ izgara
  const nr = 44;
  const dr = half / nr;
  const thin = t < 0.5e-3 || mat.k > 50;
  const nz = thin ? 1 : clamp(Math.ceil(t / 0.45e-3), 3, 10);
  const dz = t / nz;
  const rC = new Float64Array(nr);
  const area = new Float64Array(nr);
  for (let i = 0; i < nr; i++) {
    rC[i] = (i + 0.5) * dr;
    area[i] = Math.PI * ((i + 1) * (i + 1) - i * i) * dr * dr;
  }
  const T = new Float64Array(nr * nz).fill(Ta);
  const Tn = new Float64Array(nr * nz);
  const charred = new Uint8Array(nr * nz);
  const goneLayer = new Uint8Array(nr * nz); // bozunarak kaybolan katman (ustten)
  const colGone = new Uint8Array(nr);
  const burning = new Uint8Array(nr);
  const burnClock = new Float64Array(nr);
  const everBurn = new Uint8Array(nr);
  const ignClock = new Float64Array(nr);
  const pyroT = mat.charC ?? mat.decompositionC;
  const moistLeft = new Float64Array(nr * nz);
  const pyroLeft = new Float64Array(nr * nz);
  for (let i = 0; i < nr; i++)
    for (let k = 0; k < nz; k++) {
      const massNode = mat.rho * area[i] * (t / Math.max(1, nz));
      moistLeft[i * nz + k] = massNode * (mat.moisture ?? 0) * 2.26e6;
      pyroLeft[i * nz + k] = massNode * (mat.pyrolysisHeat ?? 0);
    }
  const charK = mat.charKFactor ?? 1;
  const capV = mat.rho * mat.c; // J/m3K
  const kk = mat.k;
  const rimLo = support.innerR;
  const rimHi = support.innerR + support.wall;
  const organic = mat.category === "kagit" || mat.category === "ahsap" || mat.category === "polimer";

  // kararlilik
  const alphaT = kk / capV;
  const stab = 1 / (2 * alphaT * (1 / (dr * dr) + (nz > 1 ? 1 / (dz * dz) : 0)));
  const dtT = Math.min(0.02, 0.4 * stab);

  // ------------------------------------------------ bardak dugumleri
  const rimH = 0.012;
  const rimMass = smat.rho * 2 * Math.PI * a * support.wall * rimH;
  const wallMass = smat.rho * 2 * Math.PI * a * support.wall * Math.max(0.02, support.height - rimH - support.bottom);
  const botMass = smat.rho * Math.PI * support.innerR * support.innerR * Math.max(0.004, support.bottom);
  let Trim = Ta;
  let Twall = Ta;
  let Tbot = Ta;
  const Grw = (smat.k * 2 * Math.PI * a * support.wall) / 0.03;
  const Gwb = (smat.k * 2 * Math.PI * a * support.wall) / 0.05;
  let cupState = 0;
  let cupDetail = "";
  let cupTime: number | null = null;
  const thermalCoef = smat.glass ? (smat.E * smat.alpha) / (1 - smat.nu) : 0;

  // ------------------------------------------------ cisim durumu
  let Tb = inp.objT0;
  let y = -inp.dropHeight; // alt nokta, levha ustune gore asagi pozitif
  let v = 0;
  let wp = 0;
  type Phase = "drop" | "dyn" | "static" | "fall" | "inside";
  let phase = (inp.dropHeight > 1e-6 ? "drop" : "dyn") as Phase;
  const ph = () => phase as Phase;
  let contactTime = inp.dropHeight > 1e-6 ? Math.sqrt((2 * inp.dropHeight) / G) : 0;
  let F = 0;
  let peakF = 0;
  let rc = sphere ? 0.002 : obj.flatR;
  let holeR = 0;
  let tearR = 0;
  let cracked = 0;
  let failTime: number | null = null;
  let fallStart: number | null = null;
  let landTime: number | null = null;
  let failKind: "" | "yirtilma" | "kirilma" | "delik" | "cokme" = "";
  let failNote = "";
  let yFall0 = 0;
  let vFall0 = 0;
  let maxUtil = 0;
  let util = 0;
  let sigTh = 0;
  let maxSigTh = 0;
  let maxTop = Ta;
  let maxBot = Ta;
  let maxSag = 0;
  let cumSmoke = 0;
  let cumFlame = 0;
  let smoke = 0;
  let flame = 0;
  let testEnd = inp.maxTime;
  let ended = false;

  const events: SimEvent[] = [{ t: 0, kind: "birakma" }];
  const seen = new Set<string>();
  const ev = (time: number, kind: EventKind, value?: number, note?: string, once = true) => {
    if (once && seen.has(kind)) return;
    seen.add(kind);
    events.push({ t: time, kind, value, note });
  };

  // ------------------------------------------------ yardimcilar
  const idx = (i: number, k: number) => i * nz + k;
  const topK = (i: number) => {
    let k = 0;
    while (k < nz && goneLayer[idx(i, k)]) k++;
    return k;
  };
  /** levha sehim profili (0..1), r/a */
  const shape = (r: number) => {
    if (r >= a) return 0;
    const q = r / a;
    return (1 - q * q) * (1 - q * q);
  };
  /** cisim yuzeyinin en alt noktasina gore yuksekligi */
  const sag = (r: number) => {
    if (sphere) return r < R ? R - Math.sqrt(R * R - r * r) : R + (r - R) * 4;
    return r <= obj.flatR ? 0 : 0.03 + (r - obj.flatR);
  };
  const objAbove = () => phase === "drop" || phase === "dyn" || phase === "static";

  /** kritik bolge ozellikleri */
  const props = () => {
    const rcEff = Math.max(rc, holeR, 0.003);
    const zoneR = rcEff + Math.max(4 * t, 0.006);
    let Tsum = 0;
    let n = 0;
    let intactMin = 1;
    for (let i = 0; i < nr; i++) {
      if (rC[i] > zoneR) break;
      if (rC[i] < holeR) continue;
      let intact = 0;
      for (let k = 0; k < nz; k++) {
        const j = idx(i, k);
        if (goneLayer[j] || charred[j]) continue;
        intact++;
        Tsum += T[j];
        n++;
      }
      intactMin = Math.min(intactMin, intact / nz);
    }
    const Tz = n ? Tsum / n : maxTop;
    const fS = lerpTable(mat.strengthVsT, Tz);
    const fE = Math.max(1e-4, lerpTable(mat.modulusVsT, Tz));
    const te = Math.max(1e-7, t * intactMin);
    const E = mat.E * fE;
    const sy = mat.sigmaY * fS;
    const su = mat.sigmaU * fS;
    const ef = mat.epsFVsT ? lerpTable(mat.epsFVsT, Tz) : mat.epsF;
    const nu = mat.nu;
    const D = (E * te * te * te) / (12 * (1 - nu * nu));
    const kb = (16 * Math.PI * D * (1 + nu)) / ((3 + nu) * a * a);
    const Pc = (Math.PI * sy * te * te) / 2;
    return { rcEff, Tz, fS, te, E, sy, su, ef, nu, kb, Pc, intactMin };
  };
  type P = ReturnType<typeof props>;
  const Fel = (p: P, d: number) => (d <= 0 ? 0 : p.kb * d * (1 + 0.44 * (d / p.te) * (d / p.te)));
  const hard = (x: number) => (x <= 1 ? 1 + (x * x) / 3 : (2 / 3) * (x + 1 / x));
  const Fp = (p: P, yy: number) => p.Pc * hard(Math.max(0, yy) / p.te);
  const invMono = (f: (x: number) => number, target: number, hi0: number) => {
    let lo = 0;
    let hi = hi0;
    if (f(hi) < target) return Infinity;
    for (let it = 0; it < 60; it++) {
      const mid = 0.5 * (lo + hi);
      if (f(mid) < target) lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };
  /** temas yaricapi: Hertz / ezilme / geometrik uyum */
  const contactRadius = (p: P, force: number, yy: number) => {
    if (!sphere) return obj.flatR;
    const Ethr = (mat.Eperp ?? p.E) / Math.max(1e-6, 1);
    const Es = 1 / ((1 - p.nu * p.nu) / Math.max(1e5, Ethr * lerpTable(mat.modulusVsT, p.Tz)) + 0.91 / 200e9);
    const aH = Math.cbrt((3 * Math.max(force, 0) * R) / (4 * Es));
    const aC = Math.sqrt(Math.max(force, 0) / (Math.PI * Math.max(1e5, mat.crushStrength * Math.max(0.02, p.fS))));
    // geometrik uyum: bosluk <= 0.1 mm olan bolge
    let aG = 0;
    const w = Math.max(0, yy);
    for (let i = 0; i < nr; i++) {
      const g = sag(rC[i]) - w * (1 - shape(rC[i]));
      if (g <= 1e-4) aG = rC[i];
      else if (rC[i] > R) break;
    }
    return clamp(Math.max(aH, aC, aG, 0.0015), 0.0015, R * 0.95);
  };
  /** kullanim orani ve hasar turu */
  const check = (p: P, yy: number, force: number) => {
    let u = 0;
    let kind: "" | "yirtilma" | "kirilma" = "";
    const span = Math.max(0.005, a - p.rcEff);
    const yv = Math.max(0, yy);
    if (mat.mech === "membran" || mat.mech === "sunek") {
      const eps = 1.5 * 0.5 * (yv / span) * (yv / span);
      const us = eps / Math.max(1e-6, p.ef);
      if (us > u) u = us;
      if (mat.mech === "membran" && yv > 1e-6) {
        const sin = yv / Math.hypot(yv, span);
        const sm = force / (2 * Math.PI * p.rcEff * p.te * sin);
        const um = sm / Math.max(1, p.su);
        if (um > u) u = um;
      }
      if (u >= 1) kind = "yirtilma";
    } else {
      const r0 = Math.max(p.rcEff, 0.001);
      const r0e = r0 < 0.5 * p.te ? Math.sqrt(1.6 * r0 * r0 + p.te * p.te) - 0.675 * p.te : r0;
      const sb = ((3 * force) / (2 * Math.PI * p.te * p.te)) * ((1 + p.nu) * Math.log(a / Math.max(r0e, 1e-4)) + 1);
      u = (sb + sigTh) / Math.max(1, p.su);
      if (u >= 1) kind = "kirilma";
    }
    return { u, kind };
  };

  /** cisim -> levha ust yuzeyi baglanti katsayisi (W/m2K, Tb'ye dogru) ve ust yuzey kaybi */
  const hObj = new Float64Array(nr);
  const qTopLoss = new Float64Array(nr);
  const qBotExt = new Float64Array(nr);
  const qFlame = new Float64Array(nr);
  const exposedTop = new Uint8Array(nr);
  const exposedBot = new Uint8Array(nr);
  const TbK4 = () => Math.pow(Tb + K0, 4);
  const TaK4 = Math.pow(Ta + K0, 4);

  const surfaceCoefs = () => {
    const above = objAbove();
    const below = phase === "fall" || phase === "inside";
    const wSheet = phase === "drop" ? wp : Math.max(wp, y);
    const tb4 = TbK4();
    for (let i = 0; i < nr; i++) {
      hObj[i] = 0;
      qTopLoss[i] = 0;
      qBotExt[i] = 0;
      exposedTop[i] = 0;
      exposedBot[i] = 0;
      if (colGone[i]) continue;
      const r = rC[i];
      const k0 = topK(i);
      const Ts = T[idx(i, Math.min(k0, nz - 1))];
      const Tbt = T[idx(i, nz - 1)];
      const ts4 = Math.pow(Ts + K0, 4);
      const torn = tearR > 0 && r < tearR;
      const u = torn ? 0 : wSheet * shape(r);
      let Fv = 0;
      if (above && !torn) {
        // cisim yuzeyi ile levha ust yuzeyi arasindaki bosluk
        const gap = Math.max(30e-6, -y + sag(r) + u + k0 * dz);
        Fv = sphere ? fSphere(R - y + u + k0 * dz, r, R) : fDisk(Math.max(1e-4, -y + u + k0 * dz), r, obj.flatR);
        const close = gap < 0.003;
        const epsPair = close ? 1 / (1 / omat.emissivity + 1 / mat.emissivity - 1) : omat.emissivity * mat.emissivity;
        const dT = Math.max(1, Tb - Ts);
        const hrad = (SIGMA * epsPair * Fv * (tb4 - ts4)) / dT;
        const inside = sphere ? r < R : r < obj.flatR + 0.002;
        const hcond = gap < 0.02 && inside ? kAir(0.5 * (Tb + Ts)) / gap : 0;
        hObj[i] = Math.max(0, hrad + hcond);
        if (gap > 0.0015) exposedTop[i] = 1;
      } else {
        exposedTop[i] = 1;
      }
      // ust yuzey kayiplari (acik kisim)
      if (exposedTop[i]) qTopLoss[i] = (1 - Fv) * (10 * (Ts - Ta) + mat.emissivity * SIGMA * (ts4 - TaK4));
      // alt yuzey
      const tbk4 = Math.pow(Tbt + K0, 4);
      if (r < rimLo || torn) {
        exposedBot[i] = 1;
        qBotExt[i] = -(4 * (Tbt - Twall) + 0.9 * mat.emissivity * SIGMA * (tbk4 - Math.pow(Twall + K0, 4)));
        if (below && !cracked) {
          // bardak icindeki / dusen cisimden radyasyon (alt yuzeye); kure icin Hb = merkez derinligi
          const Hb = sphere ? y - R - t - u : y - obj.height - t - u;
          const Fb = Hb <= 0 ? 0 : sphere ? fSphere(Hb, r, R) : fDisk(Hb, r, obj.flatR);
          qBotExt[i] += SIGMA * omat.emissivity * mat.emissivity * Fb * (tb4 - tbk4);
        }
      } else if (r <= rimHi) {
        qBotExt[i] = -400 * (Tbt - Trim); // bardak agzi temasi
      } else {
        exposedBot[i] = 1;
        qBotExt[i] = -(8 * (Tbt - Ta) + mat.emissivity * SIGMA * (tbk4 - TaK4));
      }
    }
  };

  // ------------------------------------------------ isil adim
  let qToSheet = 0;
  const thermal = (dt: number) => {
    surfaceCoefs();
    // alev isisi komsulara
    qFlame.fill(0);
    if (mat.flameFlux) {
      for (let i = 0; i < nr; i++) {
        if (!burning[i]) continue;
        for (const j of [i - 2, i - 1, i, i + 1, i + 2]) if (j >= 0 && j < nr && !colGone[j]) qFlame[j] += mat.flameFlux * (j === i ? 0.6 : 0.5);
      }
    }
    qToSheet = 0;
    let rimGain = 0;
    for (let i = 0; i < nr; i++) {
      if (colGone[i]) continue;
      const k0 = topK(i);
      const r = rC[i];
      const A = area[i];
      for (let k = k0; k < nz; k++) {
        const j = idx(i, k);
        const C = capV * A * dz;
        let Q = 0;
        // radyal
        const rOut = (i + 1) * dr;
        const rIn = i * dr;
        const kj = charred[j] ? kk * charK : kk;
        const kb2 = (n: number) => Math.min(kj, charred[n] ? kk * charK : kk);
        if (i + 1 < nr && !colGone[i + 1] && !goneLayer[idx(i + 1, k)]) Q += (kb2(idx(i + 1, k)) * 2 * Math.PI * rOut * dz * (T[idx(i + 1, k)] - T[j])) / dr;
        if (i > 0 && !colGone[i - 1] && !goneLayer[idx(i - 1, k)]) Q += (kb2(idx(i - 1, k)) * 2 * Math.PI * rIn * dz * (T[idx(i - 1, k)] - T[j])) / dr;
        // dikey
        if (k > k0) Q += (kb2(idx(i, k - 1)) * A * (T[idx(i, k - 1)] - T[j])) / dz;
        if (k < nz - 1) Q += (kb2(idx(i, k + 1)) * A * (T[idx(i, k + 1)] - T[j])) / dz;
        let H = 0;
        if (k === k0) {
          H = hObj[i] * A;
          Q += -qTopLoss[i] * A + qFlame[i] * A;
        }
        if (k === nz - 1) {
          Q += qBotExt[i] * A;
          if (exposedBot[i]) Q += qFlame[i] * A * 0.5;
          if (r >= rimLo && r <= rimHi && !(tearR > 0 && r < tearR)) rimGain += 400 * (T[j] - Trim) * A;
        }
        let Tnew = (C * T[j] + dt * (Q + H * Tb)) / (C + dt * H);
        // nem buharlasmasi (100 °C) ve piroliz / bozunma isisi: gizli isi sogurulur
        if (Tnew > 100 && moistLeft[j] > 0) {
          const use = Math.min(C * (Tnew - 100), moistLeft[j]);
          moistLeft[j] -= use;
          Tnew -= use / C;
        }
        if (pyroT != null && Tnew > pyroT && pyroLeft[j] > 0) {
          const use = Math.min(C * (Tnew - pyroT), pyroLeft[j]);
          pyroLeft[j] -= use;
          Tnew -= use / C;
        }
        Tn[j] = Tnew;
        if (H > 0) qToSheet += H * (Tb - Tnew);
      }
    }
    for (let i = 0; i < nr; i++) {
      if (colGone[i]) continue;
      for (let k = topK(i); k < nz; k++) T[idx(i, k)] = Tn[idx(i, k)];
    }

    // bardak
    const cupLoss = (Tx: number, Ax: number) => Ax * (6 * (Tx - Ta) + smat.emissivity * SIGMA * (Math.pow(Tx + K0, 4) - TaK4));
    const Arim = 2 * Math.PI * a * rimH * 2;
    const Awall = 2 * Math.PI * a * (support.height - rimH) * 2;
    let ballToWall = 0;
    let ballToBot = 0;
    if (phase === "fall" || phase === "inside") {
      const ballRad = omat.emissivity * SIGMA * (TbK4() - Math.pow(Twall + K0, 4)) * obj.area * 0.55 * smat.emissivity;
      ballToWall = phase === "inside" ? ballRad : ballRad * 0.4;
      if (phase === "inside") ballToBot = 1500 * Math.PI * 0.006 * 0.006 * (Tb - Tbot) + omat.emissivity * SIGMA * (TbK4() - Math.pow(Tbot + K0, 4)) * obj.area * 0.25;
    }
    const dRim = (rimGain + Grw * (Twall - Trim) - cupLoss(Trim, Arim)) * dt;
    const dWall = (Grw * (Trim - Twall) + Gwb * (Tbot - Twall) + ballToWall - cupLoss(Twall, Awall)) * dt;
    const dBot = (Gwb * (Twall - Tbot) + ballToBot - cupLoss(Tbot, Math.PI * support.innerR * support.innerR)) * dt;
    Trim += dRim / (rimMass * smat.c);
    Twall += dWall / (wallMass * smat.c);
    Tbot += dBot / (botMass * smat.c);

    // cisim
    const exposedFrac = objAbove() && phase !== "drop" ? 0.6 : phase === "inside" ? 0.7 : 1;
    const lossObj = obj.area * exposedFrac * (omat.emissivity * SIGMA * (TbK4() - TaK4) + 12 * (Tb - Ta));
    Tb -= ((qToSheet + lossObj + ballToWall + ballToBot) * dt) / (m * omat.cOf(Tb));
  };

  // ------------------------------------------------ hasar / bozunma
  const decay = (time: number, dt: number) => {
    smoke = 0;
    flame = 0;
    let anyMelt = false;
    for (let i = 0; i < nr; i++) {
      if (colGone[i]) continue;
      const k0 = topK(i);
      for (let k = k0; k < nz; k++) {
        const j = idx(i, k);
        if (mat.charC != null && !charred[j] && T[j] >= mat.charC && pyroLeft[j] <= 0) {
          charred[j] = 1;
          ev(time, "komurlesme", T[j]);
        }
        if (mat.decompositionC != null && T[j] >= mat.decompositionC && pyroLeft[j] <= 0 && k === topK(i)) goneLayer[j] = 1;
        if (mat.liquidC != null && T[j] >= mat.liquidC) goneLayer[j] = 1;
        if (mat.meltC != null && T[j] >= mat.meltC) anyMelt = true;
        if (organic && mat.smokeC != null && T[j] > mat.smokeC) {
          const act = clamp((T[j] - mat.smokeC) / 120, 0, 1) * (charred[j] ? 0.35 : 1);
          smoke += (act * area[i]) / nz;
        }
      }
      // tutusma: oksijene acik yuzey
      if (mat.ignitionC != null && !burning[i] && !everBurn[i]) {
        const Ts = T[idx(i, Math.min(topK(i), nz - 1))];
        const Tbt = T[idx(i, nz - 1)];
        const hot = (exposedTop[i] && Ts >= mat.ignitionC) || (exposedBot[i] && Tbt >= mat.ignitionC);
        ignClock[i] = hot ? ignClock[i] + dt : Math.max(0, ignClock[i] - dt);
        if (hot && ignClock[i] >= (mat.ignitionDelay ?? 0)) {
          burning[i] = 1;
          everBurn[i] = 1;
          ev(time, "tutusma", Math.max(Ts, Tbt));
        }
      }
      if (burning[i]) {
        flame += area[i];
        if (mat.burnTime && mat.burnTime > 0) {
          burnClock[i] += dt;
          if (burnClock[i] >= mat.burnTime) {
            burning[i] = 0;
            for (let k = 0; k < nz; k++) goneLayer[idx(i, k)] = 1;
          }
        } else {
          // ahsap: kömür tabakasi yuzeyde yanar; alev, ust yuzey soguyunca soner
          const Ts = T[idx(i, Math.min(topK(i), nz - 1))];
          if (Ts < (mat.ignitionC ?? 300) - 60) burning[i] = 0;
        }
      }
      if (topK(i) >= nz) colGone[i] = 1;
    }
    if (anyMelt) ev(time, "erime");
    // merkezden itibaren kesintisiz kayip = delik
    let h = 0;
    for (let i = 0; i < nr; i++) {
      if (colGone[i]) h = (i + 1) * dr;
      else break;
    }
    if (h > holeR) {
      if (holeR === 0) ev(time, "delik", h);
      holeR = h;
    }
    const Aref = Math.PI * 0.03 * 0.03;
    smoke /= Aref;
    flame /= Aref;
    if (smoke > 0.03) ev(time, "duman", smoke);
    cumSmoke += smoke * dt;
    cumFlame += flame * dt;
    if (mat.softeningC != null && maxTop >= mat.softeningC) ev(time, "yumusama", maxTop);
  };

  /** seramik / gevrek: isil gerilme (sicak bolge cemberi + kalinlik yonu dogrusal olmayan dagilim) */
  const thermalStress = (p: P) => {
    if (mat.mech !== "gevrek") return 0;
    const coef = (mat.E * mat.alpha) / (1 - mat.nu);
    const core = Math.max(p.rcEff, 0.004) + 0.004;
    let Tc = 0;
    let nc = 0;
    let Tr = 0;
    let nrg = 0;
    for (let i = 0; i < nr; i++) {
      let avg = 0;
      for (let k = 0; k < nz; k++) avg += T[idx(i, k)];
      avg /= nz;
      if (rC[i] <= core) {
        Tc += avg * area[i];
        nc += area[i];
      } else if (rC[i] <= 2.2 * core) {
        Tr += avg * area[i];
        nrg += area[i];
      }
    }
    const s1 = nc && nrg ? 0.5 * mat.E * mat.alpha * (Tc / nc - Tr / nrg) : 0;
    // kalinlik yonu: merkez kolonda dogrusal fit disindaki kisim
    let s2 = 0;
    if (nz > 2) {
      let Tm = 0;
      let M = 0;
      for (let k = 0; k < nz; k++) {
        const z = (k + 0.5) * dz - t / 2;
        Tm += T[idx(0, k)];
        M += T[idx(0, k)] * z;
      }
      Tm /= nz;
      const zz = (nz * nz - 1) * dz * dz / 12;
      const slope = M / nz / zz;
      for (let k = 0; k < nz; k++) {
        const z = (k + 0.5) * dz - t / 2;
        const lin = Tm + slope * z;
        s2 = Math.max(s2, coef * (lin - T[idx(0, k)]));
      }
    }
    return Math.max(0, s1, s2);
  };

  // ------------------------------------------------ kayit
  const maxSamples = 6000;
  const samples = new Float32Array(maxSamples * STRIDE);
  let count = 0;
  let lastRec = -1;
  const record = (time: number) => {
    if (count >= maxSamples) return;
    const o = count * STRIDE;
    let mt = Ta;
    let mb = Ta;
    let charC = 0;
    for (let i = 0; i < nr; i++) {
      if (colGone[i]) continue;
      mt = Math.max(mt, T[idx(i, Math.min(topK(i), nz - 1))]);
      mb = Math.max(mb, T[idx(i, nz - 1)]);
    }
    if (!colGone[0]) for (let k = 0; k < nz; k++) if (charred[idx(0, k)] || goneLayer[idx(0, k)]) charC += dz;
    maxTop = Math.max(maxTop, mt);
    maxBot = Math.max(maxBot, mb);
    samples[o + S.t] = time;
    samples[o + S.y] = y;
    samples[o + S.Tb] = Tb;
    samples[o + S.w] = phase === "drop" ? wp : objAbove() ? Math.max(wp, y) : wp;
    samples[o + S.wp] = wp;
    samples[o + S.hole] = holeR;
    samples[o + S.tear] = tearR;
    samples[o + S.crack] = cracked;
    samples[o + S.rc] = rc;
    samples[o + S.Tmax] = mt;
    samples[o + S.smoke] = smoke;
    samples[o + S.flame] = flame;
    samples[o + S.cupT] = Trim;
    samples[o + S.cupState] = cupState;
    samples[o + S.F] = F;
    samples[o + S.util] = util;
    samples[o + S.char] = charC;
    samples[o + S.cumSmoke] = cumSmoke;
    samples[o + S.cumFlame] = cumFlame;
    samples[o + S.Tbot] = mb;
    samples[o + S.sigTh] = sigTh / 1e6;
    samples[o + S.cupWallT] = Twall;
    for (let q = 0; q < NR_OUT; q++) {
      const r = ((q + 0.5) / NR_OUT) * half;
      const i = Math.min(nr - 1, Math.floor(r / dr));
      const k0 = topK(i);
      samples[o + NS + q] = colGone[i] ? Ta : T[idx(i, Math.min(k0, nz - 1))];
      let cf = 0;
      for (let k = 0; k < nz; k++) if (charred[idx(i, k)] || goneLayer[idx(i, k)]) cf++;
      samples[o + NS + NR_OUT + q] = colGone[i] ? 2 : cf / nz + (burning[i] ? 0.001 : 0);
    }
    count++;
    lastRec = time;
  };

  // ------------------------------------------------ bardak kontrolleri
  const cupThermalCheck = (time: number) => {
    if (!smat.glass || cupState === 2) return;
    const s = 0.5 * thermalCoef * Math.abs(Trim - Twall);
    const s2 = 0.5 * thermalCoef * Math.abs(Tbot - Twall);
    const sm = Math.max(s, s2);
    if (sm > smat.strength * 1.8) {
      cupState = 2;
      cupTime = time;
      cupDetail = "ısıl şok (ağız–gövde sıcaklık farkı)";
      ev(time, "bardak-kirik", sm / 1e6);
    } else if (sm > smat.strength && cupState === 0) {
      cupState = 1;
      cupTime = time;
      cupDetail = "ısıl gerilme çatlağı (ağız bölgesi)";
      ev(time, "bardak-catlak", sm / 1e6);
    }
  };
  const cupImpactRim = (time: number, force: number) => {
    if (!smat.glass || cupState === 2) return;
    // agiz cevresine yayilan yuk; oturma duzensizligi icin Kt = 3, cekmeye donusum 0.3
    const s = (3 * 0.3 * force) / (2 * Math.PI * a * support.wall);
    if (s > smat.strength) {
      cupState = s > 1.8 * smat.strength ? 2 : 1;
      cupTime = time;
      cupDetail = "darbe yükü (bardak ağzı)";
      ev(time, cupState === 2 ? "bardak-kirik" : "bardak-catlak", s / 1e6);
    }
  };
  const cupLanding = (time: number, vImp: number) => {
    ev(time, "bardak-carpma", vImp);
    if (!smat.glass) return;
    if (cupState === 2) return;
    // Hertz temas: kure – cam taban (taban tezgaha oturur)
    const Es = 1 / ((1 - smat.nu * smat.nu) / smat.E + 0.91 / 200e9);
    const Req = sphere ? R : 0.5;
    const KH = (4 / 3) * Es * Math.sqrt(Req);
    const Ek = 0.5 * m * vImp * vImp + W * 0.0;
    const delta = Math.pow((Ek * 5) / (2 * KH), 0.4);
    const Fh = KH * Math.pow(delta, 1.5);
    const aH = Math.sqrt(Req * delta);
    const p0 = (3 * Fh) / (2 * Math.PI * aH * aH);
    const sHertz = ((1 - 2 * smat.nu) / 3) * p0;
    // temas yuzey sicakligi (effuzivite): ani isil sok
    const eObj = Math.sqrt(omat.kOf(Tb) * omat.rho * omat.cOf(Tb));
    const eG = Math.sqrt(smat.k * smat.rho * smat.c);
    const Tc = (eObj * Tb + eG * Tbot) / (eObj + eG);
    const sTh = thermalCoef * (Tc - Tbot);
    const hertzFail = sHertz > 2.5 * smat.strength; // Hertz koni catlagi esigi (yuzey kusuru)
    const thFail = sTh > smat.strength;
    if (hertzFail || thFail) {
      cupState = 2;
      cupTime = time;
      cupDetail = hertzFail && thFail ? "darbe + ısıl şok (taban)" : hertzFail ? "darbe (Hertz koni çatlağı, taban)" : `ısıl şok (temas ${Math.round(Tc)} °C)`;
      ev(time, "bardak-kirik", Math.max(sHertz, sTh) / 1e6);
    }
  };

  // ------------------------------------------------ basarisizlik
  const fail = (time: number, kind: typeof failKind, note: string) => {
    if (failTime != null) return;
    failTime = time;
    failKind = kind;
    failNote = note;
    if (kind === "yirtilma") {
      tearR = Math.max(obj.halfWidth * 1.05, rc * 1.4);
      ev(time, "yirtilma", tearR);
    } else if (kind === "kirilma") {
      cracked = 1;
      ev(time, "catlak", util);
    }
    phase = "fall";
    fallStart = time;
    yFall0 = Math.max(0, y);
    vFall0 = Math.max(0, v);
    ev(time, "dusus");
    testEnd = Math.min(inp.maxTime + 6, time + 3.2);
  };

  // ------------------------------------------------ ana dongu
  let time = 0;
  const postTime = 3;
  record(0);
  let settled = 0;
  let p = props();
  while (time < testEnd + postTime - 1e-9) {
    const inDyn = phase === "drop" || phase === "dyn";
    const dt = inDyn ? Math.min(0.002, dtT) : ph() === "fall" ? Math.min(0.004, dtT) : Math.min(dtT, time < 2 ? 0.01 : 0.02);
    // ---- mekanik
    if (inDyn) {
      p = props();
      const dtM = 2e-5;
      const steps = Math.round(dt / dtM);
      for (let s = 0; s < steps; s++) {
        if (phase === "drop") {
          v += G * dtM;
          y += v * dtM;
          if (y >= 0) {
            phase = "dyn";
            contactTime = time + s * dtM;
            ev(contactTime, "temas", v);
          }
          continue;
        }
        const d = y - wp;
        let force = Fel(p, d);
        const fp = Fp(p, y);
        if (force > fp && y > 0) {
          force = fp;
          const de = invMono((x) => Fel(p, x), fp, Math.max(1e-6, p.te * 40 + 0.2));
          if (Number.isFinite(de)) {
            const nwp = y - de;
            if (nwp > wp) {
              if (wp === 0 && nwp > 1e-5) ev(time, "akma", force);
              wp = nwp;
            }
          }
        }
        const kEff = p.kb * (1 + 1.32 * (Math.max(d, 0) / p.te) ** 2) + 1;
        const damp = d > 0 ? 2 * 0.12 * Math.sqrt(m * kEff) * v : 0;
        F = Math.max(0, force);
        const acc = G - (F + damp) / m;
        v += acc * dtM;
        y += v * dtM;
        peakF = Math.max(peakF, F);
        if (s % 25 === 0) {
          rc = contactRadius(p, F, y);
          const c = check(p, y, F);
          util = c.u;
          maxUtil = Math.max(maxUtil, util);
          if (c.kind) {
            fail(time + s * dtM, c.kind, c.kind === "yirtilma" ? "darbe / yük altında yırtılma" : "darbe sırasında eğilme kırılması");
            break;
          }
        }
      }
      if (phase === "dyn") {
        if (F > 0) cupImpactRim(time, peakF);
        if (time - contactTime > 0.25 && Math.abs(v) < 0.02) settled++;
        if (settled > 5 || time - contactTime > 0.6) {
          phase = "static";
          v = 0;
        }
      }
    } else if (phase === "static") {
      p = props();
      sigTh = thermalStress(p);
      maxSigTh = Math.max(maxSigTh, sigTh);
      // denge: min(Fel(y-wp), Fp(y)) = W
      const de = invMono((x) => Fel(p, x), W, Math.max(1e-6, p.te * 60 + 0.3));
      let yy = wp + (Number.isFinite(de) ? de : 1);
      if (Fp(p, yy) < W) {
        const yp = invMono((x) => Fp(p, x), W, 1.0);
        if (!Number.isFinite(yp) || yp > floorDepth) {
          yy = floorDepth;
          util = 99;
        } else {
          yy = yp;
          const de2 = Number.isFinite(de) ? de : 0;
          if (yy - de2 > wp) {
            if (wp === 0 && yy - de2 > 1e-5) ev(time, "akma", W);
            wp = yy - de2;
          }
        }
      }
      // delik uzerinde oturan kure biraz daha asagi iner
      if (sphere && holeR > 0) yy += R - Math.sqrt(Math.max(0, R * R - Math.min(holeR, R) ** 2));
      y = Math.max(y, yy);
      F = W;
      rc = contactRadius(p, F, y);
      const c = check(p, y, F);
      util = Math.max(c.u, util === 99 ? 99 : 0);
      maxUtil = Math.max(maxUtil, Math.min(util, 50));
      if (c.kind || util >= 99) {
        const charred = p.intactMin < 0.75;
        const kindF = c.kind === "kirilma" ? (mat.mech === "ahsap" && charred ? "cokme" : "kirilma") : "yirtilma";
        const note =
          c.kind === "kirilma"
            ? mat.mech === "ahsap" && charred
              ? "kömürleşen kesit yükü taşıyamadı"
              : sigTh > 0.3 * p.su
                ? "ısıl gerilme + yük ile kırılma"
                : "yük altında eğilme kırılması"
            : maxTop >= (mat.meltC ?? 1e9)
              ? "erime bölgesinde yırtılma"
              : mat.softeningC != null && maxTop > mat.softeningC
                ? "yumuşayıp aşırı uzama ile yırtıldı"
                : "aşırı uzama ile yırtılma";
        if (kindF === "cokme") {
          cracked = 1;
          ev(time, "catlak", util);
        }
        fail(time, kindF === "cokme" ? "cokme" : (kindF as "kirilma" | "yirtilma"), note);
      } else if (holeR >= (sphere ? 0.97 * R : obj.halfWidth)) {
        fail(time, "delik", mat.meltC != null && maxTop >= mat.meltC ? "eriyerek delindi" : mat.category === "kagit" ? "yanarak delindi" : "ısıl bozunma ile delindi");
      }
    } else if (ph() === "fall") {
      const tf = time - (fallStart ?? time);
      v = vFall0 + G * tf;
      y = yFall0 + vFall0 * tf + 0.5 * G * tf * tf;
      F = 0;
      const land = floorDepth - (sphere ? 0 : 0);
      if (y >= land) {
        y = land;
        landTime = time;
        phase = "inside";
        cupLanding(time, v);
        v = 0;
      }
    }
    // ---- isil
    if (!(cracked && (ph() === "fall" || ph() === "inside"))) {
      thermal(dt);
      decay(time, dt);
    } else {
      // kirik parcalar bardaga dustu: yalnizca cisim ve bardak
      const exposed = obj.area * 0.7;
      Tb -= ((exposed * (omat.emissivity * SIGMA * (TbK4() - TaK4) + 12 * (Tb - Ta))) * dt) / (m * omat.cOf(Tb));
      smoke = Math.max(0, smoke - dt * 0.8);
      flame = Math.max(0, flame - dt * 2);
      cumSmoke += smoke * dt;
      cumFlame += flame * dt;
      if (phase === "inside") {
        const gain = omat.emissivity * SIGMA * (TbK4() - Math.pow(Twall + K0, 4)) * obj.area * 0.4;
        Twall += (gain * dt) / (wallMass * smat.c);
      }
    }
    cupThermalCheck(time);
    maxSag = Math.max(maxSag, objAbove() ? Math.max(0, y) : wp);
    time += dt;
    const recEvery = ph() === "drop" || ph() === "dyn" ? 0.002 : ph() === "fall" ? 0.004 : time < 3 ? 0.02 : time < 15 ? 0.05 : 0.1;
    if (time - lastRec >= recEvery - 1e-9) record(time);
    if (!ended && time >= testEnd) {
      ended = true;
      ev(time, "son");
    }
  }

  // ------------------------------------------------ sonuc
  let result: ResultKind;
  let resultDetail: string;
  const permMm = wp * 1000;
  if (failTime != null) {
    result = (failKind as string) === "kirilma" ? "KIRILDI" : "DELİNDİ";
    resultDetail = failNote;
  } else if (permMm > Math.max(2, 0.5 * t * 1000) || (mat.softeningC != null && maxTop > mat.softeningC && permMm > 1)) {
    result = "DEFORME OLDU";
    resultDetail = `kalıcı çökme ${permMm.toFixed(1)} mm`;
  } else {
    result = "DAYANDI";
    let charMm = 0;
    for (let k = 0; k < nz; k++) if (charred[idx(0, k)]) charMm += dz * 1000;
    resultDetail = charMm > 0.05 ? `yüzey kömürleşmesi ${charMm.toFixed(1)} mm` : `en yüksek yüzey ${Math.round(maxTop)} °C`;
  }
  const cup: CupKind = cupState === 2 ? "KIRILDI" : cupState === 1 ? "ÇATLADI" : "SAĞLAM";
  let charMm = 0;
  for (let k = 0; k < nz; k++) if (charred[idx(0, k)] || goneLayer[idx(0, k)]) charMm += dz * 1000;
  events.sort((x, y2) => x.t - y2.t);

  return {
    samples: samples.slice(0, count * STRIDE),
    count,
    events,
    result,
    resultDetail,
    failTime,
    fallStart,
    landTime,
    cup,
    cupDetail: cupDetail || (smat.glass ? "ısıl ve mekanik gerilme dayanım altında" : "metal destek"),
    cupTime,
    contactTime,
    testEnd,
    simEnd: time,
    stats: {
      peakForce: peakF,
      maxTop,
      maxBottom: maxBot,
      maxSagMm: maxSag * 1000,
      permanentSagMm: permMm,
      charDepthMm: charMm,
      finalTb: Tb,
      maxUtil,
      maxThermalStressMPa: maxSigTh / 1e6,
    },
  };
};
