/**
 * "Gala" sunum stili: Turkce, gece yarisi yayini gorunumu.
 *
 * Izleyiciyi sonuna kadar tutmak icin anlatim kancalari:
 *  - giris: "N ULKE · TEK KAZANAN / Ulkeni sec" + bayrak izgarasi, ardindan 3-2-1
 *  - takip edilen ulke (varsayilan Turkiye) ilk 5'te olmasa da sabit satirda gorunur
 *  - yaris ici kartlar: yeni lider, kafa kafaya, atak (hizli yukselis), yari yol (ilk 3),
 *    son duzluk, takip edilen ulke yukseldi; lider degisiminde altin kenar vurgusu
 *  - final (%80): ritim susar, kalp atisi + kirmizi nabiz vinyeti, "FINISE N m" sayaci
 *  - foto finis, kazanan, sampiyon ekrani + takip edilen ulkenin sonucu + yorum cagrisi
 *
 * Tum olaylar bake verisinden turetilir (kazanan ve siralama fizik motorundan gelir).
 * Guvenli alanlar: ust ~140px ve alt ~380px platform arayuzune birakilir.
 */
import React, { useMemo } from "react";
import { Img, interpolate, spring, staticFile } from "remotion";
import { simTimeAt, type TimelinePart, videoTimesOf } from "../../../core/timeline";
import { WORLD_NAMES } from "../config";
import { beatPulse, dramaTimes, FINAL_FRAC, leadPunch } from "../drama";
import type { Country } from "../countries";
import { type MarbleSampler, rankAt, type RunData } from "../run";
import { DISPLAY, FONT } from "./Hud";

const INK = "rgba(9, 11, 16, 0.80)";
const HAIR = "1px solid rgba(255,255,255,0.10)";
const IVORY = "#f4efe4";
const MUTED = "rgba(244,239,228,0.62)";
const UP = "#5fd39a";
const DOWN = "#ff7a6b";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const k = clamp01(x);
  return 1 - Math.pow(1 - k, 3);
};
const fade = (age: number, inT: number, hold: number, outT: number) =>
  interpolate(age, [0, inT, inT + hold, inT + hold + outT], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
const comma = (x: number, d = 2) => x.toFixed(d).replace(".", ",");

const FlagImg: React.FC<{ c: Country; w: number; h?: number; r?: number; ring?: string; style?: React.CSSProperties }> = ({ c, w, h, r = 6, ring, style }) => (
  <Img
    src={staticFile(`flags/${c.iso2}.svg`)}
    style={{
      width: w,
      height: h ?? Math.round((w * 2) / 3),
      objectFit: "cover",
      borderRadius: r,
      boxShadow: ring ? `0 0 0 3px ${ring}, 0 6px 18px rgba(0,0,0,0.45)` : "0 3px 10px rgba(0,0,0,0.4), inset 0 0 0 1px rgba(255,255,255,0.18)",
      ...style,
    }}
  />
);

// ------------------------------------------------------------------ olaylar
type GalaEvent =
  | { kind: "lider"; t: number; m: number }
  | { kind: "yari"; t: number; top: number[] }
  | { kind: "son"; t: number }
  | { kind: "yukseldi"; t: number; m: number; gain: number; rank: number }
  | { kind: "bitirdi"; t: number; m: number; rank: number }
  | { kind: "duello"; t: number; a: number; b: number }
  | { kind: "roket"; t: number; m: number; gain: number; rank: number };

export const buildEvents = (run: RunData, sampler: MarbleSampler): GalaEvent[] => {
  const ev: GalaEvent[] = [];
  const startS = run.track.segments[1]?.sStart ?? 0;
  const span = run.track.finishS - startS;
  const winT = run.winnerTime;
  const focus = run.focus;
  // lider degisimleri: cok sik olanlari seyrelt
  let lastLead = -9;
  for (const l of run.leadChanges) {
    if (l.t < 1.2 || l.t > winT) continue;
    if (l.t - lastLead < 1.6) continue;
    ev.push({ kind: "lider", t: l.t, m: l.m });
    lastLead = l.t;
  }
  let half = false;
  let fin = false;
  const rankHist: { t: number; r: number }[] = [];
  let lastGain = -9;
  // tum yarisanlar icin ayni kurallar: kafa kafaya ve hizli yukselis
  const orderHist: number[][] = [];
  let duelSince = -1;
  let duelPair = "";
  let lastDuel = -9;
  let duels = 0;
  let lastRocket = -9;
  let rockets = 0;
  for (let t = 0.5; t < winT; t += 0.1) {
    const s = sampler.at(t).s;
    const order = rankAt(s, run.finishTimes, t);
    const lead = clamp01((s[order[0]] - startS) / span);
    orderHist.push(order);
    if (t > 2.5 && lead < FINAL_FRAC) {
      const gap = s[order[0]] - s[order[1]];
      const pair = [order[0], order[1]].sort((x, y) => x - y).join("-");
      if (gap < 0.3) {
        if (duelSince < 0 || pair !== duelPair) {
          duelSince = t;
          duelPair = pair;
        } else if (t - duelSince >= 1.0 && t - lastDuel > 5 && duels < 2) {
          ev.push({ kind: "duello", t, a: order[0], b: order[1] });
          lastDuel = t;
          duels++;
          duelSince = 1e9;
        }
      } else duelSince = -1;
    }
    if (t > 5 && orderHist.length > 25 && t - lastRocket > 4 && rockets < 2 && lead < 0.9) {
      const past = orderHist[orderHist.length - 26];
      let best = -1;
      let bestGain = 0;
      for (let r = 1; r < 6; r++) {
        const m = order[r];
        const g = past.indexOf(m) - r;
        if (g > bestGain) {
          bestGain = g;
          best = m;
        }
      }
      if (best >= 0 && bestGain >= 4) {
        ev.push({ kind: "roket", t, m: best, gain: bestGain, rank: order.indexOf(best) + 1 });
        lastRocket = t;
        rockets++;
      }
    }
    if (!half && lead >= 0.5) {
      half = true;
      ev.push({ kind: "yari", t, top: order.slice(0, 3) });
    }
    if (!fin && lead >= 0.86 && winT - t > 1.4) {
      fin = true;
      ev.push({ kind: "son", t });
    }
    if (focus != null) {
      const r = order.indexOf(focus);
      rankHist.push({ t, r });
      const past = rankHist.find((h) => h.t >= t - 2.2);
      if (past && past.r - r >= 2 && t - lastGain > 3.5 && t > 2.5) {
        ev.push({ kind: "yukseldi", t, m: focus, gain: past.r - r, rank: r + 1 });
        lastGain = t;
      }
    }
  }
  if (focus != null && run.finishTimes[focus] != null && focus !== run.winner) {
    const ft = run.finishTimes[focus]!;
    const rank = run.finishTimes.filter((x) => x != null && x < ft).length + 1;
    ev.push({ kind: "bitirdi", t: ft, m: focus, rank });
  }
  return ev.sort((a, b) => a.t - b.t);
};

/** sim zamanindaki olayin video zamani (gorunmuyorsa null) */
const vOf = (run: RunData, t: number) => videoTimesOf(run.timeline, t)[0]?.videoT ?? null;

// ------------------------------------------------------------------ ana bilesen
export const GalaRaceHud: React.FC<{
  run: RunData;
  sampler: MarbleSampler;
  frame: number;
  fps: number;
  t: number;
  part: TimelinePart;
  order: number[];
  s: Float32Array;
}> = ({ run, sampler, frame, fps, t, part, order, s }) => {
  const P = run.palette;
  const GOLD = P.accent;
  const vt = frame / fps;
  const events = useMemo(() => buildEvents(run, sampler).map((e) => ({ e, v: vOf(run, e.t) })), [run, sampler]);
  const intro = run.timeline.parts.find((p) => p.phase === "intro");
  const raceV0 = intro ? intro.videoEnd : 0;
  // hook'lar erken donusten once kalmali
  const drama = useMemo(
    () => dramaTimes({ timeline: run.timeline, sampler, track: run.track, finishTimes: run.finishTimes, leadChanges: run.leadChanges }),
    [run, sampler],
  );

  if (part.phase === "intro") return <IntroOverlay run={run} k={vt - part.videoStart} len={part.videoEnd - part.videoStart} gold={GOLD} />;

  const winT = run.winnerTime;
  const finished = (m: number) => run.finishTimes[m] != null && run.finishTimes[m]! <= t;
  const clock = Math.min(t, winT);

  // kazananin video ani
  const winnerV = vOf(run, winT) ?? 999;
  const winSp = spring({ frame: frame - Math.round(winnerV * fps), fps, config: { damping: 15, stiffness: 150 } });

  // siralama hareketi: 1.2 sn onceki sira ile karsilastir
  const prevT = Math.max(0, t - 1.2);
  const prevOrder = rankAt(sampler.at(prevT).s, run.finishTimes, prevT);
  const ranks = smoothRanks(run, sampler, frame, fps);

  // aktif kart (en son baslayan, 1.9 sn gorunur)
  const live = events.filter((x) => x.v != null && vt >= x.v && vt - x.v < 1.9 && vt < winnerV - 0.05);
  const card = live.length ? live[live.length - 1] : null;

  const slow = run.timeline.parts.find((p) => p.phase === "slowmo");
  const slowK = slow
    ? interpolate(vt, [slow.videoStart - 0.2, slow.videoStart + 0.2, slow.videoEnd - 0.2, slow.videoEnd + 0.3], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 0;
  // gerilim: lider vurgusu, final kalp atisi ve finise kalan mesafe
  const inFinal = drama.finalV != null && vt >= drama.finalV && vt < drama.slowV;
  const punch = slowK === 0 ? leadPunch(drama.leadVs, vt) : 0;
  const pulse = inFinal ? beatPulse(drama.beats, vt) : 0;
  const finalK = drama.finalV != null ? clamp01((vt - drama.finalV) / 0.3) * (1 - clamp01((vt - drama.slowV + 0.1) / 0.3)) : 0;
  const toGo = Math.max(0, run.track.finishS - s[order[0]]);

  const goK = fade(vt - raceV0, 0.08, 0.32, 0.25);
  const goScale = interpolate(vt - raceV0, [0, 0.18, 0.65], [1.7, 1, 0.94], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: FONT, color: IVORY }}>
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.5) 100%)" }} />
      {finalK > 0 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: finalK * (0.35 + 0.65 * pulse),
            background: "radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 46%, rgba(150,14,20,0.55) 88%, rgba(110,0,8,0.8) 100%)",
          }}
        />
      ) : null}
      {punch > 0.01 ? <div style={{ position: "absolute", inset: 0, opacity: punch * 0.8, boxShadow: `inset 0 0 120px 18px ${GOLD}`, pointerEvents: "none" }} /> : null}

      {finalK > 0 ? (
        <div style={{ position: "absolute", right: 30, top: 330, textAlign: "right", opacity: finalK, transform: `scale(${1 + 0.05 * pulse})`, transformOrigin: "100% 0" }}>
          <div style={{ display: "inline-block", padding: "12px 22px 10px", borderRadius: 18, background: INK, border: `2px solid ${DOWN}`, boxShadow: `0 0 ${20 + 30 * pulse}px rgba(255,70,60,${0.25 + 0.4 * pulse})` }}>
            <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: 6, color: DOWN }}>FİNİŞE</div>
            <div style={{ fontFamily: DISPLAY, fontSize: 84, lineHeight: 0.95, fontVariantNumeric: "tabular-nums" }}>
              {Math.ceil(toGo)}
              <span style={{ fontSize: 44, marginLeft: 6, color: MUTED }}>m</span>
            </div>
          </div>
        </div>
      ) : null}

      <TopBar run={run} clock={clock} done={t >= winT} gold={GOLD} />
      <Progress run={run} s={s} order={order} finished={finished} gold={GOLD} />
      <Tower run={run} order={order} prevOrder={prevOrder} ranks={ranks} s={s} finished={finished} gold={GOLD} />

      {card && slowK === 0 ? <EventCard run={run} ev={card.e} age={vt - card.v!} gold={GOLD} /> : null}

      {goK > 0 ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 760, textAlign: "center", opacity: goK, transform: `scale(${goScale})` }}>
          <div style={{ fontFamily: DISPLAY, fontSize: 230, letterSpacing: 10, lineHeight: 1, color: IVORY, textShadow: `0 0 50px ${GOLD}aa, 0 10px 30px rgba(0,0,0,0.6)` }}>BAŞLA!</div>
        </div>
      ) : null}

      {slowK > 0 ? (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 130 * slowK, background: "#000" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 130 * slowK, background: "#000" }} />
          <div style={{ position: "absolute", left: 0, right: 0, top: 1235, textAlign: "center", opacity: slowK * (1 - clamp01((vt - winnerV + 0.15) / 0.15)) }}>
            <div style={{ fontFamily: DISPLAY, fontSize: 112, letterSpacing: 8, lineHeight: 1, textShadow: "0 6px 24px rgba(0,0,0,0.7)" }}>FOTO FİNİŞ</div>
            <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: 9, color: GOLD, marginTop: 6 }}>AĞIR ÇEKİM</div>
          </div>
        </>
      ) : null}

      {vt >= winnerV ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 1225, display: "flex", justifyContent: "center", opacity: winSp, transform: `translateY(${(1 - winSp) * 90}px)` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24, padding: "18px 38px 18px 20px", borderRadius: 24, background: INK, border: `2px solid ${GOLD}`, boxShadow: `0 0 60px ${GOLD}55` }}>
            <FlagImg c={run.countries[run.winner]} w={118} r={12} />
            <div>
              <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: 8, color: GOLD }}>KAZANAN</div>
              <div style={{ fontFamily: DISPLAY, fontSize: 76, letterSpacing: 2, lineHeight: 1 }}>{run.countries[run.winner].tr.toLocaleUpperCase("tr")}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ------------------------------------------------------------------ giris
const IntroOverlay: React.FC<{ run: RunData; k: number; len: number; gold: string }> = ({ run, k, len, gold }) => {
  const N = run.countries.length;
  const cdStart = len - 1.08;
  const titleOut = 1 - clamp01((k - (cdStart - 0.15)) / 0.2);
  const a = ease(k / 0.28) * titleOut;
  const b = ease((k - 0.18) / 0.3) * titleOut;
  const cols = N <= 9 ? 3 : N <= 16 ? 4 : N <= 25 ? 5 : 6;
  const fw = cols === 3 ? 190 : cols === 4 ? 160 : cols === 5 ? 132 : 112;
  const gap = cols >= 5 ? 14 : 20;
  const cd = k >= cdStart ? Math.min(2, Math.floor((k - cdStart) / 0.36)) : -1;
  const cdAge = k - cdStart - cd * 0.36;
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: FONT, color: IVORY }}>
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(3,4,7,0.86) 0%, rgba(3,4,7,0.55) 42%, rgba(3,4,7,0.72) 100%)" }} />
      {run.world === "japonya" ? <JapanBackdrop k={k} len={len} /> : null}
      <div style={{ position: "absolute", left: 0, right: 0, top: 230, textAlign: "center", opacity: a, transform: `translateY(${(1 - a) * -30}px)` }}>
        {run.world && run.world !== "studyo" ? (
          <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 10, color: gold, marginBottom: 14 }}>{WORLD_NAMES[run.world].toLocaleUpperCase("tr")} KUPASI</div>
        ) : null}
        <div style={{ fontFamily: DISPLAY, fontSize: 150, lineHeight: 0.92, letterSpacing: 6 }}>{N} ÜLKE</div>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 150,
            lineHeight: 0.92,
            letterSpacing: 6,
            background: `linear-gradient(180deg, #fff4d6 0%, ${gold} 55%, #a8782c 100%)`,
            WebkitBackgroundClip: "text",
            color: "transparent",
            filter: `drop-shadow(0 6px 26px ${gold}66)`,
          }}
        >
          TEK KAZANAN
        </div>
        <div style={{ fontSize: 40, fontWeight: 700, marginTop: 22, opacity: b, color: IVORY }}>Ülkeni seç, sonuna kadar izle</div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 690,
          display: "grid",
          gridTemplateColumns: `repeat(${cols}, ${fw}px)`,
          justifyContent: "center",
          gap,
          opacity: titleOut,
        }}
      >
        {run.countries.map((c, i) => {
          const p = ease((k - 0.25 - i * 0.025) / 0.25);
          const isFocus = i === run.focus;
          return (
            <div key={c.iso2} style={{ opacity: p, transform: `scale(${0.7 + 0.3 * p})`, textAlign: "center" }}>
              <FlagImg c={c} w={fw} r={10} ring={isFocus ? gold : undefined} />
              <div style={{ fontSize: cols >= 5 ? 20 : 24, fontWeight: 800, marginTop: 8, letterSpacing: 1.5, color: isFocus ? gold : MUTED }}>{c.code}</div>
            </div>
          );
        })}
      </div>
      {cd >= 0 ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 640, textAlign: "center" }}>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 440,
              lineHeight: 1,
              color: cd === 2 ? gold : IVORY,
              opacity: 1 - clamp01((cdAge - 0.22) / 0.14),
              transform: `scale(${interpolate(cdAge, [0, 0.12, 0.36], [1.45, 1, 0.9], { extrapolateRight: "clamp" })})`,
              textShadow: "0 12px 40px rgba(0,0,0,0.6)",
            }}
          >
            {3 - cd}
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ------------------------------------------------------------------ dunya giris arka plani
/** Japonya girisi: alacakaranlik gogu, kirmizi gunes, karli Fuji, sis, torii ve dusen yapraklar */
const JapanBackdrop: React.FC<{ k: number; len: number }> = ({ k, len }) => {
  const op = ease(k / 0.35) * (1 - clamp01((k - (len - 0.12)) / 0.12));
  const rise = (1 - ease(k / 0.9)) * 70;
  const petals = Array.from({ length: 22 }, (_, i) => {
    const x0 = (i * 397) % 1080;
    const y0 = (i * 613) % 1920;
    const sp = 140 + ((i * 53) % 90);
    const y = (((y0 + k * sp) % 2000) + 2000) % 2000 - 40;
    const x = x0 + Math.sin(k * 1.6 + i) * 28 + k * 30;
    const r = 7 + (i % 4) * 2.2;
    return <ellipse key={i} cx={x} cy={y} rx={r} ry={r * 0.62} transform={`rotate(${(k * 90 + i * 37) % 360} ${x} ${y})`} fill={i % 3 ? "#ffc3d2" : "#fff1f5"} opacity={0.85} />;
  });
  return (
    <svg viewBox="0 0 1080 1920" width={1080} height={1920} style={{ position: "absolute", inset: 0, opacity: op }}>
      <defs>
        <linearGradient id="jp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#141a3f" />
          <stop offset="0.45" stopColor="#3a3c78" />
          <stop offset="0.72" stopColor="#d98aa6" />
          <stop offset="1" stopColor="#ffc9cf" />
        </linearGradient>
        <radialGradient id="jp-glow">
          <stop offset="0" stopColor="#ff6b6b" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ff6b6b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="jp-fuji" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7b7fbe" />
          <stop offset="1" stopColor="#33366a" />
        </linearGradient>
        <linearGradient id="jp-mist" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd6e0" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffd6e0" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffd6e0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="1080" height="1920" fill="url(#jp-sky)" opacity={0.9} />
      <g transform={`translate(0 ${rise})`}>
        <circle cx="540" cy="900" r="360" fill="url(#jp-glow)" />
        <circle cx="540" cy="900" r="215" fill="#ff4a57" />
      </g>
      <path d="M -90 1440 Q 330 1090 452 872 L 628 872 Q 750 1090 1170 1440 Z" fill="url(#jp-fuji)" />
      <path d="M 452 872 L 628 872 Q 662 925 694 968 L 658 952 L 626 996 L 590 955 L 545 1006 L 503 953 L 466 992 L 428 956 L 388 972 Q 420 925 452 872 Z" fill="#f6f0f6" />
      <rect x="0" y="1150" width="1080" height="200" fill="url(#jp-mist)" />
      <path d="M 0 1500 Q 180 1400 360 1460 Q 560 1370 760 1450 Q 930 1390 1080 1440 L 1080 1920 L 0 1920 Z" fill="#262a55" />
      <rect x="0" y="1330" width="1080" height="160" fill="url(#jp-mist)" />
      {/* torii silueti */}
      <g fill="#c7303a" opacity={0.95}>
        <rect x="118" y="1540" width="22" height="250" />
        <rect x="268" y="1540" width="22" height="250" />
        <rect x="92" y="1588" width="224" height="16" />
        <path d="M 66 1528 Q 204 1546 342 1528 L 346 1550 Q 204 1566 62 1550 Z" />
        <rect x="80" y="1514" width="248" height="14" fill="#1b1c2e" />
      </g>
      {/* sakura dali */}
      <g>
        <path d="M 1080 1520 Q 960 1560 880 1640 Q 830 1690 760 1700" stroke="#2a1b1e" strokeWidth="14" fill="none" strokeLinecap="round" />
        <path d="M 930 1600 Q 900 1560 860 1550" stroke="#2a1b1e" strokeWidth="8" fill="none" strokeLinecap="round" />
        {[
          [1040, 1510, 26],
          [990, 1545, 30],
          [930, 1590, 24],
          [870, 1545, 22],
          [880, 1640, 26],
          [800, 1690, 22],
          [760, 1705, 18],
          [1000, 1600, 20],
        ].map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? "#ffb3c6" : "#ffd3de"} />
        ))}
      </g>
      {petals}
    </svg>
  );
};

// ------------------------------------------------------------------ ust bar
const TopBar: React.FC<{ run: RunData; clock: number; done: boolean; gold: string }> = ({ run, clock, done, gold }) => (
  <div style={{ position: "absolute", top: 146, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 22, padding: "10px 30px", borderRadius: 16, background: INK, border: HAIR }}>
      <div style={{ fontFamily: DISPLAY, fontSize: 42, letterSpacing: 4, lineHeight: 1, paddingTop: 4 }}>
        {run.countries.length} ÜLKE <span style={{ color: gold }}>YARIŞI</span>
      </div>
      <div style={{ width: 1, height: 32, background: "rgba(255,255,255,0.2)" }} />
      <div style={{ fontSize: 38, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: done ? gold : IVORY, minWidth: 112, textAlign: "right" }}>{comma(clock)}</div>
    </div>
  </div>
);

// ------------------------------------------------------------------ ilerleme
const Progress: React.FC<{ run: RunData; s: Float32Array; order: number[]; finished: (m: number) => boolean; gold: string }> = ({ run, s, order, finished, gold }) => {
  const x0 = 110;
  const x1 = 940;
  const y = 262;
  const startS = run.track.segments[1]?.sStart ?? 0;
  const k = (m: number) => (finished(m) ? 1 : clamp01((s[m] - startS) / (run.track.finishS - startS)));
  const lead = k(order[0]);
  const shown = new Set([...order.slice(0, 3), ...(run.focus != null ? [run.focus] : [])]);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: 1080 }}>
      <div style={{ position: "absolute", left: x0, top: y - 2, width: x1 - x0, height: 4, borderRadius: 4, background: "rgba(244,239,228,0.2)" }} />
      <div style={{ position: "absolute", left: x0, top: y - 2, width: (x1 - x0) * lead, height: 4, borderRadius: 4, background: gold, boxShadow: `0 0 14px ${gold}88` }} />
      <div style={{ position: "absolute", left: x1 + 14, top: y - 15, fontSize: 22, fontWeight: 800, color: MUTED, fontVariantNumeric: "tabular-nums" }}>%{Math.round(lead * 100)}</div>
      {[...order]
        .reverse()
        .filter((m) => shown.has(m))
        .map((m) => {
          const isLead = m === order[0];
          const isFocus = m === run.focus;
          const size = isLead ? 46 : 34;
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
                border: isLead ? `3px solid ${gold}` : isFocus ? `3px solid ${IVORY}` : "2px solid rgba(244,239,228,0.7)",
                boxShadow: "0 3px 10px rgba(0,0,0,0.5)",
              }}
            >
              <Img src={staticFile(`flags/${run.countries[m].iso2}.svg`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            </div>
          );
        })}
    </div>
  );
};

// ------------------------------------------------------------------ siralama kulesi
const smoothRanks = (run: RunData, sampler: MarbleSampler, frame: number, fps: number): Float32Array => {
  const N = run.countries.length;
  const acc = new Float32Array(N);
  const K = 14;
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

const TOP = 5;
const ROW_H = 58;
const ROW_GAP = 6;

const Tower: React.FC<{
  run: RunData;
  order: number[];
  prevOrder: number[];
  ranks: Float32Array;
  s: Float32Array;
  finished: (m: number) => boolean;
  gold: string;
}> = ({ run, order, prevOrder, ranks, s, finished, gold }) => {
  const top = 330;
  const W = 316;
  const focus = run.focus;
  const focusRank = focus != null ? order.indexOf(focus) : -1;
  const row = (m: number, exact: number, y: number, pinned: boolean) => {
    const c = run.countries[m];
    const isLead = exact === 0;
    const isFocus = m === focus;
    const delta = prevOrder.indexOf(m) - exact;
    const fin = finished(m);
    return (
      <div
        key={`${m}${pinned ? "p" : ""}`}
        style={{
          position: "absolute",
          top: y,
          left: 0,
          width: W,
          height: ROW_H,
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "0 14px 0 10px",
          borderRadius: 12,
          background: isLead ? `linear-gradient(90deg, ${gold}, #d9a64e)` : INK,
          border: isFocus && !isLead ? `2px solid ${IVORY}` : HAIR,
          color: isLead ? "#17130b" : IVORY,
          boxShadow: isLead ? `0 6px 26px ${gold}55` : "0 6px 18px rgba(0,0,0,0.3)",
          zIndex: 50 - exact,
        }}
      >
        <div style={{ width: 34, textAlign: "center", fontFamily: DISPLAY, fontSize: 38, lineHeight: 1, paddingTop: 4 }}>{exact + 1}</div>
        <FlagImg c={c} w={46} h={31} r={5} />
        <div style={{ fontWeight: 800, fontSize: isFocus && pinned ? 22 : 25, letterSpacing: 1 }}>{isFocus && pinned ? c.tr : c.code}</div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, fontSize: 17, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
          {delta !== 0 && !fin ? <span style={{ color: isLead ? "#17130b" : delta > 0 ? UP : DOWN, fontSize: 16 }}>{delta > 0 ? "▲" : "▼"}{Math.abs(delta)}</span> : null}
          {fin ? (
            <span style={{ opacity: 0.9 }}>{comma(run.finishTimes[m]!)}</span>
          ) : exact > 0 ? (
            <span style={{ opacity: 0.75 }}>-{comma(Math.max(0, s[order[0]] - s[m]), 1)} m</span>
          ) : null}
        </div>
      </div>
    );
  };
  const visible = run.countries.map((_, m) => m).filter((m) => ranks[m] < TOP - 0.02 || order.indexOf(m) < TOP);
  return (
    <div style={{ position: "absolute", left: 30, top, width: W }}>
      <div style={{ position: "relative", height: TOP * (ROW_H + ROW_GAP), overflow: "hidden" }}>
        {visible.map((m) => row(m, order.indexOf(m), Math.min(ranks[m], TOP) * (ROW_H + ROW_GAP), false))}
      </div>
      {focus != null && focusRank >= TOP ? (
        <div style={{ position: "relative", height: ROW_H, marginTop: 10 }}>{row(focus, focusRank, 0, true)}</div>
      ) : null}
    </div>
  );
};

// ------------------------------------------------------------------ olay karti
const EventCard: React.FC<{ run: RunData; ev: GalaEvent; age: number; gold: string }> = ({ run, ev, age, gold }) => {
  const k = fade(age, 0.18, 1.35, 0.3);
  const shell = (children: React.ReactNode, accent = gold) => (
    <div style={{ position: "absolute", left: 0, right: 0, top: 1240, display: "flex", justifyContent: "center", opacity: k, transform: `translateY(${(1 - k) * 26}px) scale(${0.94 + 0.06 * k})` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20, padding: "16px 32px 16px 18px", borderRadius: 22, background: INK, border: `2px solid ${accent}`, boxShadow: "0 14px 40px rgba(0,0,0,0.45)" }}>{children}</div>
    </div>
  );
  const label = (text: string, color = gold) => <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: 7, color }}>{text}</div>;
  const big = (text: string) => <div style={{ fontFamily: DISPLAY, fontSize: 62, letterSpacing: 2, lineHeight: 1 }}>{text}</div>;
  if (ev.kind === "lider") {
    const c = run.countries[ev.m];
    return shell(
      <>
        <FlagImg c={c} w={92} r={10} />
        <div>
          {label("YENİ LİDER")}
          {big(c.tr.toLocaleUpperCase("tr"))}
        </div>
      </>,
    );
  }
  if (ev.kind === "yari") {
    return shell(
      <>
        <div>
          {label("YARI YOL")}
          {big("İLK ÜÇ")}
        </div>
        <div style={{ display: "flex", gap: 14, marginLeft: 6 }}>
          {ev.top.map((m, i) => (
            <div key={m} style={{ textAlign: "center" }}>
              <FlagImg c={run.countries[m]} w={70} r={8} />
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 5, color: i === 0 ? gold : MUTED }}>
                {i + 1}. {run.countries[m].code}
              </div>
            </div>
          ))}
        </div>
      </>,
    );
  }
  if (ev.kind === "son") {
    return shell(
      <div style={{ textAlign: "center", padding: "0 10px" }}>
        {label("SON DÜZLÜK")}
        {big("KİM KAZANACAK?")}
      </div>,
    );
  }
  if (ev.kind === "duello") {
    const A = run.countries[ev.a];
    const B = run.countries[ev.b];
    return shell(
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ textAlign: "center" }}>
          <FlagImg c={A} w={84} r={9} />
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 5 }}>{A.code}</div>
        </div>
        <div style={{ textAlign: "center", padding: "0 4px" }}>
          {label("LİDERLİK İÇİN")}
          {big("KAFA KAFAYA")}
        </div>
        <div style={{ textAlign: "center" }}>
          <FlagImg c={B} w={84} r={9} />
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 5 }}>{B.code}</div>
        </div>
      </div>,
    );
  }
  if (ev.kind === "roket") {
    const c = run.countries[ev.m];
    return shell(
      <>
        <FlagImg c={c} w={92} r={10} />
        <div>
          {label(`▲ ${ev.gain} SIRA BİRDEN`, UP)}
          {big(`${c.tr.toLocaleUpperCase("tr")} ATAĞA KALKTI`)}
        </div>
      </>,
      UP,
    );
  }
  if (ev.kind === "yukseldi") {
    const c = run.countries[ev.m];
    return shell(
      <>
        <FlagImg c={c} w={92} r={10} />
        <div>
          {label(`▲ ${ev.gain} SIRA YÜKSELDİ`, UP)}
          {big(`${c.tr.toLocaleUpperCase("tr")} ŞİMDİ ${ev.rank}.`)}
        </div>
      </>,
      UP,
    );
  }
  const c = run.countries[ev.m];
  return shell(
    <>
      <FlagImg c={c} w={92} r={10} />
      <div>
        {label("BİTİŞ ÇİZGİSİ", IVORY)}
        {big(`${c.tr.toLocaleUpperCase("tr")} ${ev.rank}. OLDU`)}
      </div>
    </>,
    IVORY,
  );
};

// ------------------------------------------------------------------ kutlama
export const GalaCelebrationHud: React.FC<{ run: RunData; sampler: MarbleSampler; time: number; fps: number }> = ({ run, sampler, time, fps }) => {
  const gold = run.palette.accent;
  const frame = Math.round(time * fps);
  const sp = (d: number) => spring({ frame: frame - Math.round(d * fps), fps, config: { damping: 14, stiffness: 120 } });
  const ranked = run.finishTimes
    .map((ft, m) => ({ ft, m }))
    .filter((x) => x.ft != null)
    .sort((a, b) => a.ft! - b.ft!);
  const w = run.countries[run.winner];
  const focus = run.focus;
  // bitiremeyenler icin yarisin son anindaki sira
  const finalOrder = useMemo(() => {
    const cel = run.timeline.parts.find((p) => p.phase === "celebration");
    const tEnd = cel ? simTimeAt(run.timeline, Math.max(0, cel.videoStart - 1e-3)).t : run.winnerTime;
    return rankAt(sampler.at(tEnd).s, run.finishTimes, tEnd);
  }, [run, sampler]);
  const focusRank = focus != null ? finalOrder.indexOf(focus) + 1 : 0;
  const focusDone = focus != null && run.finishTimes[focus] != null;
  const flash = interpolate(time, [0, 0.25], [0.85, 0], { extrapolateRight: "clamp" });
  const focusLine =
    focus == null
      ? null
      : focus === run.winner
        ? `${run.countries[focus].tr} şampiyon!`
        : focusDone
          ? `${run.countries[focus].tr} ${focusRank}. oldu`
          : `${run.countries[focus].tr} ${focusRank}. sırada kaldı`;
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: FONT, color: IVORY }}>
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 48%, rgba(0,0,0,0.6) 100%)" }} />
      <div style={{ position: "absolute", top: 200, left: 0, right: 0, textAlign: "center", opacity: sp(0.05), transform: `scale(${0.7 + 0.3 * sp(0.05)})` }}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 180,
            lineHeight: 0.9,
            letterSpacing: 10,
            background: `linear-gradient(180deg, #fff4d6 0%, ${gold} 55%, #a8782c 100%)`,
            WebkitBackgroundClip: "text",
            color: "transparent",
            filter: `drop-shadow(0 8px 28px ${gold}55)`,
          }}
        >
          ŞAMPİYON
        </div>
      </div>
      <div style={{ position: "absolute", top: 395, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, opacity: sp(0.3), transform: `translateY(${(1 - sp(0.3)) * 50}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <FlagImg c={w} w={124} r={14} />
          <div style={{ fontFamily: DISPLAY, fontSize: 96, letterSpacing: 2, lineHeight: 1, textShadow: "0 4px 24px rgba(0,0,0,0.5)" }}>{w.tr.toLocaleUpperCase("tr")}</div>
        </div>
        <div style={{ padding: "8px 24px", borderRadius: 999, background: INK, border: HAIR, fontSize: 28, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{comma(run.winnerTime)} sn</div>
      </div>
      <div style={{ position: "absolute", top: 1330, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 16 }}>
        {ranked.slice(1, 3).map((p, i) => {
          const k = sp(0.75 + i * 0.12);
          return (
            <div key={p.m} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 20px 10px 12px", borderRadius: 16, background: INK, border: HAIR, opacity: k, transform: `translateY(${(1 - k) * 34}px)` }}>
              <div style={{ fontFamily: DISPLAY, fontSize: 40, lineHeight: 1, color: i === 0 ? "#dfe6ee" : "#e09a62", paddingTop: 4 }}>{i + 2}</div>
              <FlagImg c={run.countries[p.m]} w={54} r={6} />
              <div>
                <div style={{ fontSize: 24, fontWeight: 800 }}>{run.countries[p.m].code}</div>
                <div style={{ fontSize: 16, color: MUTED, fontVariantNumeric: "tabular-nums" }}>+{comma(p.ft! - run.winnerTime)} sn</div>
              </div>
            </div>
          );
        })}
      </div>
      {focusLine && focusRank !== 2 && focusRank !== 3 ? (
        <div style={{ position: "absolute", top: 1440, left: 0, right: 0, textAlign: "center", opacity: sp(1.1) }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 14, padding: "10px 24px 10px 12px", borderRadius: 16, background: INK, border: `2px solid ${IVORY}` }}>
            <FlagImg c={run.countries[focus!]} w={50} r={6} />
            <span style={{ fontSize: 30, fontWeight: 800 }}>{focusLine}</span>
          </span>
        </div>
      ) : null}
      <div style={{ position: "absolute", top: 1515, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: sp(1.6), transform: `translateY(${(1 - sp(1.6)) * 20}px)` }}>
        <div style={{ padding: "14px 28px", borderRadius: 18, background: INK, border: `2px solid ${gold}`, textAlign: "center", lineHeight: 1.25 }}>
          <div style={{ fontSize: 32, fontWeight: 800 }}>Sıradaki yarışta hangi ülke olsun?</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: gold, marginTop: 4 }}>Yorumlara yaz</div>
        </div>
      </div>
      <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: flash }} />
    </div>
  );
};
