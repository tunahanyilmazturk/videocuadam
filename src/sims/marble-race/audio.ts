/**
 * Marble Race ses tasarimi: fizik olaylarindan ornek-hassasiyetinde senkron
 * ASMR sesleri + hafif ambiyans pad + bitis/kutlama efektleri.
 * Kamera konumuna gore mesafe zayiflamasi ve stereo pan uygulanir.
 */
import { midi, Mixer, mixInto, modal, noiseBurst, pad, SR } from "../../core/audio/synth";
import { Rng } from "../../core/rng";
import { simTimeAt, type Timeline, videoTimesOf } from "../../core/timeline";
import type { ImpactEvent } from "./bake";
import type { MarbleRaceConfig } from "./config";
import { CAM_STRIDE, type MarbleSampler } from "./run";
import type { TrackSpec } from "./track/types";
import { GATE_TIME } from "./track/generator";
import { dramaTimes } from "./drama";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

type V = [number, number, number];

export const synthesizeAudio = (opts: {
  seed: string;
  cfg: MarbleRaceConfig;
  track: TrackSpec;
  timeline: Timeline;
  camera: Float32Array;
  fps: number;
  frames: number;
  sampler: MarbleSampler;
  impacts: ImpactEvent[];
  finishTimes: (number | null)[];
  leadChanges: { t: number; m: number }[];
  outPath: string;
}) => {
  const { cfg, timeline, camera, fps, frames, sampler } = opts;
  const A = cfg.audio;
  const rng = new Rng(`${opts.seed}|audio`);
  const mix = new Mixer(frames / fps);

  const camAt = (vt: number) => {
    const f = Math.max(0, Math.min(frames - 1, Math.round(vt * fps)));
    const o = f * CAM_STRIDE;
    return { pos: [camera[o], camera[o + 1], camera[o + 2]] as V, tgt: [camera[o + 3], camera[o + 4], camera[o + 5]] as V };
  };
  /** kameraya gore kazanc ve pan */
  const spatial = (p: V, vt: number) => {
    const { pos, tgt } = camAt(vt);
    const fx = tgt[0] - pos[0];
    const fz = tgt[2] - pos[2];
    const fl = Math.hypot(fx, fz) || 1;
    const rx = -fz / fl;
    const rz = fx / fl;
    const dx = p[0] - pos[0];
    const dy = p[1] - pos[1];
    const dz = p[2] - pos[2];
    const d = Math.hypot(dx, dy, dz);
    const gain = 1 / (1 + (d / 9) ** 2);
    const pan = Math.max(-0.6, Math.min(0.6, ((dx * rx + dz * rz) / (d || 1)) * 0.8));
    return { gain, pan };
  };

  const raceEnd = timeline.parts.find((p) => p.phase === "celebration")?.videoStart ?? timeline.duration;

  // ---------------------------------------------------------- carpismalar
  let budget = 0;
  let lastBudgetT = 0;
  for (const e of opts.impacts) {
    for (const occ of videoTimesOf(timeline, e.t)) {
      if (occ.videoT >= raceEnd) continue;
      // yogunluk sinirlayici: cok kalabalik anlarda sesleri seyrelt
      budget = Math.max(0, budget - (occ.videoT - lastBudgetT) * 90);
      lastBudgetT = occ.videoT;
      if (budget > 14 && e.dv < 2.5) continue;
      budget++;
      const { gain, pan } = spatial(e.p, occ.videoT);
      if (gain < 0.02) continue;
      const slow = occ.rate < 1;
      const pitch = slow ? 0.72 : 1;
      const tauK = slow ? 2.2 : 1;
      const str = Math.min(1.4, (e.dv / 3.5) ** 0.8);
      const r = rng.fork(`i${e.t}:${e.m}`);
      let buf: Float32Array;
      let g = 1;
      switch (e.kind) {
        case "marble": {
          const f0 = r.range(2900, 4300) * pitch;
          buf = modal(
            [
              { f: f0, a: 1, tau: 0.022 * tauK },
              { f: f0 * 2.31, a: 0.45, tau: 0.012 * tauK },
              { f: f0 * 0.61, a: 0.35, tau: 0.03 * tauK },
            ],
            0.14 * tauK,
          );
          mixInto(buf, noiseBurst(r, 0.006, { tau: 0.0012, hp: 3000 }), 0.5);
          g = 0.5;
          break;
        }
        case "metal": {
          const f0 = r.range(1250, 2100) * pitch;
          buf = modal(
            [
              { f: f0, a: 1, tau: 0.22 * tauK },
              { f: f0 * 2.76, a: 0.5, tau: 0.12 * tauK },
              { f: f0 * 5.4, a: 0.25, tau: 0.06 * tauK },
              { f: f0 * 8.93, a: 0.12, tau: 0.03 * tauK },
            ],
            0.6 * tauK,
          );
          g = 0.32;
          break;
        }
        case "glass": {
          const f0 = r.range(1700, 2400) * pitch;
          buf = modal(
            [
              { f: f0, a: 1, tau: 0.05 * tauK },
              { f: f0 * 1.93, a: 0.4, tau: 0.03 * tauK },
            ],
            0.2 * tauK,
          );
          g = 0.35;
          break;
        }
        case "rubber": {
          buf = modal([{ f: r.range(140, 200) * pitch, a: 1, tau: 0.04 * tauK }], 0.15 * tauK, 0.002);
          mixInto(buf, noiseBurst(r, 0.03, { tau: 0.008, lp: 900 }), 0.6);
          g = 0.6;
          break;
        }
        default: {
          // parkur: sicak plastik/ahsap "tok"
          const f0 = r.range(850, 1350) * pitch;
          buf = modal(
            [
              { f: f0, a: 0.8, tau: 0.014 * tauK },
              { f: f0 * 1.7, a: 0.3, tau: 0.008 * tauK },
              { f: r.range(190, 260) * pitch, a: 0.9, tau: 0.025 * tauK },
            ],
            0.1 * tauK,
            0.0015,
          );
          mixInto(buf, noiseBurst(r, 0.02, { tau: 0.004, lp: 2500 }), 0.4);
          g = 0.42;
        }
      }
      mix.add(occ.videoT, buf, g * str * gain * A.impacts, pan);
    }
  }

  // ---------------------------------------------------------- yuvarlanma
  {
    const n = Math.ceil(raceEnd * SR);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const hop = Math.round(SR / fps);
    let prev = sampler.at(0);
    let lp1 = 0;
    let lp2 = 0;
    let brown = 0;
    let gainS = 0;
    let panS = 0;
    let cutS = 400;
    const nr = new Rng(`${opts.seed}|roll`);
    for (let f = 0; f * hop < n; f++) {
      const vt = f / fps;
      const { t, part } = simTimeAt(timeline, vt);
      const dtS = Math.max(1e-4, part.rate / fps);
      const cur = sampler.at(t);
      let energy = 0;
      let panAcc = 0;
      let speedAcc = 0;
      for (let m = 0; m < sampler.N; m++) {
        const p: V = [cur.pos[m * 3], cur.pos[m * 3 + 1], cur.pos[m * 3 + 2]];
        const v = Math.hypot(p[0] - prev.pos[m * 3], p[1] - prev.pos[m * 3 + 1], p[2] - prev.pos[m * 3 + 2]) / dtS;
        const sp = Math.min(14, v) * part.rate;
        const { gain, pan } = spatial(p, vt);
        const e = sp * gain;
        energy += e;
        panAcc += pan * e;
        speedAcc += gain;
      }
      prev = { pos: cur.pos.slice(), quat: cur.quat, s: cur.s };
      const targetGain = Math.min(1.2, Math.sqrt(energy) * 0.22);
      const targetPan = energy > 0 ? panAcc / energy : 0;
      const avgSpeed = energy / Math.max(1e-3, speedAcc);
      const targetCut = 250 + Math.min(1500, avgSpeed * 110);
      for (let i = 0; i < hop && f * hop + i < n; i++) {
        gainS += (targetGain - gainS) * 0.0008;
        panS += (targetPan - panS) * 0.0005;
        cutS += (Math.min(1800, targetCut) - cutS) * 0.0005;
        const x = nr.next() * 2 - 1;
        brown = brown * 0.985 + x * 0.12;
        const a = 1 - Math.exp((-2 * Math.PI * cutS) / SR);
        lp1 += (brown + x * 0.05 - lp1) * a;
        lp2 += (lp1 - lp2) * a;
        // hafif tanecikli doku
        const grain = 1 + 0.25 * Math.sin((f * hop + i) * 0.0021) * (nr.next() - 0.5);
        const y = lp2 * gainS * grain;
        const pl = Math.cos(((panS + 1) * Math.PI) / 4);
        const pr = Math.sin(((panS + 1) * Math.PI) / 4);
        L[f * hop + i] = y * pl;
        R[f * hop + i] = y * pr;
      }
    }
    mix.addStereo(0, L, R, 0.9 * A.rolling);
  }

  // ---------------------------------------------------------- giris: geri sayim
  const introPart = timeline.parts.find((p) => p.phase === "intro");
  if (introPart) {
    const I = introPart.videoEnd;
    // acilis: kisa, derin vurgu (ilk kare hareketli olsun)
    const hit = modal([{ f: 55, a: 1, tau: 0.45 }, { f: 110, a: 0.4, tau: 0.25 }, { f: 2400, a: 0.04, tau: 0.03 }], 1.2, 0.004);
    mix.add(0.02, hit, 0.26, 0);
    // 3-2-1 tiklari (son giris saniyesinde)
    [3, 2, 1].forEach((_, i) => {
      const tick = modal([{ f: midi(79), a: 1, tau: 0.09 }, { f: midi(79) * 2.01, a: 0.35, tau: 0.05 }], 0.3, 0.002);
      mix.add(I - 1.08 + i * 0.36, tick, 0.16, 0);
    });
  }

  // ---------------------------------------------------------- kapi + baslangic
  {
    // GATE_TIME simulasyon zamanidir; giris varsa videoda daha gec duser
    const gateV = videoTimesOf(timeline, GATE_TIME)[0]?.videoT ?? GATE_TIME;
    const r = rng.fork("gate");
    const clack = modal(
      [
        { f: 620, a: 1, tau: 0.03 },
        { f: 1710, a: 0.5, tau: 0.02 },
        { f: 140, a: 0.8, tau: 0.06 },
      ],
      0.3,
    );
    mixInto(clack, noiseBurst(r, 0.08, { tau: 0.015, lp: 4000 }), 0.6);
    mix.add(gateV, clack, 0.55, 0);
    // "GO" sinyali: yumusak cift ton
    const go = modal(
      [
        { f: midi(84), a: 1, tau: 0.25 },
        { f: midi(91), a: 0.6, tau: 0.2 },
        { f: midi(96), a: 0.3, tau: 0.12 },
      ],
      0.8,
    );
    mix.add(gateV, go, 0.22, 0);
  }

  // ---------------------------------------------------------- lider degisimleri
  for (const lc of opts.leadChanges) {
    for (const occ of videoTimesOf(timeline, lc.t)) {
      if (occ.videoT < 1 || occ.videoT >= raceEnd) continue;
      const blip = modal(
        [
          { f: midi(88), a: 1, tau: 0.08 },
          { f: midi(95), a: 0.5, tau: 0.06 },
        ],
        0.3,
      );
      mix.add(occ.videoT, blip, 0.12, 0.3);
    }
  }

  // ---------------------------------------------------------- yavas cekim gecisi
  const slow = timeline.parts.find((p) => p.phase === "slowmo");
  if (slow) {
    const r = rng.fork("whoosh");
    const dur = 1.1;
    const w = noiseBurst(r, dur, { tau: 10, lp: 1800 });
    for (let i = 0; i < w.length; i++) {
      const x = i / w.length;
      w[i] *= Math.sin(Math.PI * x) ** 2;
    }
    mix.add(slow.videoStart - 0.5, w, 0.5, 0);
    const boom = modal([{ f: 55, a: 1, tau: 0.5 }, { f: 82, a: 0.5, tau: 0.3 }], 1.6, 0.01);
    mix.add(slow.videoStart, boom, 0.25, 0);
  }

  // ---------------------------------------------------------- bitis zilleri
  const winT = Math.min(...opts.finishTimes.filter((x): x is number => x != null));
  opts.finishTimes.forEach((ft, m) => {
    if (ft == null) return;
    for (const occ of videoTimesOf(timeline, ft)) {
      if (occ.videoT >= raceEnd) continue;
      const first = ft === winT;
      const notes = first ? [84, 88, 91, 96] : [91];
      const bell = modal(
        notes.flatMap((n, i) => [
          { f: midi(n), a: 1 - i * 0.12, tau: first ? 1.4 : 0.35 },
          { f: midi(n) * 2.01, a: 0.3, tau: first ? 0.6 : 0.15 },
        ]),
        first ? 3 : 0.8,
      );
      mix.add(occ.videoT, bell, first ? 0.2 : 0.08, first ? 0 : 0.2);
      if (first) {
        const crowd = noiseBurst(rng.fork(`fin${m}`), 2.5, { tau: 0.9, lp: 3000, hp: 400, attack: 0.15 });
        mix.add(occ.videoT, crowd, 0.1, 0);
      }
    }
  });

  // ---------------------------------------------------------- kutlama
  const cel = timeline.parts.find((p) => p.phase === "celebration");
  if (cel) {
    const t0 = cel.videoStart;
    const boom = modal([{ f: 48, a: 1, tau: 0.6 }, { f: 72, a: 0.6, tau: 0.4 }, { f: 3000, a: 0.05, tau: 0.02 }], 2, 0.004);
    mix.add(t0, boom, 0.3, 0);
    const arp = [72, 76, 79, 84, 88, 91, 96];
    arp.forEach((n, i) => {
      const b = modal(
        [
          { f: midi(n), a: 1, tau: 0.9 },
          { f: midi(n) * 2, a: 0.35, tau: 0.4 },
          { f: midi(n) * 3.01, a: 0.12, tau: 0.2 },
        ],
        2.2,
      );
      mix.add(t0 + 0.15 + i * 0.09, b, 0.1, (i / (arp.length - 1)) * 1.2 - 0.6);
    });
    // konfeti patlamalari
    const cr = rng.fork("confetti");
    for (let i = 0; i < 26; i++) {
      const tt = t0 + 0.1 + cr.range(0, 1.6) * cr.range(0.2, 1);
      const pop = noiseBurst(cr, 0.12, { tau: cr.range(0.01, 0.03), hp: cr.range(1500, 3500) });
      mix.add(tt, pop, cr.range(0.08, 0.2), cr.range(-0.8, 0.8));
    }
    // parilti
    const sh = new Float32Array(Math.round(SR * (cel.videoEnd - cel.videoStart)));
    for (let k = 0; k < 40; k++) {
      const b = modal([{ f: cr.range(3000, 7000), a: 1, tau: 0.12 }], 0.4);
      mixInto(sh, b, cr.range(0.1, 0.3), Math.round(cr.range(0.3, sh.length / SR - 0.5) * SR));
    }
    mix.add(t0, sh, 0.12, 0);
    const chord = pad([midi(60), midi(64), midi(67), midi(72)], cel.videoEnd - cel.videoStart, { attack: 0.05, release: 1.5, bright: 0.5 });
    mix.add(t0, chord, 0.35 * A.music, 0);
  }

  // ---------------------------------------------------------- ambiyans pad
  if (A.music > 0) {
    const chords = [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [48, 55, 60, 64],
      [55, 59, 62, 67],
    ];
    const len = 4;
    for (let t = 0, i = 0; t < raceEnd; t += len, i++) {
      const d = Math.min(len + 1.2, raceEnd - t + 0.4);
      const p = pad(chords[i % chords.length].map(midi), d, { attack: 1.2, release: 1.2 });
      mix.add(t, p, 0.16 * A.music, 0);
    }
    // finale dogru gerilim (yukselen gurultu)
    if (slow) {
      const dur = 2.5;
      const r = rng.fork("riser");
      const w = noiseBurst(r, dur, { tau: 100, lp: 6000, hp: 800 });
      for (let i = 0; i < w.length; i++) w[i] *= (i / w.length) ** 2;
      mix.add(slow.videoStart - dur, w, 0.12 * A.music, 0);
    }
  }

  // ---------------------------------------------------------- gala: ritim + final kalp atisi
  if (cfg.presentation.style === "gala" && A.music > 0) {
    const d = dramaTimes({ timeline, sampler, track: opts.track, finishTimes: opts.finishTimes, leadChanges: opts.leadChanges });
    const vol = A.music / 0.5;
    const gateV = videoTimesOf(timeline, GATE_TIME)[0]?.videoT ?? d.raceV;
    const end = (d.finalV ?? d.slowV) - 0.05;
    const kick = () => {
      const n = Math.round(SR * 0.34);
      const b = new Float32Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        ph += (2 * Math.PI * (44 + 95 * Math.exp(-t * 32))) / SR;
        b[i] = Math.sin(ph) * Math.exp(-t * 8.5) * Math.min(1, i / 40);
      }
      return b;
    };
    const K = kick();
    const roots = [57, 53, 48, 55];
    const br = rng.fork("beat");
    let v = gateV;
    let step = 0;
    while (v < end) {
      const k = clamp01((v - gateV) / Math.max(1, end - gateV));
      const bpm = 118 + 24 * k;
      const g = (0.55 + 0.45 * k) * vol;
      const onBeat = step % 2 === 0;
      const beatNo = Math.floor(step / 2) % 4;
      if (onBeat) mix.add(v, K, 0.34 * g, 0);
      if (onBeat && (beatNo === 1 || beatNo === 3) && k > 0.2) {
        const sn = noiseBurst(br, 0.16, { tau: 0.045, hp: 1300, lp: 7000 });
        mixInto(sn, modal([{ f: 190, a: 1, tau: 0.05 }], 0.16), 0.5);
        mix.add(v, sn, 0.13 * g, 0.05);
      }
      mix.add(v, noiseBurst(br, 0.05, { tau: onBeat ? 0.008 : 0.016, hp: 7500 }), (onBeat ? 0.03 : 0.055) * g, 0.25);
      if (k > 0.08) {
        const root = midi(roots[Math.floor(v / 4) % roots.length] - 24);
        const bass = modal(
          [
            { f: root, a: 1, tau: 0.14 },
            { f: root * 2, a: 0.45, tau: 0.09 },
            { f: root * 3, a: 0.2, tau: 0.05 },
          ],
          0.25,
          0.004,
        );
        mix.add(v, bass, 0.16 * g, 0);
      }
      v += 60 / bpm / 2;
      step++;
    }
    // ritim susar: finale geciste derin vurus
    if (d.finalV != null) {
      mix.add(d.finalV, modal([{ f: 41, a: 1, tau: 0.7 }, { f: 62, a: 0.5, tau: 0.35 }], 1.8, 0.004), 0.3 * vol, 0);
      for (const b of d.beats) {
        const lub = modal([{ f: 52, a: 1, tau: 0.07 }, { f: 78, a: 0.5, tau: 0.04 }], 0.3, 0.003);
        mix.add(b, lub, 0.42 * vol, 0);
        mix.add(b + 0.17, lub, 0.26 * vol, 0);
      }
    }
    // lider degisimi: kisa hava sesi
    for (const lv of d.leadVs) {
      const w = noiseBurst(br, 0.32, { tau: 10, hp: 900, lp: 5000 });
      for (let i = 0; i < w.length; i++) w[i] *= Math.sin((Math.PI * i) / w.length) ** 2;
      mix.add(lv - 0.12, w, 0.14 * vol, 0);
    }
  }

  mix.master(-1, 1.5);
  if (A.master !== 1) {
    for (let i = 0; i < mix.L.length; i++) {
      mix.L[i] *= A.master;
      mix.R[i] *= A.master;
    }
  }
  mix.writeWav(opts.outPath);
};
