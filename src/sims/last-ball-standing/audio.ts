/**
 * Hayatta Kalma Arenasi ses tasarimi (Node, prosedurel, telifsiz).
 * Tum olaylar fizik bake'inden gelir ve zaman cizelgesi uzerinden video
 * zamanina eslenir; boylece ses ve goruntu ornek hassasiyetinde senkrondur.
 *  - top-top: parlak, kisa "klak" (ASMR)
 *  - top-zemin (metal), buz, kol, cekic, gobek: malzemeye gore farkli tini
 *  - yuvarlanma: hareket eden top miktarina bagli suzulmus gurultu
 *  - motor ugultusu (kol hizi), cekic hisirtisi, zemin titremesi + dusus
 *  - eleme: kisa dogal dusus sesi; takim elenince derin gong
 *  - gerilim: azalan top sayisiyla hizlanan nabiz ve parlaklasan pad
 *  - kazanan: kisa kutlama akoru ve arpej
 */
import { Rng } from "../../core/rng";
import { mixInto, Mixer, midi, modal, noiseBurst, pad, SR } from "../../core/audio/synth";
import { simTimeAt, type Timeline, videoTimesOf } from "../../core/timeline";
import type { V3 } from "./arena";
import type { DropEvent, Elimination, Impact } from "./bake";
import type { LastBallConfig } from "./config";
import { CAM_STRIDE, type PoseSampler } from "./run";

type In = {
  seed: string;
  cfg: LastBallConfig;
  timeline: Timeline;
  camera: Float32Array;
  fps: number;
  frames: number;
  balls: PoseSampler;
  ctrl: Float32Array;
  recordHz: number;
  impacts: Impact[];
  eliminations: Elimination[];
  teamOut: (number | null)[];
  drops: DropEvent[];
  swings: { t: number; id: number }[];
  winnerTime: number;
  outPath: string;
};

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export const synthesizeAudio = (inp: In) => {
  const { cfg, timeline, camera, fps, frames } = inp;
  const rng = new Rng(`${inp.seed}|audio`);
  const dur = frames / fps;
  const mix = new Mixer(dur);
  const fx = cfg.audio.master;
  const music = cfg.audio.music;

  const camAt = (vt: number) => {
    const f = clamp(Math.round(vt * fps), 0, frames - 1) * CAM_STRIDE;
    return { pos: [camera[f], camera[f + 1], camera[f + 2]] as V3, tgt: [camera[f + 3], camera[f + 4], camera[f + 5]] as V3 };
  };
  /** kameraya gore pan ve uzaklik kazanci */
  const spatial = (vt: number, p: V3) => {
    const c = camAt(vt);
    const fwd = [c.tgt[0] - c.pos[0], c.tgt[2] - c.pos[2]];
    const fl = Math.hypot(fwd[0], fwd[1]) || 1;
    const right = [-fwd[1] / fl, fwd[0] / fl];
    const dx = p[0] - c.pos[0];
    const dz = p[2] - c.pos[2];
    const dist = Math.hypot(dx, p[1] - c.pos[1], dz);
    const pan = clamp(((dx * right[0] + dz * right[1]) / Math.max(4, dist)) * 1.6, -0.6, 0.6);
    const g = clamp(10 / Math.max(6, dist), 0.25, 1);
    return { pan, g };
  };

  // ------------------------------------------------ darbe sesleri (onbellekli varyantlar)
  const variants = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
  const clack = variants(6, (i) =>
    modal(
      [
        { f: 2600 + i * 170, a: 0.6, tau: 0.018 },
        { f: 4100 + i * 230, a: 0.35, tau: 0.012 },
        { f: 6900 + i * 310, a: 0.15, tau: 0.008 },
      ],
      0.07,
    ),
  );
  const floorHit = variants(5, (i) => {
    const b = modal(
      [
        { f: 520 + i * 40, a: 0.35, tau: 0.05 },
        { f: 1340 + i * 90, a: 0.22, tau: 0.035 },
        { f: 2950 + i * 120, a: 0.1, tau: 0.02 },
      ],
      0.16,
    );
    return mixInto(b, noiseBurst(rng, 0.03, { tau: 0.006, lp: 2500 }), 0.5);
  });
  const iceHit = variants(4, (i) => modal([{ f: 1900 + i * 140, a: 0.4, tau: 0.06 }, { f: 3700 + i * 200, a: 0.25, tau: 0.04 }], 0.18));
  const armHit = variants(4, (i) =>
    mixInto(
      modal(
        [
          { f: 310 + i * 25, a: 0.5, tau: 0.12 },
          { f: 790 + i * 60, a: 0.3, tau: 0.08 },
          { f: 1720 + i * 90, a: 0.15, tau: 0.05 },
        ],
        0.35,
      ),
      noiseBurst(rng, 0.05, { tau: 0.01, lp: 3000 }),
      0.4,
    ),
  );
  const hammerHit = variants(3, (i) =>
    mixInto(
      mixInto(
        modal(
          [
            { f: 180 + i * 15, a: 0.7, tau: 0.16 },
            { f: 460 + i * 35, a: 0.35, tau: 0.1 },
            { f: 1210 + i * 60, a: 0.2, tau: 0.06 },
          ],
          0.45,
        ),
        noiseBurst(rng, 0.08, { tau: 0.02, lp: 1800 }),
        0.7,
      ),
      modal([{ f: 62, a: 0.6, tau: 0.09 }], 0.3),
      0.8,
    ),
  );
  const hubHit = variants(3, (i) => modal([{ f: 1500 + i * 120, a: 0.4, tau: 0.09 }, { f: 3300 + i * 170, a: 0.2, tau: 0.05 }], 0.2));

  // kova sinirlamasi: 12 ms'de en fazla 3 darbe (yogun kalabalikta camurlasmasin)
  const buckets = new Map<number, number>();
  const sorted = [...inp.impacts].sort((a, b) => b.dv - a.dv);
  for (const e of sorted) {
    for (const vt of videoTimesOf(timeline, e.t).map((x) => x.videoT)) {
      const key = Math.floor(vt / 0.012);
      const used = buckets.get(key) ?? 0;
      if (used >= 3) continue;
      buckets.set(key, used + 1);
      const sp = spatial(vt, e.p);
      const k = clamp(e.dv / 8, 0.05, 1);
      const v = rng.int(0, 99);
      switch (e.kind) {
        case "ball":
          mix.add(vt, clack[v % clack.length], 0.22 * k * sp.g * fx, sp.pan);
          break;
        case "floor":
          mix.add(vt, floorHit[v % floorHit.length], 0.2 * k * sp.g * fx, sp.pan);
          break;
        case "ice":
          mix.add(vt, iceHit[v % iceHit.length], 0.18 * k * sp.g * fx, sp.pan);
          break;
        case "arm":
          mix.add(vt, armHit[v % armHit.length], 0.3 * k * sp.g * fx, sp.pan);
          break;
        case "hammer":
          mix.add(vt, hammerHit[v % hammerHit.length], 0.45 * clamp(e.dv / 6, 0.2, 1) * sp.g * fx, sp.pan);
          break;
        case "hub":
          mix.add(vt, hubHit[v % hubHit.length], 0.18 * k * sp.g * fx, sp.pan);
          break;
      }
    }
  }

  // ------------------------------------------------ yuvarlanma + motor ugultusu (kare kare)
  const N = cfg.ballCount;
  const ctrlStride = 4;
  const ctrlRecords = inp.ctrl.length / ctrlStride;
  const celStart = timeline.parts.find((p) => p.phase === "celebration")?.videoStart ?? dur;
  const prev = new Float32Array(N * 3);
  let havePrev = false;
  let rollLp = 0;
  let humPh = 0;
  let humPh2 = 0;
  const frameN = Math.round(SR / fps);
  const rollBuf = new Float32Array(Math.ceil(dur * SR));
  const humBuf = new Float32Array(Math.ceil(dur * SR));
  const nrng = rng.fork("roll");
  let lpState = 0;
  let lpState2 = 0;
  for (let f = 0; f < frames; f++) {
    const vt = f / fps;
    const inRace = vt < celStart;
    const { t, part } = simTimeAt(timeline, Math.min(vt, celStart - 1e-6));
    const s = inp.balls.at(t);
    let roll = 0;
    if (havePrev && inRace) {
      for (let b = 0; b < N; b++) {
        const o = b * 8;
        if (s[o + 7] < 0.5 || s[o + 1] < -0.6) continue;
        const v = Math.hypot(s[o] - prev[b * 3], s[o + 1] - prev[b * 3 + 1], s[o + 2] - prev[b * 3 + 2]) * fps / Math.max(0.05, part.rate || 1);
        roll += Math.min(6, v);
      }
    }
    for (let b = 0; b < N; b++) {
      prev[b * 3] = s[b * 8];
      prev[b * 3 + 1] = s[b * 8 + 1];
      prev[b * 3 + 2] = s[b * 8 + 2];
    }
    havePrev = true;
    rollLp += (Math.sqrt(roll) / Math.sqrt(N * 2.5) - rollLp) * 0.2;
    const ci = clamp(Math.round(t * inp.recordHz), 0, ctrlRecords - 1) * ctrlStride;
    const armSpeed = inRace ? inp.ctrl[ci] : 0;
    const humF = 48 + armSpeed * 14;
    const humA = clamp(armSpeed / 1.5, 0, 1) * 0.05;
    for (let i = 0; i < frameN; i++) {
      const j = f * frameN + i;
      if (j >= rollBuf.length) break;
      const x = nrng.next() * 2 - 1;
      lpState += (x - lpState) * 0.06;
      lpState2 += (lpState - lpState2) * 0.12;
      rollBuf[j] = lpState2 * rollLp * 0.9;
      humPh += (2 * Math.PI * humF) / SR;
      humPh2 += (2 * Math.PI * humF * 2.01) / SR;
      humBuf[j] = (Math.sin(humPh) * 0.7 + Math.sin(humPh2) * 0.3 + Math.sin(humPh * 3) * 0.12) * humA;
    }
  }
  mix.add(0, rollBuf, 0.9 * fx, 0);
  mix.add(0, humBuf, 0.8 * fx, 0);

  // ------------------------------------------------ cekic hisirtisi
  const whoosh = noiseBurst(rng, 0.32, { tau: 0.1, lp: 1400, hp: 250, attack: 0.08 });
  for (const sw of inp.swings) for (const { videoT } of videoTimesOf(timeline, sw.t)) mix.add(videoT - 0.12, whoosh, 0.08 * fx, rng.range(-0.3, 0.3));

  // ------------------------------------------------ zemin uyarisi + dusus
  const rattle = (() => {
    const n = Math.ceil(0.9 * SR);
    const b = new Float32Array(n);
    const nr = rng.fork("rattle");
    for (let i = 0; i < n; i++) {
      const tt = i / SR;
      const am = 0.5 + 0.5 * Math.sin(tt * Math.PI * 2 * 15);
      b[i] = (nr.next() * 2 - 1) * am * am * (tt / 0.9) * 0.5;
    }
    return b;
  })();
  const clunk = mixInto(
    mixInto(modal([{ f: 74, a: 0.8, tau: 0.25 }, { f: 148, a: 0.4, tau: 0.18 }, { f: 410, a: 0.25, tau: 0.12 }, { f: 1030, a: 0.12, tau: 0.08 }], 0.9), noiseBurst(rng, 0.25, { tau: 0.07, lp: 900 }), 0.6),
    noiseBurst(rng, 1.4, { tau: 0.5, lp: 260, attack: 0.1 }),
    0.35,
  );
  for (const d of inp.drops) {
    for (const { videoT } of videoTimesOf(timeline, d.warnAt)) mix.add(videoT, rattle, 0.07 * fx, rng.range(-0.4, 0.4));
    for (const { videoT } of videoTimesOf(timeline, d.dropAt)) mix.add(videoT, clunk, (d.ring === 2 ? 0.28 : 0.34) * fx, rng.range(-0.4, 0.4));
  }

  // ------------------------------------------------ elemeler
  const drop = (() => {
    const n = Math.ceil(0.22 * SR);
    const b = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const tt = i / SR;
      const fq = 700 * Math.pow(0.35, tt / 0.22);
      ph += (2 * Math.PI * fq) / SR;
      b[i] = Math.sin(ph) * Math.exp(-tt / 0.08) * Math.min(1, tt / 0.004);
    }
    return b;
  })();
  for (const e of inp.eliminations) for (const { videoT } of videoTimesOf(timeline, e.t)) mix.add(videoT, drop, 0.05 * fx, rng.range(-0.5, 0.5));
  const gong = modal(
    [
      { f: 98, a: 0.6, tau: 1.4 },
      { f: 196.7, a: 0.35, tau: 1.0 },
      { f: 263, a: 0.22, tau: 0.8 },
      { f: 541, a: 0.1, tau: 0.5 },
    ],
    2.6,
    0.004,
  );
  inp.teamOut.forEach((t) => {
    if (t == null) return;
    for (const { videoT } of videoTimesOf(timeline, t)) mix.add(videoT, gong, 0.22 * fx, 0);
  });

  // ------------------------------------------------ gerilim: pad + nabiz
  const raceEnd = celStart;
  if (music > 0) {
    const chord = [midi(45), midi(52), midi(57), midi(60)];
    mix.add(0, pad(chord, raceEnd + 0.5, { attack: 1.5, release: 1.2, bright: 0.2 }), 0.12 * music, 0);
    const chord2 = [midi(50), midi(57), midi(62), midi(65)];
    const split = raceEnd * 0.6;
    mix.add(split, pad(chord2, raceEnd - split + 0.5, { attack: 2, release: 1, bright: 0.45 }), 0.1 * music, 0);
    const beat = mixInto(modal([{ f: 55, a: 0.9, tau: 0.11 }, { f: 110, a: 0.25, tau: 0.06 }], 0.3, 0.002), noiseBurst(rng, 0.03, { tau: 0.008, lp: 400 }), 0.3);
    let vt = 0.4;
    while (vt < raceEnd - 0.3) {
      const { t } = simTimeAt(timeline, vt);
      const ci = clamp(Math.round(t * inp.recordHz), 0, ctrlRecords - 1) * ctrlStride;
      const alive = inp.ctrl[ci + 2];
      const k = 1 - clamp((alive - 1) / (N - 1), 0, 1); // 0 -> 1 gerilim
      mix.add(vt, beat, (0.14 + 0.22 * k) * music, 0);
      mix.add(vt + 0.16, beat, (0.07 + 0.12 * k) * music, 0);
      vt += 60 / (62 + 70 * k);
    }
  }

  // ------------------------------------------------ agir cekim + kazanan
  const slow = timeline.parts.find((p) => p.phase === "slowmo");
  if (slow) {
    mix.add(slow.videoStart, noiseBurst(rng, 1.6, { tau: 0.7, lp: 700, hp: 80, attack: 0.4 }), 0.18 * fx, 0);
  }
  const winV = videoTimesOf(timeline, inp.winnerTime)[0]?.videoT ?? celStart - 1;
  const bell = (f0: number) => modal([{ f: f0, a: 0.5, tau: 1.2 }, { f: f0 * 2.76, a: 0.2, tau: 0.6 }, { f: f0 * 5.4, a: 0.08, tau: 0.3 }], 2.2, 0.002);
  [midi(72), midi(76), midi(79)].forEach((fq, i) => mix.add(winV + i * 0.06, bell(fq), 0.11, 0));
  const arp = [72, 76, 79, 84, 88, 91].map(midi);
  arp.forEach((fq, i) => mix.add(celStart + 0.15 + i * 0.09, bell(fq), 0.075, (i % 2 ? 0.25 : -0.25)));
  mix.add(celStart, pad([midi(60), midi(64), midi(67), midi(72)], dur - celStart + 0.2, { attack: 0.3, release: 1.5, bright: 0.5 }), 0.16 * Math.max(0.4, music), 0);
  // konfeti patlamalari
  const pop = noiseBurst(rng, 0.06, { tau: 0.012, hp: 1200 });
  for (let i = 0; i < 10; i++) mix.add(celStart + 0.05 + rng.range(0, 1.4), pop, 0.06, rng.range(-0.6, 0.6));

  mix.master(-1, 1.5);
  mix.writeWav(inp.outPath);
};
