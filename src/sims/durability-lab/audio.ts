/**
 * Fizik Dayaniklilik Testleri ses tasarimi (Node, prosedurel, telifsiz, seslendirme yok).
 * Her ses, cozucunun olaylarina ve durumuna baglidir; video zamanina segment
 * eslemesiyle yerlestirilir (agir cekimde ses de uzar, hizlandirmada sikisir):
 *  - birakma: elektromiknatis "klik"
 *  - temas: malzemeye gore darbe tinisi (kagit, folyo, plastik, ahsap, metal, seramik), kuvvetle olcekli
 *  - cizirti (sizzle): sicak yuzeyde organik malzeme bozunurken
 *  - citirti: alevli yanma hizina bagli
 *  - metal inleme: plastik akma ilerlerken
 *  - yirtilma, catlama, cam catlamasi / kirilmasi, bardak tabanina carpma
 *  - sonuc vurgusu ve hafif oda ambiyansi
 */
import { mixInto, Mixer, midi, modal, noiseBurst, pad, SR } from "../../core/audio/synth";
import { Rng } from "../../core/rng";
import type { DurabilityConfig } from "./config";
import { type DlRun, S, sampleStation, segmentAt, STRIDE, stationTimeAt, videoTimeOf } from "./run";

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export const synthesizeAudio = (run: DlRun, samples: Float32Array, cfg: DurabilityConfig, outPath: string) => {
  const rng = new Rng(`${run.seed}|dl-audio`);
  const dur = run.durationInFrames / run.fps;
  const mix = new Mixer(dur);
  const fx = cfg.audio.master;
  const amb = cfg.audio.ambience;
  const n = run.stations.length;
  const pan = (i: number) => ((i - (n - 1) / 2) / Math.max(1, n - 1)) * 0.5;

  // ---------------------------------------------- ambiyans: oda tonu + hafif ugultu
  if (amb > 0) {
    const room = noiseBurst(rng, dur, { tau: 1e9, lp: 380 });
    const L = new Float32Array(room.length);
    const Rr = new Float32Array(room.length);
    const room2 = noiseBurst(rng, dur, { tau: 1e9, lp: 420 });
    for (let i = 0; i < room.length; i++) {
      const t = i / SR;
      const hum = 0.25 * Math.sin(2 * Math.PI * 50 * t) + 0.12 * Math.sin(2 * Math.PI * 100 * t) + 0.05 * Math.sin(2 * Math.PI * 150 * t);
      L[i] = room[i] * 0.9 + hum * 0.03;
      Rr[i] = room2[i] * 0.9 + hum * 0.03;
    }
    mix.addStereo(0, L, Rr, 0.05 * amb);
    // giris: alcak darbe + nefes gibi supurme
    const boom = modal([{ f: 46, a: 1, tau: 0.9 }, { f: 92, a: 0.35, tau: 0.5 }], 2.2, 0.01);
    mix.add(0.25, boom, 0.5 * amb);
    const sweep = noiseBurst(rng, 2.2, { tau: 0.9, lp: 2600, hp: 300, attack: 0.9 });
    mix.add(0.05, sweep, 0.12 * amb);
    // gerilim pad'i (giris + final)
    const pd = pad([midi(45), midi(52), midi(57)], 2.6, { attack: 0.8, release: 1.2, bright: 0.2 });
    mix.add(0, pd, 0.08 * amb);
    const fin = run.segments.find((s) => s.kind === "final");
    if (fin) mix.add(fin.videoStart, pad([midi(48), midi(55), midi(60), midi(64)], fin.videoEnd - fin.videoStart, { attack: 0.6, release: 1.8, bright: 0.25 }), 0.09 * amb);
  }

  // ---------------------------------------------- istasyon bazli
  const buf = new Float32Array(STRIDE);
  for (const st of run.stations) {
    const i = st.index;
    const p = pan(i);
    const segs = run.segments.filter((s) => s.station === i);
    const vStart = segs[0].videoStart;
    const vEnd = segs[segs.length - 1].videoEnd;
    const vAt = (t: number) => videoTimeOf(run, i, t);
    const rateAt = (vt: number) => segmentAt(run, vt).rate || 1;

    // birakma klik
    const agir = segs.find((s) => s.kind === "agir");
    if (agir) mix.add(agir.videoStart, modal([{ f: 2400, a: 0.5, tau: 0.01 }, { f: 3900, a: 0.3, tau: 0.006 }, { f: 820, a: 0.4, tau: 0.02 }], 0.08), 0.35 * fx, p);

    // temas darbesi
    const vc = vAt(st.contactTime);
    if (vc != null) {
      const F = Math.max(1, st.stats.peakForce ?? 1);
      const g = clamp(0.25 + 0.22 * Math.log10(F), 0.2, 1.1) * fx;
      const slowF = clamp(rateAt(vc), 0.2, 1); // agir cekimde perde biraz duser
      const pf = 0.75 + 0.25 * slowF;
      mix.add(vc, impactSound(rng, st.category, pf), g, p);
    }

    // olaylar
    for (const e of st.events) {
      const vt = vAt(e.t);
      if (vt == null) continue;
      if (e.kind === "yirtilma") {
        mix.add(vt, tearSound(rng, st.category), 0.7 * fx, p);
      } else if (e.kind === "catlak") {
        mix.add(vt, crackSound(rng, st.category), 0.9 * fx, p);
      } else if (e.kind === "tutusma") {
        mix.add(vt, noiseBurst(rng, 0.9, { tau: 0.35, lp: 1800, hp: 120, attack: 0.08 }), 0.35 * fx, p);
      } else if (e.kind === "bardak-carpma") {
        mix.add(vt, modal([{ f: 95, a: 1, tau: 0.12 }, { f: 210, a: 0.5, tau: 0.06 }], 0.4), 0.55 * fx, p);
        mix.add(vt, noiseBurst(rng, 0.12, { tau: 0.03, lp: 900 }), 0.4 * fx, p);
      } else if (e.kind === "bardak-kirik") {
        mix.add(vt, shatterSound(rng), 0.85 * fx, p);
      } else if (e.kind === "bardak-catlak") {
        mix.add(vt, modal([{ f: 5200, a: 0.6, tau: 0.03 }, { f: 7600, a: 0.4, tau: 0.02 }, { f: 3100, a: 0.3, tau: 0.05 }], 0.2), 0.5 * fx, p);
      } else if (e.kind === "dusus" && st.category !== "seramik") {
        mix.add(vt, noiseBurst(rng, 0.25, { tau: 0.1, lp: 1400, hp: 200, attack: 0.05 }), 0.15 * fx, p);
      }
    }

    // surekli katmanlar: 10 ms bloklar halinde
    const blk = 0.01;
    let wpPrev = 0;
    let crackleAcc = 0;
    for (let vt = vStart; vt < Math.min(vEnd + 1.0, dur); vt += blk) {
      const t = stationTimeAt(run, i, vt);
      const s = sampleStation(samples, st, t, buf);
      const organic = st.category === "kagit" || st.category === "ahsap" || st.category === "polimer";
      const contact = s[S.y] > -0.0005 && s[S.tear] === 0 && s[S.crack] === 0 && t <= (st.fallStart ?? Infinity);
      // cizirti
      const heat = contact ? clamp((s[S.Tmax] - 120) / 500, 0, 1) : 0;
      const sizzle = organic ? clamp(heat * 0.7 + s[S.smoke] * 0.25, 0, 1) : heat * 0.15;
      if (sizzle > 0.01) {
        const nb = noiseBurst(rng, blk + 0.01, { tau: 1e9, hp: 2800, lp: 9000 });
        for (let k = 0; k < nb.length; k++) nb[k] *= (0.5 + 0.5 * rng.next()) * Math.min(1, k / 40, (nb.length - k) / 40);
        mix.add(vt, nb, 0.09 * sizzle * fx, p);
      }
      // citirti (alev)
      crackleAcc += s[S.flame] * blk * 26;
      while (crackleAcc > 1) {
        crackleAcc -= 1;
        const c = modal([{ f: rng.range(1800, 5200), a: 1, tau: rng.range(0.002, 0.006) }], 0.02);
        mix.add(vt + rng.range(0, blk), c, rng.range(0.05, 0.16) * fx, p + rng.range(-0.1, 0.1));
      }
      // metal / plastik inleme: plastik akma hizi
      const dwp = Math.max(0, s[S.wp] - wpPrev) / blk / rateAt(vt);
      wpPrev = s[S.wp];
      if (dwp > 0.002 && (st.category === "metal" || st.category === "polimer")) {
        const amp = clamp(dwp * 8, 0, 1);
        const groan = modal([{ f: st.category === "metal" ? 140 : 90, a: 1, tau: 0.03 }, { f: st.category === "metal" ? 310 : 190, a: 0.4, tau: 0.02 }], blk + 0.02, 0.004);
        mix.add(vt, groan, 0.12 * amp * fx, p);
      }
    }

    // sonuc vurgusu
    const sonuc = segs.find((s) => s.kind === "sonuc");
    if (sonuc) {
      const good = st.result === "DAYANDI";
      const notes = good ? [midi(72), midi(76), midi(79)] : st.result === "DEFORME OLDU" ? [midi(69), midi(72), midi(76)] : [midi(57), midi(60), midi(64)];
      const chime = new Float32Array(Math.ceil(1.4 * SR));
      notes.forEach((f, k) => mixInto(chime, modal([{ f, a: 0.5, tau: 0.5 }, { f: f * 2.01, a: 0.15, tau: 0.25 }], 1.2), 1, Math.round(k * 0.06 * SR)));
      mix.add(sonuc.videoStart + 0.05, chime, 0.22 * fx, 0);
    }
  }

  mix.master(-1, 1.4);
  mix.writeWav(outPath);
};

const impactSound = (rng: Rng, cat: string, pf: number): Float32Array => {
  switch (cat) {
    case "kagit": {
      const a = noiseBurst(rng, 0.25, { tau: 0.05, lp: 3500, hp: 300 });
      return mixInto(a, modal([{ f: 140 * pf, a: 0.6, tau: 0.04 }], 0.2), 0.8);
    }
    case "folyo": {
      const a = new Float32Array(Math.ceil(0.35 * SR));
      for (let k = 0; k < 14; k++) mixInto(a, noiseBurst(rng, 0.02, { tau: 0.004, hp: 3000, lp: 11000 }), rng.range(0.3, 0.8), Math.round(rng.range(0, 0.22) * SR));
      return mixInto(a, modal([{ f: 180 * pf, a: 0.4, tau: 0.03 }], 0.2), 1);
    }
    case "polimer":
      return mixInto(modal([{ f: 780 * pf, a: 0.6, tau: 0.03 }, { f: 1520 * pf, a: 0.35, tau: 0.02 }, { f: 2650 * pf, a: 0.2, tau: 0.012 }, { f: 160 * pf, a: 0.6, tau: 0.05 }], 0.3), noiseBurst(rng, 0.05, { tau: 0.008, lp: 4000 }), 0.4);
    case "ahsap":
      return mixInto(modal([{ f: 420 * pf, a: 0.7, tau: 0.045 }, { f: 1080 * pf, a: 0.4, tau: 0.025 }, { f: 2300 * pf, a: 0.2, tau: 0.012 }, { f: 120 * pf, a: 0.6, tau: 0.06 }], 0.35), noiseBurst(rng, 0.04, { tau: 0.01, lp: 3000 }), 0.35);
    case "metal":
      return mixInto(
        modal([{ f: 523 * pf, a: 0.6, tau: 0.7 }, { f: 1347 * pf, a: 0.45, tau: 0.45 }, { f: 2486 * pf, a: 0.3, tau: 0.3 }, { f: 3911 * pf, a: 0.2, tau: 0.18 }, { f: 160 * pf, a: 0.5, tau: 0.08 }], 1.6),
        noiseBurst(rng, 0.03, { tau: 0.006, lp: 6000 }),
        0.4,
      );
    case "seramik":
      return mixInto(modal([{ f: 1850 * pf, a: 0.6, tau: 0.06 }, { f: 3320 * pf, a: 0.4, tau: 0.04 }, { f: 5100 * pf, a: 0.25, tau: 0.025 }, { f: 240 * pf, a: 0.5, tau: 0.05 }], 0.4), noiseBurst(rng, 0.03, { tau: 0.006, lp: 8000 }), 0.5);
  }
  return modal([{ f: 300, a: 1, tau: 0.05 }], 0.3);
};

const tearSound = (rng: Rng, cat: string): Float32Array => {
  const d = cat === "folyo" ? 0.22 : 0.32;
  const a = noiseBurst(rng, d, { tau: 1e9, hp: cat === "folyo" ? 2500 : 900, lp: cat === "folyo" ? 11000 : 6000, attack: 0.005 });
  for (let k = 0; k < a.length; k++) {
    const t = k / SR;
    const env = Math.min(1, t / 0.01) * Math.max(0, 1 - t / d);
    const am = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 * Math.PI * (cat === "folyo" ? 90 : 55) + Math.sin(t * 31) * 3));
    a[k] *= env * am;
  }
  return a;
};

const crackSound = (rng: Rng, cat: string): Float32Array => {
  const wood = cat === "ahsap";
  const a = noiseBurst(rng, 0.25, { tau: wood ? 0.04 : 0.015, lp: wood ? 3500 : 9000, hp: wood ? 150 : 600 });
  mixInto(a, modal(wood ? [{ f: 260, a: 0.6, tau: 0.05 }, { f: 710, a: 0.3, tau: 0.03 }] : [{ f: 2100, a: 0.5, tau: 0.05 }, { f: 3900, a: 0.35, tau: 0.03 }, { f: 6200, a: 0.2, tau: 0.02 }], 0.25), 0.8);
  // ikincil parca carpmalari
  for (let k = 0; k < (wood ? 4 : 7); k++) {
    const f = wood ? rng.range(300, 900) : rng.range(1500, 5200);
    mixInto(a, modal([{ f, a: 1, tau: wood ? 0.03 : 0.04 }], 0.1), rng.range(0.1, 0.35), Math.round(rng.range(0.04, 0.2) * SR));
  }
  return a;
};

const shatterSound = (rng: Rng): Float32Array => {
  const d = 1.1;
  const a = new Float32Array(Math.ceil(d * SR));
  mixInto(a, noiseBurst(rng, 0.3, { tau: 0.05, hp: 1500, lp: 12000 }), 0.8);
  mixInto(a, modal([{ f: 160, a: 0.6, tau: 0.06 }], 0.3), 0.6);
  for (let k = 0; k < 26; k++) {
    const f = rng.range(2600, 9500);
    const t0 = Math.pow(rng.next(), 1.8) * 0.75;
    mixInto(a, modal([{ f, a: 1, tau: rng.range(0.02, 0.09) }, { f: f * 1.47, a: 0.4, tau: 0.03 }], 0.2), rng.range(0.08, 0.3) * (1 - t0), Math.round(t0 * SR));
  }
  return a;
};
