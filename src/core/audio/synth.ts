/**
 * Kucuk, bagimsiz ses sentez kutuphanesi (yalnizca Node). Disaridan ses
 * dosyasi gerekmez: tum sesler prosedurel olarak uretilir, bu yuzden telif
 * sorunu yoktur ve fizik olaylarina ornek-hassasiyetinde senkronlanir.
 */
import { writeFileSync } from "node:fs";
import { Rng } from "../rng";

export const SR = 48000;

export class Mixer {
  readonly L: Float32Array;
  readonly R: Float32Array;
  constructor(readonly duration: number) {
    const n = Math.ceil(duration * SR) + SR;
    this.L = new Float32Array(n);
    this.R = new Float32Array(n);
  }

  /** mono sesi verilen zamana, kazanc ve pan (-1..1) ile ekler */
  add(t: number, buf: Float32Array, gain: number, pan = 0) {
    const start = Math.round(t * SR);
    const p = Math.max(-1, Math.min(1, pan));
    const gl = Math.cos(((p + 1) * Math.PI) / 4) * gain;
    const gr = Math.sin(((p + 1) * Math.PI) / 4) * gain;
    for (let i = 0; i < buf.length; i++) {
      const j = start + i;
      if (j < 0) continue;
      if (j >= this.L.length) break;
      this.L[j] += buf[i] * gl;
      this.R[j] += buf[i] * gr;
    }
  }

  addStereo(t: number, l: Float32Array, r: Float32Array, gain: number) {
    const start = Math.round(t * SR);
    for (let i = 0; i < l.length; i++) {
      const j = start + i;
      if (j < 0 || j >= this.L.length) continue;
      this.L[j] += l[i] * gain;
      this.R[j] += r[i] * gain;
    }
  }

  /** yumusak limitleyici + tepe normalizasyonu */
  master(targetPeakDb = -1, drive = 1.6) {
    const n = Math.ceil(this.duration * SR);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(this.L[i]), Math.abs(this.R[i]));
    const pre = peak > 0 ? 1 / peak : 1;
    const norm = Math.tanh(drive);
    let peak2 = 0;
    for (let i = 0; i < n; i++) {
      this.L[i] = Math.tanh(this.L[i] * pre * drive) / norm;
      this.R[i] = Math.tanh(this.R[i] * pre * drive) / norm;
      peak2 = Math.max(peak2, Math.abs(this.L[i]), Math.abs(this.R[i]));
    }
    const g = 10 ** (targetPeakDb / 20) / (peak2 || 1);
    // bas/son yumusak gecis
    const fade = Math.round(0.02 * SR);
    for (let i = 0; i < n; i++) {
      let f = g;
      if (i < fade) f *= i / fade;
      if (i > n - fade * 10) f *= Math.max(0, (n - i) / (fade * 10));
      this.L[i] *= f;
      this.R[i] *= f;
    }
  }

  writeWav(path: string) {
    const n = Math.ceil(this.duration * SR);
    const buf = Buffer.alloc(44 + n * 4);
    buf.write("RIFF", 0);
    buf.writeUInt32LE(36 + n * 4, 4);
    buf.write("WAVE", 8);
    buf.write("fmt ", 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(2, 22);
    buf.writeUInt32LE(SR, 24);
    buf.writeUInt32LE(SR * 4, 28);
    buf.writeUInt16LE(4, 32);
    buf.writeUInt16LE(16, 34);
    buf.write("data", 36);
    buf.writeUInt32LE(n * 4, 40);
    for (let i = 0; i < n; i++) {
      buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, this.L[i])) * 32767), 44 + i * 4);
      buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, this.R[i])) * 32767), 46 + i * 4);
    }
    writeFileSync(path, buf);
  }
}

// ------------------------------------------------------------------ primitifler

/** sonumlu sinus parcaciklari toplami (cam, metal, zil sesleri) */
export const modal = (partials: { f: number; a: number; tau: number }[], dur: number, attack = 0.0008): Float32Array => {
  const n = Math.ceil(dur * SR);
  const out = new Float32Array(n);
  const att = Math.max(1, Math.round(attack * SR));
  for (const p of partials) {
    if (p.f >= SR / 2) continue;
    const w = (2 * Math.PI * p.f) / SR;
    const decay = Math.exp(-1 / (p.tau * SR));
    let env = p.a;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const a = i < att ? i / att : 1;
      out[i] += Math.sin(ph) * env * a;
      ph += w;
      env *= decay;
    }
  }
  return out;
};

/** filtreli gurultu patlamasi */
export const noiseBurst = (rng: Rng, dur: number, opts: { tau: number; lp?: number; hp?: number; attack?: number }): Float32Array => {
  const n = Math.ceil(dur * SR);
  const out = new Float32Array(n);
  const decay = Math.exp(-1 / (opts.tau * SR));
  const aLp = opts.lp ? 1 - Math.exp((-2 * Math.PI * opts.lp) / SR) : 1;
  const aHp = opts.hp ? Math.exp((-2 * Math.PI * opts.hp) / SR) : 0;
  const att = Math.max(1, Math.round((opts.attack ?? 0.0005) * SR));
  let env = 1;
  let lp = 0;
  let hpPrevIn = 0;
  let hp = 0;
  for (let i = 0; i < n; i++) {
    const x = rng.next() * 2 - 1;
    lp += (x - lp) * aLp;
    hp = aHp * (hp + lp - hpPrevIn);
    hpPrevIn = lp;
    const y = opts.hp ? hp : lp;
    out[i] = y * env * (i < att ? i / att : 1);
    env *= decay;
  }
  return out;
};

export const mixInto = (a: Float32Array, b: Float32Array, gain = 1, offset = 0) => {
  for (let i = 0; i < b.length && i + offset < a.length; i++) a[i + offset] += b[i] * gain;
  return a;
};

/** yumusak pad akoru (arka plan) */
export const pad = (freqs: number[], dur: number, opts: { attack: number; release: number; bright?: number }): Float32Array => {
  const n = Math.ceil(dur * SR);
  const out = new Float32Array(n);
  const bright = opts.bright ?? 0.25;
  for (const f of freqs) {
    for (const det of [-0.12, 0, 0.11]) {
      const w = (2 * Math.PI * f * 2 ** (det / 12)) / SR;
      let ph = det * 10;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const env = Math.min(1, t / opts.attack) * Math.min(1, (dur - t) / opts.release);
        out[i] += (Math.sin(ph) + bright * Math.sin(2 * ph) * 0.5 + bright * 0.2 * Math.sin(3 * ph)) * env;
        ph += w;
      }
    }
  }
  const g = 1 / (freqs.length * 3);
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
};

export const midi = (m: number) => 440 * 2 ** ((m - 69) / 12);
