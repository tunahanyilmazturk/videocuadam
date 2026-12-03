/**
 * Video ici arayuz. Reels guvenli alanlari: ust ~150 px, alt ~380 px ve sag
 * kenardaki dugme sutunu bos birakilir. Metin Turkce; renkler, toplar ve
 * sayilar sayesinde dil bilmeyen izleyici de takip edebilir.
 */
import React from "react";
import { interpolate, spring } from "remotion";
import { videoTimesOf } from "../../../core/timeline";
import { countsAt, type LbsRun } from "../run";

const BEBAS = "'Bebas Neue', Inter, sans-serif";
const INTER = "Inter, sans-serif";
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

const Ball: React.FC<{ hex: string; size: number; style?: React.CSSProperties }> = ({ hex, size, style }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: "50%",
      background: `radial-gradient(circle at 34% 30%, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.25) 16%, ${hex} 42%, ${hex} 70%, rgba(0,0,0,0.55) 100%)`,
      boxShadow: `0 ${size * 0.08}px ${size * 0.25}px rgba(0,0,0,0.45)`,
      flex: "0 0 auto",
      ...style,
    }}
  />
);

const vtOf = (run: LbsRun, simT: number) => videoTimesOf(run.timeline, simT)[0]?.videoT ?? null;

export const RaceHud: React.FC<{ run: LbsRun; t: number; vt: number; fps: number; phase: string }> = ({ run, t, vt, fps, phase }) => {
  const { alive, perTeam } = countsAt(run, t);
  const th = run.theme;
  const frame = Math.round(vt * fps);

  // son elemenin video zamani (sayac "pop" efekti)
  let lastV = -10;
  for (const e of run.eliminations) {
    if (e.t > t) break;
    lastV = vtOf(run, e.t) ?? lastV;
  }
  const pop = 1 + 0.14 * Math.exp(-(vt - lastV) * 9);

  // "RENGINI SEC!" giris yazisi
  const pickIn = spring({ frame, fps, config: { damping: 14, stiffness: 160 } });
  const pickOut = interpolate(vt, [2.1, 2.6], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pickK = pickIn * pickOut;

  // takim elendi bandi (en son olan)
  let banner: { name: string; hex: string; k: number } | null = null;
  run.teamOut.forEach((to, i) => {
    if (to == null) return;
    const v = vtOf(run, to);
    if (v == null || vt < v || vt > v + 1.7) return;
    const k = Math.min(clamp01((vt - v) / 0.18), clamp01((v + 1.7 - vt) / 0.25));
    if (!banner || k > 0) banner = { name: run.teams[i].name, hex: run.teams[i].hex, k };
  });

  // son iki top
  const twoIdx = run.eliminations.length >= run.ballCount - 2 ? run.eliminations[run.ballCount - 3] : null;
  const twoV = twoIdx ? vtOf(run, twoIdx.t) : null;
  const twoK = twoV != null && vt >= twoV && vt < twoV + 2.2 ? Math.min(clamp01((vt - twoV) / 0.2), clamp01((twoV + 2.2 - vt) / 0.3)) : 0;
  const lastTwo = twoK > 0 ? run.teamOf.map((tm, b) => ({ tm, b })).filter(({ b }) => !run.eliminations.some((e) => e.b === b && e.t <= t)) : [];

  const slow = phase === "slowmo" ? 1 : 0;

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: INTER, color: th.hud }}>
      {/* hafif vinyet */}
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 55%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)" }} />
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 560, background: "linear-gradient(180deg, rgba(8,9,12,0.78) 0%, rgba(8,9,12,0.45) 60%, rgba(8,9,12,0) 100%)" }} />

      {/* baslik */}
      <div style={{ position: "absolute", top: 168, left: 0, right: 0, textAlign: "center", fontFamily: BEBAS, fontSize: 78, letterSpacing: 3, lineHeight: 1, textShadow: "0 4px 18px rgba(0,0,0,0.6)" }}>
        {run.ballCount} TOP, <span style={{ color: th.accent }}>TEK KAZANAN</span>
      </div>

      {/* hayatta kalan sayaci */}
      <div style={{ position: "absolute", top: 262, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 18 }}>
        <div style={{ display: "flex", gap: -6 }}>
          {[0, 1, 2].map((i) => (
            <Ball key={i} hex={run.teams[i % run.teams.length].hex} size={34} style={{ marginLeft: i ? -12 : 0 }} />
          ))}
        </div>
        <div style={{ fontFamily: BEBAS, fontSize: 104, lineHeight: 1, transform: `scale(${pop})`, minWidth: 130, textAlign: "center", textShadow: "0 4px 18px rgba(0,0,0,0.6)" }}>{alive}</div>
        <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 4, opacity: 0.85 }}>HAYATTA</div>
      </div>

      {/* takim gostergeleri */}
      <div style={{ position: "absolute", top: 392, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        {run.teams.map((tm, i) => {
          const to = run.teamOut[i];
          const v = to != null ? vtOf(run, to) : null;
          const k = v != null ? clamp01((vt - v) / 0.55) : 0; // 0 = canli, 1 = tamamen kayboldu
          const w = 84 * (1 - k);
          return (
            <div key={tm.key} style={{ width: w, overflow: "hidden", display: "flex", justifyContent: "center", opacity: 1 - k, transform: `scale(${1 - 0.5 * k})` }}>
              <div style={{ width: 76, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <Ball hex={tm.hex} size={50} />
                <div style={{ fontFamily: BEBAS, fontSize: 40, lineHeight: 1, textShadow: "0 2px 10px rgba(0,0,0,0.7)" }}>{perTeam[i]}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* RENGINI SEC! */}
      {pickK > 0.01 ? (
        <div style={{ position: "absolute", top: 640, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 22, opacity: pickK, transform: `scale(${0.7 + 0.3 * pickK})` }}>
          <div style={{ fontFamily: BEBAS, fontSize: 150, lineHeight: 1, letterSpacing: 4, textShadow: "0 8px 30px rgba(0,0,0,0.7)" }}>RENGİNİ SEÇ!</div>
          <div style={{ display: "flex", gap: 14 }}>
            {run.teams.map((tm, i) => (
              <Ball key={tm.key} hex={tm.hex} size={58} style={{ transform: `translateY(${Math.sin(vt * 7 + i * 0.8) * 10}px)` }} />
            ))}
          </div>
        </div>
      ) : null}

      {/* takim elendi */}
      {banner ? (
        <div style={{ position: "absolute", top: 1310, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: (banner as { k: number }).k, transform: `translateY(${(1 - (banner as { k: number }).k) * 30}px)` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "14px 30px 14px 18px", borderRadius: 60, background: "rgba(12,13,17,0.82)", border: `3px solid ${(banner as { hex: string }).hex}` }}>
            <Ball hex={(banner as { hex: string }).hex} size={48} style={{ filter: "grayscale(0.2)" }} />
            <div style={{ fontFamily: BEBAS, fontSize: 64, lineHeight: 1, letterSpacing: 2 }}>
              {(banner as { name: string }).name} <span style={{ opacity: 0.75 }}>ELENDİ</span>
            </div>
          </div>
        </div>
      ) : null}

      {/* son iki top */}
      {twoK > 0 ? (
        <div style={{ position: "absolute", top: 1180, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: twoK, transform: `scale(${0.85 + 0.15 * twoK})` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20, padding: "14px 34px", borderRadius: 60, background: "rgba(12,13,17,0.82)" }}>
            {lastTwo.slice(0, 2).map(({ tm, b }, i) => (
              <React.Fragment key={b}>
                {i ? <div style={{ fontFamily: BEBAS, fontSize: 60, opacity: 0.8 }}>VS</div> : null}
                <Ball hex={run.teams[tm].hex} size={56} />
              </React.Fragment>
            ))}
            <div style={{ fontFamily: BEBAS, fontSize: 64, letterSpacing: 2, marginLeft: 6 }}>SON İKİ TOP!</div>
          </div>
        </div>
      ) : null}

      {/* agir cekim cubuklari */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 110 * slow, background: "black" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 110 * slow, background: "black" }} />
      {slow ? <div style={{ position: "absolute", top: 1430, left: 0, right: 0, textAlign: "center", fontSize: 30, fontWeight: 800, letterSpacing: 10, opacity: 0.9 }}>AĞIR ÇEKİM</div> : null}
    </div>
  );
};

export const CelebrationHud: React.FC<{ run: LbsRun; time: number; fps: number }> = ({ run, time, fps }) => {
  const tm = run.teams[run.winnerTeam];
  const f = Math.round(time * fps);
  const sp = (delay: number) => spring({ frame: f - Math.round(delay * fps), fps, config: { damping: 13, stiffness: 140 } });
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: INTER, color: run.theme.hud }}>
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 60%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.6) 100%)" }} />
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 760, background: "linear-gradient(180deg, rgba(8,9,12,0.85) 0%, rgba(8,9,12,0.4) 70%, rgba(8,9,12,0) 100%)" }} />
      <div style={{ position: "absolute", top: 190, left: 0, right: 0, textAlign: "center", fontSize: 34, fontWeight: 800, letterSpacing: 14, opacity: sp(0), color: run.theme.accent }}>KAZANAN</div>
      <div style={{ position: "absolute", top: 250, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 30, transform: `scale(${0.6 + 0.4 * sp(0.1)})`, opacity: sp(0.1) }}>
        <Ball hex={tm.hex} size={150} />
        <div style={{ fontFamily: BEBAS, fontSize: 210, lineHeight: 0.9, color: tm.hex, textShadow: "0 10px 40px rgba(0,0,0,0.65)", letterSpacing: 4 }}>{tm.name}</div>
      </div>
      <div style={{ position: "absolute", top: 480, left: 0, right: 0, textAlign: "center", fontSize: 38, fontWeight: 700, opacity: sp(0.45), transform: `translateY(${(1 - sp(0.45)) * 30}px)` }}>
        {run.ballCount} top arasından <b style={{ color: tm.hex }}>son kalan</b>
      </div>
      <div style={{ position: "absolute", top: 545, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 10, opacity: sp(0.7) }}>
        {run.teams.map((t, i) => (
          <Ball key={t.key} hex={t.hex} size={i === run.winnerTeam ? 46 : 30} style={{ opacity: i === run.winnerTeam ? 1 : 0.35, alignSelf: "center" }} />
        ))}
      </div>
    </div>
  );
};
