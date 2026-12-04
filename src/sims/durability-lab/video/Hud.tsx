/**
 * Turkce, sade HUD: giris basligi, test kartlari, canli olcumler, olay
 * bildirimleri, sonuc etiketi ve karsilastirma tablosu. Reels guvenli alani:
 * ust ~190 px ve alt ~420 px'e kritik bilgi konmaz; sag alt ikon bolgesi bos birakilir.
 */
import React from "react";
import { interpolate } from "remotion";
import { CUP_COLORS, type DlRun, RESULT_COLORS, S, type Segment, type StationRun, videoTimeOf } from "../run";

const BEBAS = "'Bebas Neue', Inter, sans-serif";
const INTER = "Inter, sans-serif";
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const ease = (x: number) => {
  const k = clamp(x, 0, 1);
  return 1 - Math.pow(1 - k, 3);
};

const tempColor = (T: number) => {
  if (T > 900) return "#ffd27a";
  if (T > 750) return "#ffa24a";
  if (T > 550) return "#ff6a3a";
  if (T > 200) return "#ff9b6b";
  return "#c9d6e6";
};

const fmtT = (t: number) => (t < 1 ? `${t.toFixed(3)} sn` : t < 10 ? `${t.toFixed(2)} sn` : `${t.toFixed(1)} sn`);

// ------------------------------------------------------------------ ikonlar
const Ic: React.FC<{ d: string; size?: number; color?: string }> = ({ d, size = 30, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const ICON = {
  temp: "M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z",
  weight: "M6 7h12l2 13H4L6 7zm3 0a3 3 0 1 1 6 0",
  clock: "M12 7v5l3 3M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  layers: "M12 3 2 8l10 5 10-5-10-5zM2 16l10 5 10-5M2 12l10 5 10-5",
  sag: "M3 6h18M5 6c2 8 12 8 14 0",
  cup: "M6 3h12l-1.5 17a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2L6 3z",
  fire: "M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8 0 4 3 7 7 7z",
};

// ------------------------------------------------------------------ ortak parcalar
export const Brand: React.FC<{ run: DlRun }> = ({ run }) => (
  <>
    <div style={{ position: "absolute", left: 64, top: 128, display: "flex", alignItems: "center", gap: 12, opacity: 0.78 }}>
      <svg width={30} height={30} viewBox="0 0 24 24">
        <path d="M12 2l8.66 5v10L12 22l-8.66-5V7z" fill="none" stroke={run.theme.accent} strokeWidth={2} />
        <circle cx={12} cy={12} r={3.2} fill={run.theme.accent} />
      </svg>
      <span style={{ fontFamily: INTER, fontWeight: 800, fontSize: 24, letterSpacing: 3.5, color: "#f2f4f7" }}>{run.brand}</span>
    </div>
    <div
      style={{
        position: "absolute",
        right: 64,
        top: 124,
        padding: "8px 16px",
        borderRadius: 999,
        border: "1.5px solid rgba(255,255,255,0.28)",
        background: "rgba(10,12,15,0.45)",
        fontFamily: INTER,
        fontWeight: 700,
        fontSize: 22,
        letterSpacing: 0.6,
        color: "#dfe5ec",
      }}
    >
      3D Fizik Simülasyonu
    </div>
  </>
);

const panel: React.CSSProperties = {
  background: "linear-gradient(180deg, rgba(14,16,20,0.78), rgba(10,11,14,0.66))",
  border: "1px solid rgba(255,255,255,0.10)",
  borderRadius: 26,
  boxShadow: "0 18px 50px rgba(0,0,0,0.45)",
  backdropFilter: "blur(6px)",
};

// ------------------------------------------------------------------ giris
export const IntroHud: React.FC<{ run: DlRun; vt: number; seg: Segment }> = ({ run, vt, seg }) => {
  const k = vt - seg.videoStart;
  const out = clamp((seg.videoEnd - vt) / 0.35, 0, 1);
  const a = ease(k / 0.45) * out;
  const b = ease((k - 0.35) / 0.45) * out;
  const c = ease((k - 0.7) / 0.5) * out;
  const title = `${run.object.mass} KG – ${Math.round(run.object.T0)}°C`;
  // ayni malzemenin kalinlik serisi: soru ve alt baslik buna gore degisir
  const series = run.stations.length > 1 && run.stations.every((s) => s.materialId === run.stations[0].materialId);
  return (
    <>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 760, background: "linear-gradient(180deg, rgba(0,0,0,0.65), rgba(0,0,0,0))" }} />
      <div style={{ position: "absolute", top: 250, left: 0, right: 0, textAlign: "center", opacity: a, transform: `scale(${0.9 + 0.1 * a})` }}>
        <div
          style={{
            fontFamily: BEBAS,
            fontSize: 168,
            lineHeight: 1,
            letterSpacing: 4,
            background: "linear-gradient(180deg,#fff3d6 0%,#ffb357 45%,#ff5a2a 100%)",
            WebkitBackgroundClip: "text",
            color: "transparent",
            filter: "drop-shadow(0 0 28px rgba(255,120,40,0.55))",
          }}
        >
          {title}
        </div>
        <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 34, color: "#cfd6df", marginTop: 6, letterSpacing: 1 }}>
          KIZGIN {run.object.materialName.toUpperCase()} {run.object.shape === "kure" ? "TOP" : run.object.shape === "kup" ? "KÜP" : "SİLİNDİR"} vs{" "}
          {series ? `${run.stations.length} KALINLIKTA ${run.stations[0].short}` : `${run.stations.length} MALZEME`}
        </div>
      </div>
      <div style={{ position: "absolute", top: 520, left: 0, right: 0, textAlign: "center", opacity: b, transform: `translateY(${(1 - b) * 20}px)` }}>
        <span style={{ fontFamily: INTER, fontWeight: 900, fontSize: 72, color: "#ffffff", textShadow: "0 6px 30px rgba(0,0,0,0.7)" }}>{series ? "Kaç milimetre yeter?" : "Hangisi dayanacak?"}</span>
      </div>
      <div style={{ position: "absolute", left: 60, right: 60, top: 1290, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 14, opacity: c }}>
        {run.stations.map((s) => (
          <div key={s.index} style={{ ...panel, borderRadius: 999, padding: "10px 20px", display: "flex", gap: 10, alignItems: "center" }}>
            <span style={{ fontFamily: INTER, fontWeight: 900, fontSize: 24, color: run.theme.accent }}>{s.index + 1}</span>
            <span style={{ fontFamily: INTER, fontWeight: 700, fontSize: 25, color: "#eef1f5" }}>{s.short}</span>
            <span style={{ fontFamily: INTER, fontWeight: 600, fontSize: 22, color: "#97a1ad" }}>{s.thicknessMm} mm</span>
          </div>
        ))}
      </div>
    </>
  );
};

// ------------------------------------------------------------------ test
const eventText = (st: StationRun, kind: string, value?: number): { text: string; color: string } | null => {
  switch (kind) {
    case "temas":
      return { text: "Temas", color: "#ffd27a" };
    case "duman":
      return { text: st.category === "polimer" ? "Duman: plastik bozunuyor" : "Duman: ısıl bozunma başladı", color: "#cfd6df" };
    case "tutusma":
      return { text: `Tutuştu · yüzey ${Math.round(value ?? st.ignitionC ?? 0)} °C`, color: "#ff9a3c" };
    case "yumusama":
      return { text: `Yumuşadı: camsı geçiş ${st.softeningC} °C aşıldı`, color: "#ffc35c" };
    case "komurlesme":
      return st.category === "polimer" ? { text: "Isıl bozunma başladı", color: "#ffb35c" } : { text: "Kömürleşme başladı", color: "#ffb35c" };
    case "akma":
      return { text: "Plastik akma: kalıcı çökme", color: "#ffc35c" };
    case "erime":
      return { text: `Erime sıcaklığı (${st.meltC} °C) aşıldı`, color: "#ff7a3c" };
    case "catlak":
      return { text: "Çatladı!", color: "#ff3d6e" };
    case "yirtilma":
      return { text: "Yırtıldı!", color: "#ff5a3c" };
    case "delik":
      return { text: "Delik oluştu", color: "#ff5a3c" };
    case "bardak-catlak":
      return { text: "Bardak çatladı", color: "#ffb020" };
    case "bardak-kirik":
      return { text: "Bardak kırıldı", color: "#ff5a3c" };
  }
  return null;
};

export const TestHud: React.FC<{ run: DlRun; st: StationRun; s: Float32Array; t: number; vt: number; seg: Segment; fps: number }> = ({ run, st, s, t, vt, seg }) => {
  const n = run.stations.length;
  const segs = run.segments.filter((x) => x.station === st.index);
  const v0 = segs[0].videoStart;
  const vEnd = segs[segs.length - 1].videoEnd;
  const inA = ease((vt - v0) / 0.35);
  const outA = clamp((vEnd - vt) / 0.25, 0, 1);
  const vis = inA * outA;
  const Tb = s[S.Tb];
  const showResult = seg.kind === "sonuc";
  const speed =
    seg.rate === 0
      ? null
      : seg.rate < 0.95
        ? { text: `AĞIR ÇEKİM ×${seg.rate.toFixed(2)}`, color: "#7fd0ff" }
        : seg.rate > 1.05
          ? { text: `×${Math.round(seg.rate)} HIZLANDIRILMIŞ`, color: "#ffc35c" }
          : { text: "GERÇEK ZAMAN", color: "#b8c2cc" };
  // olay bildirimleri
  const toasts = st.events
    .map((e) => ({ e, vtE: videoTimeOf(run, st.index, e.t) }))
    .filter((x) => x.vtE != null && vt >= x.vtE && vt - x.vtE < 1.4)
    .map((x) => ({ ...x, info: eventText(st, x.e.kind, x.e.value) }))
    .filter((x) => x.info)
    .slice(-2);
  const sagMm = Math.max(0, s[S.w]) * 1000;
  const fallen = st.fallStart != null && t >= st.fallStart;

  return (
    <>
      {/* ust: test basligi */}
      <div style={{ position: "absolute", left: 60, right: 60, top: 196, opacity: vis, transform: `translateY(${(1 - inA) * -16}px)` }}>
        <div style={{ ...panel, padding: "20px 28px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontFamily: INTER, fontWeight: 800, fontSize: 24, letterSpacing: 3, color: run.theme.accent }}>
              TEST {st.index + 1}/{n}
            </div>
            <div style={{ fontFamily: BEBAS, fontSize: 74, lineHeight: 1.02, color: "#f6f7f9", letterSpacing: 1.5 }}>{st.name.toUpperCase()}</div>
            <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 28, color: "#aab4bf" }}>
              {st.thicknessMm} mm · {st.sizeCm} cm levha · {run.support.name.split(" (")[0].toLowerCase()} üzerinde
            </div>
          </div>
          <Dots run={run} current={st.index} vt={vt} />
        </div>
      </div>
      {/* hiz etiketi */}
      {speed ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 470, textAlign: "center", opacity: vis * (showResult ? 0 : 1) }}>
          <span style={{ fontFamily: INTER, fontWeight: 900, fontSize: 28, letterSpacing: 2.5, color: speed.color, padding: "8px 18px", borderRadius: 999, background: "rgba(0,0,0,0.45)", border: `1.5px solid ${speed.color}55` }}>
            {speed.text}
          </span>
        </div>
      ) : null}
      {/* olaylar */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 540, display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        {!showResult &&
          toasts.map(({ e, vtE, info }, k) => {
            const age = vt - (vtE as number);
            const op = ease(age / 0.15) * clamp((1.4 - age) / 0.3, 0, 1) * vis;
            return (
              <div key={`${e.kind}-${k}`} style={{ opacity: op, transform: `scale(${0.92 + 0.08 * ease(age / 0.15)})`, fontFamily: INTER, fontWeight: 800, fontSize: 34, color: info!.color, padding: "10px 24px", borderRadius: 18, background: "rgba(8,9,12,0.62)", border: `1.5px solid ${info!.color}66` }}>
                {info!.text}
              </div>
            );
          })}
      </div>
      {/* sonuc */}
      {showResult ? <ResultBanner run={run} st={st} k={vt - seg.videoStart} out={clamp((seg.videoEnd - vt) / 0.2, 0, 1)} /> : null}
      {/* canli olcumler */}
      <div style={{ position: "absolute", left: 60, right: 60, top: 1236, opacity: vis }}>
        <div style={{ ...panel, padding: "18px 22px", display: "grid", gridTemplateColumns: "1.25fr 1fr 1fr", gap: 14 }}>
          <Metric icon={ICON.temp} label={`${run.object.materialName} top`} value={`${Math.round(Tb)} °C`} color={tempColor(Tb)} big />
          <Metric icon={ICON.weight} label="Kütle" value={`${run.object.mass} kg`} color="#e6ebf0" />
          <Metric icon={ICON.clock} label="Test süresi" value={fmtT(Math.max(0, t))} color="#e6ebf0" />
          <Metric icon={ICON.layers} label="Yüzey (en sıcak)" value={`${Math.round(s[S.Tmax])} °C`} color={tempColor(s[S.Tmax])} />
          <Metric icon={ICON.sag} label="Çökme" value={fallen ? "—" : `${sagMm.toFixed(1)} mm`} color="#e6ebf0" />
          <Metric icon={ICON.cup} label="Bardak" value={s[S.cupState] >= 2 ? "KIRILDI" : s[S.cupState] >= 1 ? "ÇATLADI" : "SAĞLAM"} color={s[S.cupState] >= 2 ? "#ff5a3c" : s[S.cupState] >= 1 ? "#ffb020" : "#7fd6ff"} />
        </div>
      </div>
    </>
  );
};

const Metric: React.FC<{ icon: string; label: string; value: string; color: string; big?: boolean }> = ({ icon, label, value, color, big }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 6px" }}>
    <div style={{ width: 48, height: 48, borderRadius: 14, background: "rgba(255,255,255,0.06)", display: "grid", placeItems: "center", color }}>
      <Ic d={icon} size={28} color={color} />
    </div>
    <div>
      <div style={{ fontFamily: INTER, fontWeight: 600, fontSize: 19, color: "#8f99a5", letterSpacing: 0.3 }}>{label}</div>
      <div style={{ fontFamily: INTER, fontWeight: 900, fontSize: big ? 40 : 31, color, fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{value}</div>
    </div>
  </div>
);

const Dots: React.FC<{ run: DlRun; current: number; vt: number }> = ({ run, current, vt }) => (
  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 26px)", gap: 10 }}>
    {run.stations.map((s) => {
      const sonuc = run.segments.find((x) => x.station === s.index && x.kind === "sonuc");
      const done = sonuc != null && vt >= sonuc.videoStart;
      const col = done ? RESULT_COLORS[s.result] : s.index === current ? "#ffffff" : "rgba(255,255,255,0.18)";
      return <div key={s.index} style={{ width: 26, height: 26, borderRadius: 13, background: col, boxShadow: s.index === current ? `0 0 0 3px rgba(255,255,255,0.25)` : "none" }} />;
    })}
  </div>
);

const ResultBanner: React.FC<{ run: DlRun; st: StationRun; k: number; out: number }> = ({ run, st, k, out }) => {
  const col = RESULT_COLORS[st.result];
  const a = ease(k / 0.22) * out;
  const sc = interpolate(k, [0, 0.12, 0.3], [1.35, 0.96, 1], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 860, display: "flex", flexDirection: "column", alignItems: "center", opacity: a }}>
      <div style={{ fontFamily: BEBAS, fontSize: 170, lineHeight: 1, color: col, letterSpacing: 6, transform: `scale(${sc})`, textShadow: `0 0 40px ${col}88, 0 10px 40px rgba(0,0,0,0.8)` }}>{st.result}</div>
      <div style={{ ...panel, marginTop: 10, padding: "14px 26px", textAlign: "center", maxWidth: 900 }}>
        <div style={{ fontFamily: INTER, fontWeight: 800, fontSize: 32, color: "#f1f3f6" }}>
          {st.resultDetail}
          {st.failTime != null ? <span style={{ color: "#aab4bf" }}> · t = {fmtT(st.failTime)}</span> : <span style={{ color: "#aab4bf" }}> · {run.maxSeconds} sn boyunca</span>}
        </div>
        <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 27, color: CUP_COLORS[st.cup], marginTop: 6 }}>
          Bardak: {st.cup}
          <span style={{ color: "#8f99a5", fontWeight: 600 }}> · {st.cupDetail}</span>
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ karsilastirma
export const FinalHud: React.FC<{ run: DlRun; vt: number; seg: Segment }> = ({ run, vt, seg }) => {
  const k = vt - seg.videoStart;
  const a = ease(k / 0.4);
  return (
    <>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,${0.55 * a}) 0%, rgba(0,0,0,${0.78 * a}) 40%, rgba(0,0,0,${0.82 * a}) 100%)` }} />
      <div style={{ position: "absolute", top: 200, left: 0, right: 0, textAlign: "center", opacity: a }}>
        <div style={{ fontFamily: BEBAS, fontSize: 120, color: "#fff", letterSpacing: 5, lineHeight: 1 }}>SONUÇLAR</div>
        <div style={{ fontFamily: INTER, fontWeight: 700, fontSize: 28, color: "#aab4bf", marginTop: 6 }}>
          {run.object.mass} kg {run.object.materialName.toLowerCase()} · {Math.round(run.object.T0)} °C · {Math.round(run.dropHeight * 1000) / 10} cm bırakma · aynı koşullar
        </div>
      </div>
      <div style={{ position: "absolute", left: 56, right: 56, top: 400, display: "flex", flexDirection: "column", gap: 14 }}>
        {run.stations.map((s, i) => {
          const r = ease((k - 0.25 - i * 0.12) / 0.35);
          const col = RESULT_COLORS[s.result];
          return (
            <div key={i} style={{ ...panel, padding: "16px 22px", display: "grid", gridTemplateColumns: "54px 1fr 250px", alignItems: "center", gap: 16, opacity: r, transform: `translateX(${(1 - r) * 60}px)` }}>
              <div style={{ width: 50, height: 50, borderRadius: 25, background: "rgba(255,255,255,0.07)", display: "grid", placeItems: "center", fontFamily: INTER, fontWeight: 900, fontSize: 26, color: run.theme.accent }}>{i + 1}</div>
              <div>
                <div style={{ fontFamily: INTER, fontWeight: 800, fontSize: 31, color: "#f3f5f8" }}>
                  {s.name} <span style={{ color: "#8f99a5", fontWeight: 700 }}>{s.thicknessMm} mm</span>
                </div>
                <div style={{ fontFamily: INTER, fontWeight: 600, fontSize: 22, color: "#9aa4b0", marginTop: 2, display: "flex", gap: 18 }}>
                  <span>{s.failTime != null ? `t = ${fmtT(s.failTime)}` : `${run.maxSeconds} sn+`}</span>
                  <span>yüzey {Math.round(s.stats.maxTop)} °C</span>
                  <span style={{ color: CUP_COLORS[s.cup] }}>bardak {s.cup.toLowerCase()}</span>
                </div>
              </div>
              <div style={{ justifySelf: "end", fontFamily: BEBAS, fontSize: 50, letterSpacing: 2, color: col, padding: "4px 16px", borderRadius: 14, border: `2px solid ${col}88`, background: `${col}18` }}>{s.result}</div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 70, right: 70, top: 1410, textAlign: "center", opacity: ease((k - 1.2) / 0.5), fontFamily: INTER, fontWeight: 600, fontSize: 22, lineHeight: 1.45, color: "#8a94a0" }}>
        Basitleştirilmiş 3D fizik modeli · tipik literatür malzeme verileri.
        <br />
        Gerçek laboratuvar deneyi değildir; gerçek sonuçlar farklı olabilir.
      </div>
    </>
  );
};

export const Footnote: React.FC<{ vt: number; seg: Segment }> = ({ seg }) =>
  seg.kind === "intro" || seg.kind === "final" ? null : (
    <div style={{ position: "absolute", left: 0, right: 0, top: 1498, textAlign: "center", fontFamily: INTER, fontWeight: 600, fontSize: 19, color: "rgba(200,208,218,0.55)" }}>
      Basitleştirilmiş fizik modeli · gerçek deney değildir
    </div>
  );
