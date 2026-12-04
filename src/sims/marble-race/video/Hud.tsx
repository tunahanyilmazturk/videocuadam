/**
 * Modern, minimal arayuz katmani (DOM). Sosyal medya guvenli alanlari dikkate
 * alinir: ust ~200px ve alt ~380px platform arayuzu icin bos birakilir.
 */
import React from "react";
import { Img, interpolate, spring, staticFile } from "remotion";
import { simTimeAt } from "../../../core/timeline";
import type { SegmentType } from "../config";
import type { Country } from "../countries";
import { type MarbleSampler, rankAt, type RunData, segmentAt } from "../run";

export const FONT = "Inter, system-ui, sans-serif";
export const DISPLAY = "'Bebas Neue', Inter, sans-serif";
const GLASS = "rgba(10, 12, 26, 0.58)";
const BORDER = "1px solid rgba(255,255,255,0.14)";

const SECTION_NAMES: Record<SegmentType, string> = {
  start: "Starting Gate",
  ramp: "Pin Alley",
  turn: "Hairpin",
  spiral: "The Spiral",
  funnel: "The Vortex",
  hammers: "Hammer Alley",
  spinners: "Spinners",
  platforms: "Moving Floor",
  tunnel: "Glass Tunnel",
  pegDrop: "Plinko Drop",
  jump: "The Big Jump",
  bumpers: "Bumper Field",
  stairs: "The Staircase",
  finish: "Final Stretch",
};

const MEDAL = ["#ffd23f", "#dfe6ee", "#e09a62"];

export const Flag: React.FC<{ c: Country; w: number; h?: number; radius?: number; style?: React.CSSProperties }> = ({ c, w, h, radius = 6, style }) => (
  <Img
    src={staticFile(`flags/${c.iso2}.svg`)}
    style={{ width: w, height: h ?? (w * 3) / 4, objectFit: "cover", borderRadius: radius, boxShadow: "0 2px 8px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.2)", ...style }}
  />
);

const fmt = (t: number) => {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m > 0 ? `${m}:` : ""}${sec.toFixed(2).padStart(m > 0 ? 5 : 4, "0")}`;
};

/** Son ~0.2 sn'deki siralamalarin ortalamasi: satirlar akici kayar. */
const smoothRanks = (run: RunData, sampler: MarbleSampler, frame: number, fps: number): Float32Array => {
  const N = run.countries.length;
  const acc = new Float32Array(N);
  const K = 20;
  let wsum = 0;
  for (let k = 0; k < K; k++) {
    const f = Math.max(0, frame - k);
    const { t } = simTimeAt(run.timeline, f / fps);
    const order = rankAt(sampler.at(t).s, run.finishTimes, t);
    const w = 1 - k / K;
    order.forEach((m, r) => (acc[m] += r * w));
    wsum += w;
  }
  for (let m = 0; m < N; m++) acc[m] /= wsum;
  return acc;
};

export const RaceHud: React.FC<{
  run: RunData;
  sampler: MarbleSampler;
  frame: number;
  fps: number;
  t: number;
  phase: string;
  order: number[];
  s: Float32Array;
}> = ({ run, sampler, frame, fps, t, phase, order, s }) => {
  const N = run.countries.length;
  const P = run.palette;
  const vt = frame / fps;
  const ranks = smoothRanks(run, sampler, frame, fps);
  const winT = run.winnerTime;
  const finished = (m: number) => run.finishTimes[m] != null && run.finishTimes[m]! <= t;
  const leader = order[0];

  // ---- ust bilgi
  const clock = Math.min(t, winT);
  const clockDone = t >= winT;

  // ---- bolum etiketi
  const seg = segmentAt(run.track, s[leader]);
  const segIdx = run.track.segments.indexOf(seg);
  let segStartV = 0;
  for (let k = frame; k >= 0; k--) {
    const tt = simTimeAt(run.timeline, k / fps).t;
    const ord = rankAt(sampler.at(tt).s, run.finishTimes, tt);
    if (segmentAt(run.track, sampler.at(tt).s[ord[0]]) !== seg) {
      segStartV = (k + 1) / fps;
      break;
    }
    if (frame - k > fps * 3) {
      segStartV = -10;
      break;
    }
  }
  const segAge = vt - segStartV;
  const segIn = segStartV < 0 ? 0 : interpolate(segAge, [0, 0.25, 1.9, 2.3], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // ---- lider degisimi bildirimi
  const lc = [...run.leadChanges].reverse().find((l) => l.t <= t && l.t > 0.8);
  const lcAge = lc ? t - lc.t : 99;
  const lcIn = lc ? interpolate(lcAge, [0, 0.2, 1.4, 1.7], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;

  // ---- GO
  const goIn = interpolate(vt, [0.12, 0.3, 0.75, 1.05], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const goScale = interpolate(vt, [0.12, 0.35, 1.05], [2.2, 1, 0.9], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // ---- yavas cekim
  const slow = run.timeline.parts.find((p) => p.phase === "slowmo");
  const slowK = slow ? interpolate(vt, [slow.videoStart - 0.2, slow.videoStart + 0.2, slow.videoEnd - 0.2, slow.videoEnd + 0.3], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;

  // ---- kazanan bandi
  const winnerVt = (() => {
    for (const p of run.timeline.parts) {
      if (p.rate <= 0) continue;
      const end = p.simStart + (p.videoEnd - p.videoStart) * p.rate;
      if (winT >= p.simStart && winT < end) return p.videoStart + (winT - p.simStart) / p.rate;
    }
    return 999;
  })();
  const winSpring = spring({ frame: frame - Math.round(winnerVt * fps), fps, config: { damping: 14, stiffness: 140 } });
  const winner = run.countries[run.winner];

  const rowH = 46;
  const rowGap = 5;
  const lbTop = 392;

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: FONT, color: "white" }}>
      {/* sinematik kenar golgesi */}
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.45) 100%)" }} />

      {/* ust baslik + sure */}
      <div style={{ position: "absolute", top: 150, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            padding: "12px 30px",
            borderRadius: 999,
            background: GLASS,
            border: BORDER,
            backdropFilter: "blur(10px)",
          }}
        >
          <div style={{ fontFamily: DISPLAY, fontSize: 44, letterSpacing: 3, lineHeight: 1, paddingTop: 4 }}>
            MARBLE <span style={{ color: P.accent }}>RACE</span>
          </div>
          <div style={{ width: 2, height: 34, background: "rgba(255,255,255,0.25)" }} />
          <div style={{ fontSize: 40, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: clockDone ? P.accent : "white", minWidth: 120, textAlign: "right" }}>
            {fmt(clock)}
          </div>
        </div>
      </div>

      {/* ilerleme cubugu */}
      <ProgressBar run={run} s={s} order={order} finished={finished} />

      {/* siralama tablosu */}
      <div style={{ position: "absolute", left: 26, top: lbTop, width: 262, height: N * (rowH + rowGap) }}>
        {run.countries.map((c, m) => {
          const rank = ranks[m];
          const exact = order.indexOf(m);
          const fin = finished(m);
          const isLead = exact === 0;
          const y = rank * (rowH + rowGap);
          return (
            <div
              key={c.iso2}
              style={{
                position: "absolute",
                top: y,
                left: 0,
                width: isLead ? 262 : 244,
                height: rowH,
                borderRadius: 14,
                display: "flex",
                alignItems: "center",
                gap: 10,
                paddingLeft: 8,
                background: isLead ? `linear-gradient(90deg, ${P.accent}, #ffb703)` : "rgba(14, 16, 32, 0.9)",
                border: BORDER,
                color: isLead ? "#141414" : "white",
                boxShadow: isLead ? `0 0 24px ${P.accent}88` : "none",
                zIndex: 100 - exact,
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 900,
                  fontSize: 19,
                  background: exact < 3 ? MEDAL[exact] : "rgba(255,255,255,0.1)",
                  color: exact < 3 ? "#16161c" : "white",
                }}
              >
                {exact + 1}
              </div>
              <Flag c={c} w={40} h={28} radius={5} />
              <div style={{ fontWeight: 800, fontSize: 22, letterSpacing: 1 }}>{c.code}</div>
              <div style={{ marginLeft: "auto", marginRight: 12, fontSize: 16, fontWeight: 700, fontVariantNumeric: "tabular-nums", opacity: 0.9 }}>
                {fin ? (
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Checker /> {run.finishTimes[m]!.toFixed(2)}
                  </span>
                ) : exact > 0 ? (
                  `-${Math.max(0, s[order[0]] - s[m]).toFixed(1)}m`
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* bolum etiketi */}
      {segIn > 0 ? (
        <div
          style={{
            position: "absolute",
            right: 28,
            top: lbTop,
            opacity: segIn,
            transform: `translateX(${(1 - segIn) * 40}px)`,
            padding: "14px 22px",
            borderRadius: 16,
            background: GLASS,
            border: BORDER,
            textAlign: "right",
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: 3, opacity: 0.7 }}>
            SECTION {segIdx + 1}/{run.track.segments.length}
          </div>
          <div style={{ fontFamily: DISPLAY, fontSize: 48, letterSpacing: 2, lineHeight: 1.05, color: P.accent }}>{SECTION_NAMES[seg.type].toUpperCase()}</div>
        </div>
      ) : null}

      {/* lider degisimi */}
      {lcIn > 0 && lc ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 1290,
            display: "flex",
            justifyContent: "center",
            opacity: lcIn,
            transform: `translateY(${(1 - lcIn) * 30}px) scale(${0.9 + lcIn * 0.1})`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "14px 28px 14px 16px", borderRadius: 22, background: GLASS, border: `2px solid ${P.accent}` }}>
            <Flag c={run.countries[lc.m]} w={78} h={54} radius={10} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: 4, color: P.accent }}>NEW LEADER</div>
              <div style={{ fontSize: 40, fontWeight: 900, lineHeight: 1.05 }}>{run.countries[lc.m].name}</div>
            </div>
          </div>
        </div>
      ) : null}

      {/* GO */}
      {goIn > 0 ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 700, textAlign: "center", opacity: goIn, transform: `scale(${goScale})` }}>
          <div style={{ fontFamily: DISPLAY, fontSize: 260, lineHeight: 1, color: "white", textShadow: `0 0 40px ${P.neon}, 0 8px 30px rgba(0,0,0,0.5)`, letterSpacing: 8 }}>GO!</div>
        </div>
      ) : null}

      {/* yavas cekim: sinematik bantlar */}
      {slowK > 0 ? (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 120 * slowK, background: "black" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 120 * slowK, background: "black" }} />
          <div style={{ position: "absolute", left: 0, right: 0, top: 1240, textAlign: "center", opacity: slowK }}>
            <div style={{ fontFamily: DISPLAY, fontSize: 96, letterSpacing: 6, color: "white", textShadow: "0 4px 20px rgba(0,0,0,0.6)" }}>PHOTO FINISH</div>
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: 8, color: P.accent }}>● SLOW MOTION</div>
          </div>
        </>
      ) : null}

      {/* kazanan bandi */}
      {vt >= winnerVt && phase !== "celebration" ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 1230, display: "flex", justifyContent: "center", transform: `translateY(${(1 - winSpring) * 120}px)`, opacity: winSpring }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 22,
              padding: "18px 34px 18px 18px",
              borderRadius: 26,
              background: `linear-gradient(135deg, ${P.accent}, #ffb703)`,
              color: "#141414",
              boxShadow: `0 10px 50px ${P.accent}99`,
            }}
          >
            <Flag c={winner} w={110} h={76} radius={12} />
            <div>
              <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 6 }}>WINNER</div>
              <div style={{ fontSize: 52, fontWeight: 900, lineHeight: 1 }}>{winner.name}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

const Checker: React.FC = () => (
  <div style={{ width: 16, height: 16, display: "grid", gridTemplateColumns: "repeat(4,1fr)", borderRadius: 3, overflow: "hidden" }}>
    {Array.from({ length: 16 }, (_, i) => (
      <div key={i} style={{ background: (Math.floor(i / 4) + i) % 2 ? "#111" : "#fff" }} />
    ))}
  </div>
);

const ProgressBar: React.FC<{ run: RunData; s: Float32Array; order: number[]; finished: (m: number) => boolean }> = ({ run, s, order, finished }) => {
  const x0 = 120;
  const x1 = 960;
  const y = 300;
  const startS = run.track.segments[1]?.sStart ?? 0;
  const P = run.palette;
  const k = (m: number) => (finished(m) ? 1 : Math.max(0, Math.min(1, (s[m] - startS) / (run.track.finishS - startS))));
  const lead = k(order[0]);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: 1080 }}>
      <div style={{ position: "absolute", left: x0, top: y - 4, width: x1 - x0, height: 8, borderRadius: 8, background: "rgba(255,255,255,0.18)" }} />
      <div style={{ position: "absolute", left: x0, top: y - 4, width: (x1 - x0) * lead, height: 8, borderRadius: 8, background: `linear-gradient(90deg, ${P.neon}, ${P.accent})` }} />
      {/* bolum isaretleri */}
      {run.track.segments.slice(1, -1).map((sg, i) => {
        const kk = Math.max(0, Math.min(1, (sg.sStart - startS) / (run.track.finishS - startS)));
        return <div key={i} style={{ position: "absolute", left: x0 + (x1 - x0) * kk - 1, top: y - 9, width: 2, height: 18, background: "rgba(255,255,255,0.35)" }} />;
      })}
      <div style={{ position: "absolute", left: x1 + 10, top: y - 15, transform: "scale(1.8)", transformOrigin: "left top" }}>
        <Checker />
      </div>
      {[...order].reverse().map((m) => {
        const isLead = m === order[0];
        const size = isLead ? 50 : 34;
        return (
          <div
            key={m}
            style={{
              position: "absolute",
              left: x0 + (x1 - x0) * k(m) - size / 2,
              top: y - size / 2,
              width: size,
              height: size,
              borderRadius: "50%",
              overflow: "hidden",
              border: isLead ? `3px solid ${P.accent}` : "2px solid rgba(255,255,255,0.85)",
              boxShadow: isLead ? `0 0 18px ${P.accent}` : "0 2px 6px rgba(0,0,0,0.4)",
            }}
          >
            <Img src={staticFile(`flags/${run.countries[m].iso2}.svg`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
        );
      })}
    </div>
  );
};

export const CelebrationHud: React.FC<{ run: RunData; time: number; fps: number }> = ({ run, time, fps }) => {
  const P = run.palette;
  const frame = Math.round(time * fps);
  const sp = (delay: number) => spring({ frame: frame - Math.round(delay * fps), fps, config: { damping: 13, stiffness: 120 } });
  const podium = run.finishTimes
    .map((t, m) => ({ t, m }))
    .filter((x) => x.t != null)
    .sort((a, b) => a.t! - b.t!)
    .slice(0, 3);
  const w = run.countries[run.winner];
  const flash = interpolate(time, [0, 0.25], [1, 0], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: FONT, color: "white" }}>
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 50%, rgba(0,0,0,0.55) 100%)" }} />
      <div style={{ position: "absolute", top: 210, left: 0, right: 0, textAlign: "center", transform: `scale(${0.6 + sp(0.05) * 0.4})`, opacity: sp(0.05) }}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 190,
            lineHeight: 0.9,
            letterSpacing: 10,
            background: "linear-gradient(180deg, #fff6c8 0%, #ffd23f 45%, #e8a200 100%)",
            WebkitBackgroundClip: "text",
            color: "transparent",
            filter: "drop-shadow(0 6px 24px rgba(255,190,0,0.45))",
          }}
        >
          CHAMPION
        </div>
      </div>
      <div style={{ position: "absolute", top: 410, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, opacity: sp(0.3), transform: `translateY(${(1 - sp(0.3)) * 60}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <Flag c={w} w={120} h={84} radius={14} />
          <div style={{ fontSize: 76, fontWeight: 900, letterSpacing: -1, textShadow: "0 4px 24px rgba(0,0,0,0.5)" }}>{w.name}</div>
        </div>
        <div style={{ padding: "8px 26px", borderRadius: 999, background: "rgba(255,255,255,0.12)", border: BORDER, fontSize: 30, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
          {run.winnerTime.toFixed(2)} s
        </div>
      </div>
      <div style={{ position: "absolute", top: 1400, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 18 }}>
        {podium.slice(1).map((p, i) => {
          const k = sp(0.8 + i * 0.15);
          return (
            <div
              key={p.m}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "12px 22px 12px 12px",
                borderRadius: 18,
                background: GLASS,
                border: BORDER,
                opacity: k,
                transform: `translateY(${(1 - k) * 40}px)`,
              }}
            >
              <div style={{ width: 40, height: 40, borderRadius: 12, background: MEDAL[i + 1], color: "#141414", fontWeight: 900, fontSize: 24, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {i + 2}
              </div>
              <Flag c={run.countries[p.m]} w={54} h={38} radius={6} />
              <div>
                <div style={{ fontSize: 26, fontWeight: 800 }}>{run.countries[p.m].code}</div>
                <div style={{ fontSize: 17, opacity: 0.75, fontVariantNumeric: "tabular-nums" }}>+{(p.t! - run.winnerTime).toFixed(2)}s</div>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", top: 1515, left: 0, right: 0, textAlign: "center", opacity: sp(1.6), fontSize: 26, fontWeight: 700, letterSpacing: 5, color: P.accent }}>
        WHICH COUNTRY SHOULD RACE NEXT?
      </div>
      <div style={{ position: "absolute", inset: 0, background: "white", opacity: flash }} />
    </div>
  );
};
