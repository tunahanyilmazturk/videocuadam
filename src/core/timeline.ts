/**
 * Video zamani -> simulasyon zamani eslemesi.
 * Bir video; normal hiz, yavas cekim ve kutlama gibi parcalardan olusur.
 * Hem render (goruntu) hem de ses sentezi ayni eslemeyi kullanir, boylece ses
 * ve goruntu her zaman senkron kalir.
 */
export type TimelinePart = {
  /** video saniyesi */
  videoStart: number;
  videoEnd: number;
  /** bu parcanin basladigi simulasyon saniyesi */
  simStart: number;
  /** 1 = gercek zaman, 0.35 = yavas cekim, 0 = donmus */
  rate: number;
  phase: "intro" | "race" | "slowmo" | "celebration";
};

export type Timeline = {
  parts: TimelinePart[];
  duration: number;
};

export const simTimeAt = (tl: Timeline, videoT: number): { t: number; part: TimelinePart } => {
  let part = tl.parts[tl.parts.length - 1];
  for (const p of tl.parts) {
    if (videoT >= p.videoStart && videoT < p.videoEnd) {
      part = p;
      break;
    }
  }
  const local = Math.max(0, Math.min(videoT, part.videoEnd) - part.videoStart);
  return { t: part.simStart + local * part.rate, part };
};

/** Simulasyon zamanindaki bir olayin videoda nereye dustugunu bulur (olay gorunmuyorsa null). */
export const videoTimesOf = (tl: Timeline, simT: number): { videoT: number; rate: number }[] => {
  const out: { videoT: number; rate: number }[] = [];
  for (const p of tl.parts) {
    if (p.rate <= 0) continue;
    const simEnd = p.simStart + (p.videoEnd - p.videoStart) * p.rate;
    if (simT >= p.simStart && simT < simEnd) {
      out.push({ videoT: p.videoStart + (simT - p.simStart) / p.rate, rate: p.rate });
    }
  }
  return out;
};

export type TimelineSpec = {
  phase: TimelinePart["phase"];
  rate: number;
  simStart: number;
  /** rate > 0 icin: parcanin bittigi simulasyon zamani */
  simEnd?: number;
  /** rate == 0 icin: parcanin video suresi */
  duration?: number;
};

export const buildTimeline = (specs: TimelineSpec[]): Timeline => {
  let v = 0;
  const parts: TimelinePart[] = specs.map((s) => {
    const dur = s.rate > 0 ? ((s.simEnd ?? s.simStart) - s.simStart) / s.rate : s.duration ?? 0;
    const p: TimelinePart = { phase: s.phase, rate: s.rate, simStart: s.simStart, videoStart: v, videoEnd: v + dur };
    v += dur;
    return p;
  });
  return { parts, duration: v };
};
