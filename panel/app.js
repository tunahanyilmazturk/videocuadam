/* Physics Video Studio — panel arayuzu (vanilla JS, derleme gerektirmez) */
(() => {
"use strict";

// ---------------------------------------------------------------- yardimcilar
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtBytes = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + " GB" : (b / 1e6).toFixed(1) + " MB");
const fmtDate = (t) => (t ? new Date(t).toLocaleString("tr-TR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const fmtSec = (s) => (s == null ? "—" : `${Number(s).toFixed(1)} sn`);
const fmtElapsed = (s) => (s < 60 ? `${s} sn` : `${Math.floor(s / 60)} dk ${s % 60} sn`);
const randSeed = () => Math.random().toString(36).slice(2, 8);

const ICONS = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  plus: "M12 5v14|M5 12h14",
  grid: "M4 4h6v6H4z|M14 4h6v6h-6z|M4 14h6v6H4z|M14 14h6v6h-6z",
  route: "M6 3v12|M18 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z|M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  list: "M8 6h13|M8 12h13|M8 18h13|M3 6h.01|M3 12h.01|M3 18h.01",
  film: "M4 4h16v16H4z|M4 8h16|M4 16h16|M8 4v16|M16 4v16",
  layers: "M12 2l10 5-10 5L2 7z|M2 17l10 5 10-5|M2 12l10 5 10-5",
  tag: "M12 2l3 7h7l-5.5 4 2 7L12 16l-6.5 4 2-7L2 9h7z",
  sliders: "M4 21v-7|M4 10V3|M12 21v-9|M12 8V3|M20 21v-5|M20 12V3|M1 14h6|M9 8h6|M17 16h6",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z|M21 21l-4.3-4.3",
  play: "M7 4l13 8-13 8z",
  download: "M12 3v12|M7 10l5 5 5-5|M4 21h16",
  edit: "M4 20h4L19 9l-4-4L4 16z|M14 6l4 4",
  trash: "M3 6h18|M8 6V4h8v2|M6 6l1 14h10l1-14",
  folder: "M3 6h6l2 2h10v11H3z",
  star: "M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.3L12 17.3l-5.6 3.1 1.1-6.3L3 9.7l6.2-.9z",
  sparkle: "M12 3v4|M12 17v4|M3 12h4|M17 12h4|M6 6l2.5 2.5|M15.5 15.5L18 18|M6 18l2.5-2.5|M15.5 8.5L18 6",
  image: "M3 5h18v14H3z|M3 16l5-5 4 4 3-3 6 6",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  x: "M6 6l12 12|M18 6L6 18",
  refresh: "M20 11a8 8 0 1 0 2 5|M20 4v7h-7",
  cpu: "M9 9h6v6H9z|M4 4h16v16H4z",
  check: "M5 12l5 5 9-10",
  terminal: "M4 17l6-6-6-6|M12 19h8",
  dice: "M4 4h16v16H4z|M8 8h.01|M16 8h.01|M12 12h.01|M8 16h.01|M16 16h.01",
  copy: "M9 9h11v11H9z|M5 15V5h10",
  cancel: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z|M9 9l6 6|M15 9l-6 6",
  alert: "M12 3l10 18H2z|M12 10v4|M12 17h.01",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z|M12 7v5l3 2",
  disk: "M4 6h16v12H4z|M4 10h16|M8 14h.01",
  zap: "M13 2L3 14h7l-1 8 10-12h-7z",
  share: "M4 12v7h16v-7|M12 3v12|M8 7l4-4 4 4",
  reset: "M3 12a9 9 0 1 0 3-6.7|M3 4v5h5",
  save: "M5 3h11l3 3v15H5z|M8 3v5h8V3|M8 21v-6h8v6",
  pause: "M8 5v14|M16 5v14",
  flame: "M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z",
};
const icon = (name, size = 18) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(ICONS[name] || "")
    .split("|")
    .map((d) => `<path d="${d}"/>`)
    .join("")}</svg>`;

const LOAD_LABEL = { dusuk: "Düşük", normal: "Normal", yuksek: "Hızlı" };
const LOAD_HINT = {
  dusuk: "Bilgisayar rahat kullanılır, render en uzun sürer.",
  normal: "Dengeli. Render sürerken bilgisayar biraz yavaşlar.",
  yuksek: "En hızlı render. Bu sırada bilgisayarı kullanmak zorlaşır.",
};

/** Dayaniklilik testi hazir malzeme setleri (kutuphanedeki malzemelerle). */
const LAB_PRESETS = [
  { name: "Varsayılan 6 malzeme", rows: [["kagit", 0.1], ["folyo", 0.02], ["polikarbonat", 2], ["kontrplak", 5], ["aluminyum", 3], ["seramik", 10]] },
  { name: "Alüminyum kalınlık serisi", rows: [["aluminyum", 0.5], ["aluminyum", 1], ["aluminyum", 2], ["aluminyum", 3], ["aluminyum", 5]] },
  { name: "Ahşap kalınlık serisi", rows: [["kontrplak", 3], ["kontrplak", 5], ["kontrplak", 9], ["kontrplak", 12], ["kontrplak", 18]] },
  { name: "Plastik kalınlık serisi", rows: [["polikarbonat", 1], ["polikarbonat", 2], ["polikarbonat", 4], ["polikarbonat", 6]] },
  { name: "Kağıt, ahşap, seramik", rows: [["kagit", 0.1], ["kontrplak", 5], ["seramik", 10]] },
];

const RESULT_CLASS = { DAYANDI: "ok", "DELİNDİ": "pierce", KIRILDI: "break", "DEFORME OLDU": "deform" };
const CUP_CLASS = { "SAĞLAM": "ok", "ÇATLADI": "deform", KIRILDI: "break" };

const STATUS_LABEL = { queued: "Sırada", running: "İşleniyor", done: "Tamamlandı", failed: "Başarısız", cancelled: "İptal edildi", ready: "Hazır", planned: "Yakında", taslak: "Taslak", hazir: "Paylaşılmaya hazır", paylasildi: "Paylaşıldı" };

const SEGMENTS = [
  { t: "Rampa ve pimler", d: "Eğimli yol, metal pimler bilyeyi saptırır.", i: "route" },
  { t: "Viraj", d: "Keskin sağa/sola dönüş.", i: "route" },
  { t: "Spiral rampa", d: "Merkez kolon etrafında aşağı dönen yol.", i: "route" },
  { t: "Girdap hunisi", d: "Eğimli huni, bilyeler dibe doğru döner.", i: "route" },
  { t: "Sarkaç çekiçler", d: "Salınan çekiçler parkurda engel oluşturur.", i: "route" },
  { t: "Dönen pervaneler", d: "Dönen bıçaklar bilyeleri savurur.", i: "route" },
  { t: "Hareketli platform", d: "İleri geri kayan plakalar.", i: "route" },
  { t: "Cam tünel", d: "Kapalı, şeffaf tünel bölümü.", i: "route" },
  { t: "Plinko düşüşü", d: "Pimli dikey pano, rastgele sekmeler.", i: "route" },
  { t: "Atlama", d: "Yukarı çıkış ve düşüş alanı.", i: "route" },
];

// ---------------------------------------------------------------- api / ui kabugu
async function api(path, opts = {}) {
  const r = await fetch(path, {
    method: opts.method || "GET",
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try {
    data = await r.json();
  } catch {}
  if (!r.ok) throw new Error(data.error || "İşlem tamamlanamadı.");
  return data;
}

function toast(msg, kind = "info") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.classList.add("out"), 3200);
  setTimeout(() => el.remove(), 3700);
}

function modal({ title, body = "", actions = [], wide = false, onMount }) {
  return new Promise((resolve) => {
    const root = $("#modal-root");
    root.innerHTML = `
      <div class="modal-back">
        <div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
          <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Kapat">${icon("x")}</button></div>
          <div class="modal-body">${body}</div>
          ${actions.length ? `<div class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.kind || "ghost"}" data-act="${i}">${esc(a.label)}</button>`).join("")}</div>` : ""}
        </div>
      </div>`;
    const back = root.querySelector(".modal-back");
    const close = (v) => {
      document.removeEventListener("keydown", onKey);
      root.innerHTML = "";
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === "Escape") close(undefined);
    };
    document.addEventListener("keydown", onKey);
    root.querySelector("[data-close]").onclick = () => close(undefined);
    back.addEventListener("mousedown", (e) => {
      if (e.target === back) close(undefined);
    });
    root.querySelectorAll("[data-act]").forEach((b) => {
      b.onclick = async () => {
        const a = actions[+b.dataset.act];
        try {
          const v = a.get ? await a.get(root) : a.value;
          if (a.get && v === false) return;
          close(v);
        } catch (e) {
          toast(e.message, "err");
        }
      };
    });
    onMount && onMount(root);
  });
}

const confirmBox = (title, text, okLabel = "Onayla") =>
  modal({
    title,
    body: `<p class="muted" style="margin:0;white-space:pre-line">${esc(text)}</p>`,
    actions: [
      { label: "Vazgeç", value: false },
      { label: okLabel, kind: "danger", value: true },
    ],
  });

let pollers = [];
const every = (ms, fn) => pollers.push(setInterval(fn, ms));
const clearPollers = () => {
  pollers.forEach(clearInterval);
  pollers = [];
};

// ---------------------------------------------------------------- durum
const S = { boot: null, form: null, pendingTemplate: null };

const ROUTES = {
  genel: { title: "Genel Bakış", icon: "home", render: renderOverview },
  yeni: { title: "Yeni Video Oluştur", icon: "plus", render: renderNew },
  simulasyonlar: { title: "Simülasyon Türleri", icon: "grid", render: renderSims },
  parkur: { title: "Parkur Editörü", icon: "route", render: renderTrack },
  kuyruk: { title: "Üretim Kuyruğu", icon: "list", render: renderQueue },
  kutuphane: { title: "Video Kütüphanesi", icon: "film", render: renderLibrary },
  sablonlar: { title: "Hazır Şablonlar", icon: "layers", render: renderTemplates },
  marka: { title: "Marka Ayarları", icon: "tag", render: renderBrand },
  sistem: { title: "Sistem Ayarları", icon: "sliders", render: renderSystem },
};

function renderNav() {
  $("#nav").innerHTML = Object.entries(ROUTES)
    .map(([k, r]) => `<button class="nav-item" data-route="${k}">${icon(r.icon, 18)}<span>${esc(r.title)}</span></button>`)
    .join("");
  $$(".nav-item").forEach((b) => (b.onclick = () => (location.hash = "#/" + b.dataset.route)));
}

async function go() {
  clearPollers();
  const key = (location.hash.replace(/^#\/?/, "") || "genel");
  const r = ROUTES[key] || ROUTES.genel;
  const k = ROUTES[key] ? key : "genel";
  $$(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.route === k));
  $("#page-title").textContent = r.title;
  $("#topbar-right").innerHTML = "";
  document.title = `${r.title} · Physics Video Studio`;
  const main = $("#main");
  main.innerHTML = `<div class="loading">Yükleniyor…</div>`;
  try {
    await r.render(main);
  } catch (e) {
    main.innerHTML = `<div class="error-box">${esc(e.message)}</div>`;
  }
}

// ---------------------------------------------------------------- sistem mini kutu
async function refreshSysMini() {
  try {
    const s = await api("/api/system");
    $("#sm-cpu").textContent = s.cpu.percent == null ? "ölçülüyor" : `%${s.cpu.percent}`;
    $("#sm-ram").textContent = `${s.ram.usedGB} / ${s.ram.totalGB} GB`;
  } catch {}
}

// ---------------------------------------------------------------- genel bakis
async function renderOverview(main) {
  const o = await api("/api/overview");
  const t = o.totals;
  const sys = o.system;
  main.innerHTML = `
    <div class="hero">
      <div><h2>Stüdyo özeti</h2><p>Üretimler, kuyruk ve sistem durumu tek bakışta.</p></div>
      <div class="row">
        <button class="btn" data-go="kuyruk">${icon("list")} Kuyruğu aç</button>
        <button class="btn primary" data-go="yeni">${icon("plus")} Yeni video</button>
      </div>
    </div>
    <div class="stats">
      ${stat("film", "Toplam video", t.videos, t.today ? `Bugün ${t.today} yeni` : "Bugün henüz yok")}
      ${stat("star", "Favoriler", t.favorites, "Kütüphanede işaretli")}
      ${stat("list", "Kuyrukta", t.queued, t.running ? `${t.running} işleniyor` : "Şu an boşta")}
      ${stat("alert", "Başarısız", t.failed, t.failed ? "Yeniden deneyebilirsin" : "Sorun yok")}
    </div>
    <div class="two-col mt">
      <div class="grid">
        <div class="card card-pad">
          <div class="between"><div class="card-title">Son videolar</div><button class="btn sm ghost" data-go="kutuphane">Tümünü gör</button></div>
          ${o.recent.length ? `<div class="vgrid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${o.recent.map(miniCard).join("")}</div>` : emptyBox("Henüz video yok", "Yeni bir video oluşturup kuyruğa ekleyebilirsin.", `<button class="btn primary" data-go="yeni">${icon("plus")} Yeni video</button>`)}
        </div>
        <div class="card card-pad">
          <div class="card-title">Çalışan üretimler</div>
          ${o.running.length ? o.running.map(runningRow).join("") : `<div class="muted">Şu an çalışan üretim yok.</div>`}
        </div>
      </div>
      <div class="card card-pad">
        <div class="card-title">Sistem</div>
        <div class="sys-list">
          ${sysItem("CPU", sys.cpu.percent, sys.cpu.percent == null ? "ölçülüyor" : `%${sys.cpu.percent} · ${sys.cpu.cores} çekirdek`)}
          ${sysItem("RAM", sys.ram.percentUsed, `${sys.ram.usedGB} / ${sys.ram.totalGB} GB`)}
          ${sys.disk ? sysItem("Disk", sys.disk.percentUsed, `${sys.disk.freeGB} GB boş / ${sys.disk.totalGB} GB`) : ""}
          <div class="sys-item"><div class="top"><span>GPU</span><b class="muted">Okunamıyor</b></div><div class="hint" style="margin:0">GPU kullanımı bu sürümde ölçülmüyor. Gerçek değer gösterilmez.</div></div>
        </div>
      </div>
    </div>`;
  bindGo(main);
  if (!overviewTimer) {
    overviewTimer = setInterval(() => {
      const route = location.hash.replace(/^#\/?/, "") || "genel";
      const m = document.getElementById("main");
      if (route === "genel" && m) renderOverview(m).catch(() => {});
    }, 4000);
  }
}
let overviewTimer = null;

const stat = (ic, k, v, s) => `<div class="card stat"><div class="k">${icon(ic, 16)} ${esc(k)}</div><div class="v">${v}</div><div class="s">${esc(s)}</div></div>`;
const sysItem = (label, pct, text) =>
  `<div class="sys-item"><div class="top"><span>${label}</span><b>${esc(text)}</b></div><div class="bar ${pct != null && pct < 70 ? "ok" : ""}"><i style="width:${pct ?? 0}%"></i></div></div>`;
const miniCard = (v) => `
  <div class="vcard">
    <div class="vcover" style="${v.cover ? `background-image:url('${v.cover}')` : ""}">
      ${v.cover ? "" : icon("film", 26)}
      <button class="play" data-play="${esc(v.file)}" aria-label="Oynat">${icon("play", 20)}</button>
    </div>
    <div class="vbody"><div class="vname" title="${esc(v.title)}">${esc(v.title)}</div><div class="vmeta">${fmtSec(v.durationSec)} · ${fmtDate(v.createdAt)}</div></div>
  </div>`;
const runningRow = (r) => `
  <div style="margin-bottom:14px">
    <div class="between"><b style="font-size:13.5px">${esc(r.title)}</b><span class="muted" style="font-size:12px">%${r.progress}</span></div>
    <div class="bar" style="margin:8px 0 6px"><i style="width:${r.progress}%"></i></div>
    <div class="muted" style="font-size:12px">${esc(r.stage)} · ${fmtElapsed(r.elapsed)}</div>
  </div>`;

function emptyBox(title, text, action = "") {
  return `<div class="empty"><h3>${esc(title)}</h3><div>${esc(text)}</div>${action}</div>`;
}

function bindGo(root) {
  $$("[data-go]", root).forEach((b) => (b.onclick = () => (location.hash = "#/" + b.dataset.go)));
  $$("[data-play]", root).forEach((b) => (b.onclick = () => openPlayer(b.dataset.play)));
}

// ---------------------------------------------------------------- yeni video
function defaultValues(simId) {
  const sim = S.boot.sims.find((s) => s.id === simId);
  const v = {};
  sim.fields.forEach((f) => (v[f.key] = f.def));
  return v;
}

function formValues() {
  return S.form.values;
}

async function renderNew(main) {
  const sims = S.boot.sims;
  if (!S.form) {
    S.form = { sim: "marble-race", values: defaultValues("marble-race"), quality: "standart", mode: "tek", adv: false, batch: { count: 10, base: "toplu", marbleMin: 12, marbleMax: 20, durationMin: 28, durationMax: 40, paletteRotate: true, lengthVary: true } };
    S.form.values.seed = randSeed();
  }
  if (S.pendingTemplate) {
    const t = S.pendingTemplate;
    S.pendingTemplate = null;
    S.form.sim = t.simId;
    S.form.values = { ...defaultValues(t.simId), ...t.settings, seed: randSeed() };
  }
  const libs = (await api("/api/library")).videos;
  const latest = libs.find((v) => v.simId === S.form.sim);

  main.innerHTML = `
    <div class="page-head">
      <div><h2>Simülasyon seç</h2><p>Her tür kendi ayarlarıyla gelir.</p></div>
    </div>
    <div class="sims" id="sims">
      ${sims.filter((s) => s.status === "ready").map((s) => `
        <button class="simcard ${s.id === S.form.sim ? "on" : ""}" data-sim="${s.id}" aria-pressed="${s.id === S.form.sim}">
          <div class="ic">${icon(s.id === "durability-lab" ? "flame" : "zap", 18)}</div>
          <span class="t">${esc(s.title)}</span>
          <div class="d">${esc(s.description)}</div>
        </button>`).join("")}
    </div>
    ${sims.some((s) => s.status !== "ready") ? `<div class="planned-line"><span class="muted">Yakında:</span> ${sims.filter((s) => s.status !== "ready").map((s) => `<span class="planned-chip">${esc(s.title)}</span>`).join("")}</div>` : ""}
    <div class="two-col">
      <div class="card card-pad" id="form-card"></div>
      <div class="preview-wrap">
        ${S.form.sim === "durability-lab" ? `<div class="card card-pad lab-preview" id="lab-preview"><div class="muted">Sonuçlar hesaplanıyor…</div></div>` : ""}
        <div class="card card-pad">
          <div class="card-title">Önizleme</div>
          <div class="phone" id="phone">
            ${latest ? `<video src="/out/${encodeURIComponent(latest.file)}" controls playsinline preload="metadata"></video>` : `<div class="ph">${icon("film", 30)}<div style="margin-top:10px">Henüz video yok.<br/>İlk videoyu üret, burada izleyebilirsin.</div></div>`}
            <div class="safe"></div><div class="safe-label">Reels güvenli alanı</div>
          </div>
          <div class="hint">Bu, son üretilen videodur. Canlı 3D önizleme henüz yok; hızlı görmek için taslak kaliteyle üretebilirsin.</div>
          <div class="summary" id="summary"></div>
        </div>
      </div>
    </div>`;

  $$("[data-sim]", main).forEach((b) => (b.onclick = () => {
    if (b.disabled) return;
    S.form.sim = b.dataset.sim;
    S.form.values = defaultValues(S.form.sim);
    S.form.values.seed = randSeed();
    renderNew(main);
  }));
  drawForm(main);
}

function drawForm(main) {
  const sim = S.boot.sims.find((s) => s.id === S.form.sim);
  const v = S.form.values;
  // dayaniklilik testinde malzeme sayisinin otesindeki yuvalari gizle
  const slotHidden = (f) => {
    const m = /^mat(\d+)(Mm)?$/.exec(f.key);
    return !!m && Number(m[1]) > Number(v.materialCount ?? 6);
  };
  const fields = sim.fields.filter((f) => !slotHidden(f));
  const basic = fields.filter((f) => !f.advanced);
  const adv = fields.filter((f) => f.advanced);
  const card = $("#form-card", main);
  card.innerHTML = `
    <div class="between" style="margin-bottom:14px">
      <div><h3>${esc(sim.title)}</h3><div class="muted" style="font-size:12.5px;margin-top:3px">Temel ayarlar</div></div>
      <button class="btn sm ghost" id="reset-form" title="Varsayılanlara dön">${icon("reset", 15)} Sıfırla</button>
    </div>
    ${basic.map((f) => fieldHtml(f, v)).join("")}
    ${adv.length ? `<details class="adv"><summary>${icon("sliders", 16)} Gelişmiş ayarlar</summary>${adv.map((f) => fieldHtml(f, v)).join("")}</details>` : ""}
    <div class="sec-title">Çıktı</div>
    <div class="field">
      <div class="field-head"><span class="label">Kalite</span></div>
      <div class="seg" id="quality">${S.boot.qualities.map((q) => `<button data-q="${q.value}" class="${S.form.quality === q.value ? "on" : ""}">${esc(q.label)}</button>`).join("")}</div>
      <div class="hint">${S.form.quality === "taslak" ? "Yarım çözünürlük, en hızlı." : S.form.quality === "yuksek" ? "En iyi görüntü, en yavaş render." : "Yayın için dengeli kalite."}</div>
    </div>
    <div class="sec-title">Üretim modu</div>
    <div class="seg" id="mode" style="margin-bottom:14px">
      <button data-m="tek" class="${S.form.mode === "tek" ? "on" : ""}">Tek video</button>
      <button data-m="toplu" class="${S.form.mode === "toplu" ? "on" : ""}">Toplu üretim</button>
    </div>
    ${S.form.mode === "toplu" ? batchHtml() : ""}
    <div class="submit-bar">
      <div class="muted" style="font-size:13px">${S.form.mode === "toplu" ? `${S.form.batch.count} video kuyruğa eklenecek` : "Video kuyruğa eklenecek ve sırayla üretilecek"}</div>
      <div class="row">
        <button class="btn ghost" id="save-tpl">${icon("save", 16)} Şablon olarak kaydet</button>
        ${S.form.mode === "toplu"
          ? `<button class="btn primary" id="submit">${icon("layers", 16)} ${S.form.batch.count} videoyu kuyruğa ekle</button>`
          : `<button class="btn primary" id="submit">${icon("plus", 16)} Kuyruğa ekle</button>`}
      </div>
    </div>`;

  const sum = $("#summary", main);
  sum.innerHTML = summaryHtml();

  bindForm(main, sim);
  schedulePreview();
}

function fieldHtml(f, v) {
  if (S.form?.sim === "durability-lab") {
    if (/^mat\d+(Mm)?$/.test(f.key)) return "";
    if (f.key === "materialCount") return materialTableHtml(v);
  }
  const hint = f.hint ? `<div class="hint">${esc(f.hint)}</div>` : "";
  if (f.type === "seed") {
    return `<div class="field"><div class="field-head"><span class="label">${esc(f.label)}</span></div>
      <div class="row"><input class="input" data-k="seed" value="${esc(v.seed)}" maxlength="40" spellcheck="false" /><button class="btn" data-rand title="Rastgele seed">${icon("dice", 16)}</button></div>${hint}</div>`;
  }
  if (f.type === "int" || f.type === "number") {
    const step = f.step ?? 1;
    return `<div class="field"><div class="field-head"><span class="label">${esc(f.label)}</span></div>
      <div class="range-row"><input type="range" min="${f.min}" max="${f.max}" step="${step}" value="${v[f.key]}" data-range="${f.key}" />
      <input class="input small" type="number" min="${f.min}" max="${f.max}" step="${step}" value="${v[f.key]}" data-k="${f.key}" /></div>${hint}</div>`;
  }
  if (f.type === "select" && f.key === "palette") {
    return `<div class="field"><div class="field-head"><span class="label">${esc(f.label)}</span></div>
      <div class="chips">${f.options.map((o) => {
        const sw = S.boot.paletteSwatches[o.value];
        return `<button class="chip ${v[f.key] === o.value ? "on" : ""}" data-chip="${f.key}" data-val="${o.value}">${sw ? `<span class="swatches">${sw.map((c) => `<i style="background:${c}"></i>`).join("")}</span>` : ""}${esc(o.label)}</button>`;
      }).join("")}</div>${hint}</div>`;
  }
  if (f.type === "select") {
    return `<div class="field"><span class="label">${esc(f.label)}</span><select class="select" data-k="${f.key}">${f.options.map((o) => `<option value="${o.value}" ${v[f.key] === o.value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>${hint}</div>`;
  }
  if (f.type === "json") {
    return `<div class="field"><span class="label">${esc(f.label)}</span><textarea class="textarea" style="font-family:ui-monospace,Consolas,monospace;font-size:12.5px" data-k="${f.key}" spellcheck="false">${esc(v[f.key] ?? f.def)}</textarea>${hint}</div>`;
  }
  if (f.type === "bool") {
    return `<div class="field"><div class="between"><span class="label" style="margin:0">${esc(f.label)}</span><label class="switch"><input type="checkbox" data-bool="${f.key}" ${v[f.key] ? "checked" : ""}/><span></span></label></div>${hint}</div>`;
  }
  return "";
}

function materialTableHtml(v) {
  const n = Number(v.materialCount);
  const mats = S.boot.labMaterials || {};
  const rows = Array.from({ length: n }, (_, k) => {
    const i = k + 1;
    const id = v[`mat${i}`];
    return `<div class="mrow">
      <span class="mnum" aria-hidden="true">${i}</span>
      <select class="select" data-mat="${i}" aria-label="${i}. malzeme">${Object.entries(mats).map(([key, m]) => `<option value="${key}" ${key === id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select>
      <label class="mthick"><input class="input" type="number" min="0.01" max="30" step="0.01" value="${v[`mat${i}Mm`]}" data-k="mat${i}Mm" aria-label="${i}. malzeme kalınlığı (mm)" /><span>mm</span></label>
      <button class="icon-btn danger" data-mrm="${i}" title="Bu malzemeyi çıkar" aria-label="${i}. malzemeyi çıkar" ${n <= 1 ? "disabled" : ""}>${icon("x", 15)}</button>
    </div>`;
  });
  return `<div class="field">
    <div class="field-head"><span class="label">Test malzemeleri</span><span class="muted" style="font-size:12px">${n} / 6</span></div>
    <div class="mtable">${rows.join("")}</div>
    <button class="btn sm ghost madd" data-madd ${n >= 6 ? "disabled" : ""}>${icon("plus", 15)} Malzeme ekle</button>
    <div class="presets"><span class="label">Hazır setler</span><div class="chips">${LAB_PRESETS.map((p, i) => `<button class="chip" data-preset="${i}">${esc(p.name)}</button>`).join("")}</div></div>
    <div class="hint">Her test aynı cisim, sıcaklık ve yükseklikle yapılır; yalnızca malzeme değişir. Malzeme türü değişince kalınlık kütüphane varsayılanına döner.</div>
  </div>`;
}

// ---------------------------------------------------------------- dayaniklilik on hesabi
let previewTimer = null;
let previewSeq = 0;
function schedulePreview() {
  if (S.form?.sim !== "durability-lab") return;
  clearTimeout(previewTimer);
  const box = $("#lab-preview");
  if (box) box.classList.add("busy");
  previewTimer = setTimeout(runPreview, 350);
}

async function runPreview() {
  const seq = ++previewSeq;
  const box = $("#lab-preview");
  if (!box) return;
  try {
    const d = await api("/api/preview", { method: "POST", body: { simId: "durability-lab", settings: S.form.values } });
    if (seq !== previewSeq || !$("#lab-preview")) return;
    box.innerHTML = labPreviewHtml(d);
  } catch (e) {
    if (seq !== previewSeq || !$("#lab-preview")) return;
    box.innerHTML = `<div class="between"><h3 class="lp-title">Sonuç tahmini</h3></div><div class="error-box">${esc(e.message)}</div><div class="hint">Bu ayarlarla video üretilemez. Yukarıdaki değeri düzeltince tahmin yenilenir.</div>`;
  }
  box.classList.remove("busy");
}

function labPreviewHtml(d) {
  const held = d.results.filter((r) => r.result === "DAYANDI").length;
  const rows = d.results
    .map((r) => {
      const when = r.failTime != null ? `${r.failTime < 1 ? r.failTime.toFixed(2) : r.failTime.toFixed(1)} sn` : "test sonuna kadar";
      return `<tr>
        <td><b>${esc(r.name)}</b><div class="sub">${r.thicknessMm} mm · en sıcak yüzey ${r.maxTopC} °C${r.overridden?.length ? " · özellik düzenlendi" : ""}</div></td>
        <td><span class="res ${RESULT_CLASS[r.result] || ""}">${esc(r.result)}</span><div class="sub">${esc(when)} · ${esc(r.detail)}</div></td>
        <td><span class="cup ${CUP_CLASS[r.cup] || ""}">${esc(r.cup)}</span></td>
      </tr>`;
    })
    .join("");
  return `
    <div class="between"><h3 class="lp-title">Sonuç tahmini</h3><span class="lp-meta">${d.computeMs} ms</span></div>
    <p class="lp-lead">${held ? `${d.results.length} malzemeden <b>${held}</b> tanesi dayanıyor.` : `${d.results.length} malzemenin hiçbiri dayanmıyor.`} Video yaklaşık <b>${d.durationSec} sn</b> olacak.</p>
    <table class="rtable">
      <thead><tr><th>Malzeme</th><th>Sonuç</th><th>Bardak</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="hint">${d.object.massKg} kg ${esc(d.object.name.toLowerCase())}, ${d.object.temperatureC} °C, ${d.object.sizeCm} cm · ${esc(d.support.name)}, iç çap ${d.support.innerDiameterCm} cm. Videodaki sonuçla aynı hesap; basitleştirilmiş fizik modelidir, gerçek deney değildir.</div>`;
}

function batchHtml() {
  const b = S.form.batch;
  const arena = S.form.sim === "last-ball-standing";
  if (S.form.sim === "durability-lab") {
    return `
    <div class="card card-pad" style="background:var(--bg-2);margin-bottom:14px">
      <div class="card-title" style="margin-bottom:12px">Toplu üretim kuralları</div>
      <div class="batch-grid">
        <div><span class="label">Video sayısı</span><input class="input" type="number" min="1" max="50" data-b="count" value="${b.count}" /></div>
        <div><span class="label">Temel seed</span><input class="input" data-b="base" value="${esc(b.base)}" spellcheck="false" /></div>
      </div>
      <div class="chips mt">
        <button class="toggle-chip ${b.paletteRotate ? "on" : ""}" data-tog="paletteRotate">${icon("check", 14)} Temaları sırayla değiştir</button>
        <button class="toggle-chip ${b.lengthVary ? "on" : ""}" data-tog="lengthVary">${icon("check", 14)} Kamera stilini çeşitlendir</button>
      </div>
      <div class="hint">Fizik ayarları (cisim, malzemeler, süre) yukarıdaki formdan alınır. Sonuçlar seed'den bağımsızdır; aynı ayarlar her videoda aynı sonucu verir, yalnızca görünüm değişir.</div>
    </div>`;
  }
  return `
    <div class="card card-pad" style="background:var(--bg-2);margin-bottom:14px">
      <div class="card-title" style="margin-bottom:12px">Toplu üretim kuralları</div>
      <div class="batch-grid">
        <div><span class="label">Video sayısı</span><input class="input" type="number" min="1" max="50" data-b="count" value="${b.count}" /></div>
        <div><span class="label">Temel seed</span><input class="input" data-b="base" value="${esc(b.base)}" spellcheck="false" /></div>
        ${arena ? "" : `<div><span class="label">Yarışçı (en az)</span><input class="input" type="number" min="2" max="40" data-b="marbleMin" value="${b.marbleMin}" /></div>
        <div><span class="label">Yarışçı (en çok)</span><input class="input" type="number" min="2" max="40" data-b="marbleMax" value="${b.marbleMax}" /></div>`}
        <div><span class="label">Süre (en az, sn)</span><input class="input" type="number" min="25" max="45" data-b="durationMin" value="${b.durationMin}" /></div>
        <div><span class="label">Süre (en çok, sn)</span><input class="input" type="number" min="25" max="45" data-b="durationMax" value="${b.durationMax}" /></div>
      </div>
      <div class="chips mt">
        <button class="toggle-chip ${b.paletteRotate ? "on" : ""}" data-tog="paletteRotate">${icon("check", 14)} ${arena ? "Temaları sırayla değiştir" : "Paletleri sırayla değiştir"}</button>
        <button class="toggle-chip ${b.lengthVary ? "on" : ""}" data-tog="lengthVary">${icon("check", 14)} ${arena ? "Zorluğu çeşitlendir" : "Parkur uzunluğunu çeşitlendir"}</button>
      </div>
      <div class="hint">${arena ? "Her video için farklı seed ve süre seçilir. Aynı arena dizilimi (boşluklar, buz zeminler, kol yönü) tekrar üretilmez." : "Her video için farklı seed, yarışçı sayısı ve süre seçilir. Aynı parkur dizilimi tekrar üretilmez."}</div>
    </div>`;
}

function bindForm(main, sim) {
  const card = $("#form-card", main);
  // drawForm her cagrida yalnizca icerigi yeniler; dinleyiciler kart basina bir kez eklenir.
  // (Aksi halde "Malzeme ekle" gibi dugmeler birden cok kez calisir.)
  if (card.dataset.bound) return;
  card.dataset.bound = "1";
  const setVal = (k, val) => {
    S.form.values[k] = val;
    if (k !== "seed") schedulePreview();
  };
  card.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.range) {
      setVal(t.dataset.range, Number(t.value));
      const num = card.querySelector(`input[type=number][data-k="${t.dataset.range}"]`);
      if (num) num.value = t.value;
      $("#summary", main).innerHTML = summaryHtml();
    } else if (t.dataset.k && t.type === "number") {
      setVal(t.dataset.k, Number(t.value));
      const rg = card.querySelector(`input[type=range][data-range="${t.dataset.k}"]`);
      if (rg && t.value !== "") rg.value = t.value;
      $("#summary", main).innerHTML = summaryHtml();
    } else if (t.dataset.k && t.dataset.k !== "seed") {
      setVal(t.dataset.k, t.value);
      $("#summary", main).innerHTML = summaryHtml();
    } else if (t.dataset.k === "seed") {
      setVal("seed", t.value);
    } else if (t.dataset.b) {
      S.form.batch[t.dataset.b] = t.dataset.b === "base" ? t.value : Number(t.value);
    }
  });
  card.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.bool) {
      setVal(t.dataset.bool, t.checked);
    }
    if (t.dataset.mat) {
      const i = t.dataset.mat;
      setVal(`mat${i}`, t.value);
      const def = S.boot.labMaterials?.[t.value]?.defaultThicknessMm;
      if (def != null) setVal(`mat${i}Mm`, def);
      drawForm(main);
      return;
    }
    // malzeme sayisi degisince yuvalar yeniden cizilsin
    if (t.dataset.range === "materialCount" || t.dataset.k === "materialCount") {
      setVal("materialCount", Number(t.value));
      drawForm(main);
    }
  });
  card.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-madd")) {
      const v = S.form.values;
      const n = Number(v.materialCount);
      if (n >= 6) return;
      const used = new Set(Array.from({ length: n }, (_, k) => v[`mat${k + 1}`]));
      const mats = S.boot.labMaterials || {};
      const next = Object.keys(mats).find((k) => !used.has(k)) || Object.keys(mats)[0];
      setVal(`mat${n + 1}`, next);
      setVal(`mat${n + 1}Mm`, mats[next]?.defaultThicknessMm ?? 1);
      setVal("materialCount", n + 1);
      drawForm(main);
      return;
    }
    if (b.dataset.mrm) {
      const v = S.form.values;
      const n = Number(v.materialCount);
      if (n <= 1) return;
      for (let j = Number(b.dataset.mrm); j < n; j++) {
        v[`mat${j}`] = v[`mat${j + 1}`];
        v[`mat${j}Mm`] = v[`mat${j + 1}Mm`];
      }
      setVal("materialCount", n - 1);
      drawForm(main);
      return;
    }
    if (b.dataset.preset) {
      const p = LAB_PRESETS[Number(b.dataset.preset)];
      p.rows.forEach(([id, mm], k) => {
        S.form.values[`mat${k + 1}`] = id;
        S.form.values[`mat${k + 1}Mm`] = mm;
      });
      setVal("materialCount", p.rows.length);
      drawForm(main);
      toast(`"${p.name}" seti yüklendi.`, "ok");
      return;
    }
    if (b.id === "reset-form") {
      S.form.values = defaultValues(S.form.sim);
      S.form.values.seed = randSeed();
      drawForm(main);
    } else if (b.hasAttribute("data-rand")) {
      S.form.values.seed = randSeed();
      drawForm(main);
    } else if (b.dataset.chip) {
      setVal(b.dataset.chip, b.dataset.val);
      drawForm(main);
    } else if (b.dataset.q) {
      S.form.quality = b.dataset.q;
      drawForm(main);
    } else if (b.dataset.m) {
      S.form.mode = b.dataset.m;
      drawForm(main);
    } else if (b.dataset.tog) {
      S.form.batch[b.dataset.tog] = !S.form.batch[b.dataset.tog];
      drawForm(main);
    } else if (b.id === "submit") {
      await submitForm(main);
    } else if (b.id === "save-tpl") {
      await saveTemplate();
    }
  });
  // alan degisince ozet guncellensin
  card.addEventListener("focusout", () => {
    if (S.form.values.seed === "") S.form.values.seed = randSeed();
    const sel = card.querySelector('input[data-k="seed"]');
    if (sel && sel.value !== S.form.values.seed) sel.value = S.form.values.seed;
  });
}

/** Simulasyona gore kisa ayar ozeti (form, kuyruk ve sablon kartlarinda). */
function settingsChips(simId, v) {
  if (simId === "durability-lab") {
    const opt = (key) => {
      const f = S.boot.sims.find((x) => x.id === simId)?.fields.find((x) => x.key === key);
      return String(f?.options?.find((o) => o.value === v[key])?.label ?? v[key] ?? "");
    };
    return [`${v.massKg} kg ${opt("objMaterial")} ${opt("objShape").toLowerCase()}`, `${v.temperatureC} °C`, `${v.materialCount} malzeme`, opt("theme")];
  }
  if (simId === "last-ball-standing") {
    const opt = (key) => {
      const f = S.boot.sims.find((x) => x.id === simId)?.fields.find((x) => x.key === key);
      return f?.options?.find((o) => o.value === v[key])?.label ?? v[key];
    };
    return [`${v.duration} sn`, `${v.ballCount} top · ${v.teams} takım`, `zorluk: ${opt("difficulty")}`, opt("theme")];
  }
  return [`${v.duration} sn`, `${v.marbleCount} yarışçı`, v.palette && v.palette !== "auto" ? v.palette : "otomatik palet", v.gravity != null && v.gravity !== 24 ? `yerçekimi ${v.gravity}` : null];
}

function summaryHtml() {
  return [...settingsChips(S.form.sim, S.form.values), S.boot.qualities.find((q) => q.value === S.form.quality)?.label]
    .filter(Boolean)
    .map((x) => `<span>${esc(x)}</span>`)
    .join("");
}

async function submitForm(main) {
  const btn = $("#submit", main);
  btn.disabled = true;
  try {
    if (S.form.mode === "toplu") {
      const r = await api("/api/queue/batch", { method: "POST", body: { simId: S.form.sim, rules: S.form.batch, quality: S.form.quality, settings: S.form.values } });
      toast(`${r.created} video kuyruğa eklendi${r.skipped ? `, ${r.skipped} tanesi benzer olduğu için atlandı` : ""}.`, "ok");
      location.hash = "#/kuyruk";
    } else {
      if (!S.form.values.seed) S.form.values.seed = randSeed();
      await api("/api/queue", { method: "POST", body: { simId: S.form.sim, settings: S.form.values, quality: S.form.quality } });
      toast("Kuyruğa eklendi. Üretim Kuyruğu'nda izleyebilirsin.", "ok");
      S.form.values.seed = randSeed();
      drawForm(main);
    }
  } catch (e) {
    toast(e.message, "err");
  } finally {
    btn.disabled = false;
  }
}

async function saveTemplate() {
  const r = await modal({
    title: "Şablon olarak kaydet",
    body: `<label class="label" for="tpl-name">Şablon adı</label><input id="tpl-name" class="input" maxlength="40" placeholder="ör. Akşam Neon" /><div class="hint">Seed kaydedilmez; şablon uygulanınca yeni seed üretilir.</div>`,
    actions: [
      { label: "Vazgeç", value: false },
      { label: "Kaydet", kind: "primary", get: (root) => {
          const n = $("#tpl-name", root).value.trim();
          if (!n) throw new Error("Şablon adı boş olamaz.");
          return n;
        } },
    ],
    onMount: (root) => setTimeout(() => $("#tpl-name", root)?.focus(), 30),
  });
  if (!r) return;
  try {
    await api("/api/templates", { method: "POST", body: { simId: S.form.sim, name: r, settings: S.form.values } });
    toast("Şablon kaydedildi.", "ok");
  } catch (e) {
    toast(e.message, "err");
  }
}

// ---------------------------------------------------------------- simulasyon turleri
async function renderSims(main) {
  main.innerHTML = `
    <div class="page-head"><div><h2>Simülasyon türleri</h2><p>Her tür bağımsız bir modül. Yalnızca "Hazır" olanlar üretilebilir; diğerleri geliştirme aşamasında.</p></div></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">
      ${S.boot.sims.map((s) => `
        <div class="card card-pad" style="display:flex;flex-direction:column;gap:12px">
          <div class="between"><div class="simcard-ic">${icon(s.status === "ready" ? "zap" : "clock", 20)}</div>${s.status === "ready" ? `<span class="badge ready">Hazır</span>` : `<span class="badge planned">Yakında</span>`}</div>
          <div><div style="font-weight:650;font-size:15px">${esc(s.title)}</div><div class="muted" style="margin-top:4px">${esc(s.description)}</div></div>
          ${s.status === "ready"
            ? `<div class="hint" style="margin:0">${s.fields.length} ayar · tek video ve toplu üretim</div><button class="btn primary" data-new="${s.id}" style="margin-top:auto;align-self:flex-start">${icon("plus", 16)} Bu türle video</button>`
            : `<div class="hint" style="margin:0">Henüz geliştirilmedi. Bu tür için video üretilemez.</div>`}
        </div>`).join("")}
    </div>`;
  $$("[data-new]", main).forEach((b) => (b.onclick = () => {
    S.form = null;
    S.form = { sim: b.dataset.new, values: defaultValues(b.dataset.new), quality: "standart", mode: "tek", adv: false, batch: S.form?.batch || { count: 10, base: "toplu", marbleMin: 12, marbleMax: 20, durationMin: 28, durationMax: 40, paletteRotate: true, lengthVary: true } };
    S.form.values.seed = randSeed();
    location.hash = "#/yeni";
  }));
}

// ---------------------------------------------------------------- parkur (salt okunur + durust not)
async function renderTrack(main) {
  main.innerHTML = `
    <div class="page-head"><div><h2>Parkur bölümleri</h2><p>Parkurlar bugün seed ile otomatik üretilir. Aşağıdaki bölümler mevcut motorda çalışır.</p></div></div>
    <div class="note warn" style="margin-bottom:18px">Görsel parkur düzenleyici henüz yok. Bölüm sırası ve ağırlıkları bugün <b>configs/</b> klasöründeki JSON dosyalarıyla belirlenir.</div>
    <div class="seg-list">${SEGMENTS.map((s) => `<div class="seg-item"><div class="ic">${icon(s.i, 16)}</div><div><div class="t">${esc(s.t)}</div><div class="d">${esc(s.d)}</div></div></div>`).join("")}</div>`;
}

// ---------------------------------------------------------------- kuyruk
async function renderQueue(main) {
  const q = await api("/api/queue");
  main.innerHTML = `
    <div class="queue-bar">
      <div class="row qcontrols">
        <button class="btn sm ${q.paused ? "primary" : ""}" id="q-pause">${q.paused ? `${icon("play", 15)} Kuyruğu sürdür` : `${icon("pause", 15)} Kuyruğu duraklat`}</button>
        <div class="load-ctl">
          <span class="muted">Bilgisayar yükü</span>
          <div class="seg sm" id="q-load">${S.boot.loads.map((l) => `<button data-load="${l.value}" class="${q.renderLoad === l.value ? "on" : ""}" title="${l.workers} işçi · ${esc(LOAD_HINT[l.value])}">${LOAD_LABEL[l.value]}</button>`).join("")}</div>
        </div>
      </div>
      <div class="row">
        <button class="btn sm ghost" id="clear-done">${icon("trash", 15)} Bitenleri temizle</button>
        <button class="btn sm" data-go="yeni">${icon("plus", 15)} Yeni video</button>
      </div>
    </div>
    ${q.paused ? `<div class="note warn" style="margin-bottom:14px">Kuyruk duraklatıldı. Çalışan üretim bitene kadar sürer, sıradaki başlamaz.</div>` : ""}
    <div class="hint" style="margin:-6px 0 14px">${esc(LOAD_HINT[q.renderLoad] || "")} Yük ayarı bir sonraki üretimden itibaren geçerli olur. Eş zamanlı üretim: ${q.parallel}.</div>
    <div id="qlist"></div>`;
  bindGo(main);
  $("#q-pause", main).onclick = async () => {
    try {
      await api("/api/settings", { method: "PUT", body: { paused: !q.paused } });
      toast(q.paused ? "Kuyruk sürdürüldü." : "Kuyruk duraklatıldı.", "ok");
      renderQueue(main);
    } catch (e) {
      toast(e.message, "err");
    }
  };
  $$("[data-load]", main).forEach((b) => (b.onclick = async () => {
    try {
      await api("/api/settings", { method: "PUT", body: { renderLoad: b.dataset.load } });
      S.boot.settings.renderLoad = b.dataset.load;
      toast(`Bilgisayar yükü: ${LOAD_LABEL[b.dataset.load]}.`, "ok");
      renderQueue(main);
    } catch (e) {
      toast(e.message, "err");
    }
  }));
  $("#clear-done", main).onclick = async () => {
    try {
      await api("/api/queue/clear-finished", { method: "POST" });
      renderQueue(main);
    } catch (e) {
      toast(e.message, "err");
    }
  };
  drawQueue(q.items);
  every(1500, async () => {
    try {
      const r = await api("/api/queue");
      if (!$("#qlist")) return;
      drawQueue(r.items);
    } catch {}
  });
}

const QUEUE_LABEL = { queued: "Sırada", running: "İşleniyor", done: "Tamamlandı", failed: "Başarısız", cancelled: "İptal edildi" };

function drawQueue(items) {
  const box = $("#qlist");
  if (!box) return;
  if (!items.length) {
    box.innerHTML = emptyBox("Kuyruk boş", "Yeni bir video oluşturup kuyruğa ekleyebilirsin.", `<button class="btn primary" data-go="yeni">${icon("plus")} Yeni video</button>`);
    bindGo(box);
    return;
  }
  const sorted = [...items].sort((a, b) => (a.status === "queued") - (b.status === "queued") || a.createdAt - b.createdAt);
  box.innerHTML = `<div class="qlist">${items.map(queueRow).join("")}</div>`;
  $$("[data-act]", box).forEach((b) => (b.onclick = () => queueAction(b.dataset.id, b.dataset.act)));
}

function queueRow(it) {
  const showBar = it.status === "running" || it.status === "done";
  const btns = [];
  if (it.status === "queued") {
    btns.push(`<button class="icon-btn" title="Yukarı taşı" data-act="up" data-id="${it.id}">${icon("up", 16)}</button>`);
    btns.push(`<button class="icon-btn" title="Aşağı taşı" data-act="down" data-id="${it.id}">${icon("down", 16)}</button>`);
  }
  if (it.status === "running" || it.status === "queued") btns.push(`<button class="icon-btn danger" title="İptal et" data-act="cancel" data-id="${it.id}">${icon("cancel", 16)}</button>`);
  if (it.status === "failed" || it.status === "cancelled") btns.push(`<button class="icon-btn" title="Yeniden dene" data-act="retry" data-id="${it.id}">${icon("refresh", 16)}</button>`);
  btns.push(`<button class="icon-btn" title="Günlüğü göster" data-act="log" data-id="${it.id}">${icon("terminal", 16)}</button>`);
  if (it.status !== "running") btns.push(`<button class="icon-btn danger" title="Kuyruktan kaldır" data-act="remove" data-id="${it.id}">${icon("trash", 16)}</button>`);
  return `
    <div class="qitem s-${it.status}">
      <div class="qthumb">${icon(it.status === "done" ? "check" : it.status === "failed" ? "alert" : "film", 22)}</div>
      <div style="min-width:0">
        <div class="qtitle">${esc(it.title)}</div>
        <div class="qmeta">${esc(it.qualityLabel)} · ${esc(settingsChips(it.simId, it.settings).slice(0, 2).join(" · "))} · ${fmtDate(it.createdAt)}${it.elapsed ? ` · ${fmtElapsed(it.elapsed)}` : ""}</div>
        ${showBar || it.status === "queued" ? `<div class="qstage">${esc(it.stage)}${it.status === "running" ? ` · %${it.progress}` : ""}${it.eta != null ? ` · kalan yaklaşık ${fmtElapsed(it.eta)}` : ""}</div>` : ""}
        ${showBar ? `<div class="bar ${it.status === "done" ? "ok" : ""}"><i style="width:${it.progress}%"></i></div>` : ""}
        ${it.error ? `<div class="qerr">${esc(it.error)}</div>` : ""}
      </div>
      <div class="qright">
        <span class="badge ${it.status}">${QUEUE_LABEL[it.status] || it.status}</span>
        <div class="qbtns">${btns.join("")}</div>
      </div>
    </div>`;
}

async function queueAction(id, act) {
  try {
    if (act === "log") {
      const r = await api(`/api/queue/${id}`);
      await modal({ title: "Üretim günlüğü", wide: true, body: `<pre class="log">${esc((r.item.log || []).join("\n") || "Henüz çıktı yok.")}</pre>`, actions: [{ label: "Kapat", value: true }] });
      return;
    }
    if (act === "remove") {
      const ok = await confirmBox("Kuyruktan kaldır", "Bu üretim kuyruktan silinir. Oluşturulmuş bir video varsa dosyası silinmez.", "Kaldır");
      if (!ok) return;
      await api(`/api/queue/${id}`, { method: "DELETE" });
    } else if (act === "cancel") {
      await api(`/api/queue/${id}/cancel`, { method: "POST" });
      toast("Üretim iptal edildi.");
    } else if (act === "retry") {
      await api(`/api/queue/${id}/retry`, { method: "POST" });
      toast("Üretim yeniden kuyruğa alındı.", "ok");
    } else if (act === "up" || act === "down") {
      await api(`/api/queue/${id}/${act}`, { method: "POST" });
    }
    const r = await api("/api/queue");
    drawQueue(r.items);
  } catch (e) {
    toast(e.message, "err");
  }
}

// ---------------------------------------------------------------- kutuphane
let libCache = [];
async function renderLibrary(main) {
  const r = await api("/api/library");
  libCache = r.videos;
  const cats = [...new Set(libCache.map((v) => v.category))];
  main.innerHTML = `
    <div class="toolbar">
      <div class="input-wrap search" style="position:relative;flex:1;max-width:360px;min-width:220px">
        <span style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--muted)">${icon("search", 16)}</span>
        <input class="input" id="lib-q" placeholder="Video ara…" style="padding-left:34px" />
      </div>
      <select class="select" id="lib-cat"><option value="">Tüm türler</option>${cats.map((c) => `<option>${esc(c)}</option>`).join("")}</select>
      <select class="select" id="lib-status"><option value="">Tüm durumlar</option>${["taslak", "hazir", "paylasildi"].map((s) => `<option value="${s}">${STATUS_LABEL[s]}</option>`).join("")}</select>
      <select class="select" id="lib-sort"><option value="new">En yeni</option><option value="old">En eski</option><option value="big">En büyük</option></select>
      <button class="toggle-chip" id="lib-fav">${icon("star", 15)} Yalnızca favoriler</button>
      <span class="muted" style="margin-left:auto;font-size:13px">${libCache.length} video</span>
    </div>
    ${libCache.some(looksAutoNamed) ? `<div class="note lib-rename"><span>${libCache.filter(looksAutoNamed).length} videonun dosya adı otomatik kod (ör. <b>${esc(libCache.find(looksAutoNamed).name)}</b>). İçeriği anlatan adlara çevrilebilir.</span><button class="btn sm primary" id="lib-autoname">${icon("edit", 14)} Adları düzenle</button></div>` : ""}
    <div id="lib-grid"></div>`;
  const an = $("#lib-autoname", main);
  if (an)
    an.onclick = async () => {
      const todo = libCache.filter(looksAutoNamed);
      const ok = await confirmBox(
        "Dosya adlarını düzenle",
        todo.map((v) => `${v.name}  →  ${v.suggestedName}`).join("\n"),
        "Yeniden adlandır",
      );
      if (!ok) return;
      try {
        const r = await api("/api/library-autoname", { method: "POST", body: { files: todo.map((v) => v.file) } });
        toast(`${r.renamed.length} video yeniden adlandırıldı.`, "ok");
        renderLibrary(main);
      } catch (e) {
        toast(e.message, "err");
      }
    };
  const rerender = () => drawLibrary(main);
  ["lib-q", "lib-cat", "lib-status", "lib-sort"].forEach((id) => $("#" + id, main).addEventListener("input", rerender));
  $("#lib-fav", main).onclick = (e) => {
    e.currentTarget.classList.toggle("on");
    rerender();
  };
  drawLibrary(main);
}

function drawLibrary(main) {
  const q = $("#lib-q", main).value.trim().toLowerCase();
  const cat = $("#lib-cat", main).value;
  const st = $("#lib-status", main).value;
  const sort = $("#lib-sort", main).value;
  const favOnly = $("#lib-fav", main).classList.contains("on");
  let list = libCache.filter((v) => (!q || (v.title + " " + v.file + " " + (v.winner || "")).toLowerCase().includes(q)) && (!cat || v.category === cat) && (!st || v.status === st) && (!favOnly || v.favorite));
  list = list.sort((a, b) => (sort === "old" ? a.createdAt - b.createdAt : sort === "big" ? b.size - a.size : b.createdAt - a.createdAt));
  const box = $("#lib-grid", main);
  if (!libCache.length) {
    box.innerHTML = emptyBox("Henüz video yok", "Üretilen videolar burada görünür. Önce bir video oluşturun.", `<button class="btn primary" data-go="yeni">${icon("plus")} Yeni video</button>`);
    bindGo(box);
    return;
  }
  if (!list.length) {
    box.innerHTML = emptyBox("Eşleşen video yok", "Arama veya filtreleri değiştirmeyi deneyin.");
    return;
  }
  if (sort === "big" || list.length <= 6) box.innerHTML = `<div class="vgrid">${list.map(libCard).join("")}</div>`;
  else {
    const groups = [];
    for (const v of list) {
      const k = dayLabel(v.createdAt);
      if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, items: [] });
      groups[groups.length - 1].items.push(v);
    }
    box.innerHTML = groups
      .map((g) => `<section class="vgroup"><h2 class="vgroup-h">${esc(g.k)}<span>${g.items.length} video</span></h2><div class="vgrid">${g.items.map(libCard).join("")}</div></section>`)
      .join("");
  }
  scheduleCoverPoll(main);
  box.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => libAction(b.dataset.f, b.dataset.a, main)));
  box.querySelectorAll("[data-status-sel]").forEach((s) => (s.onchange = async () => {
    try {
      await api(`/api/library/${encodeURIComponent(s.dataset.statusSel)}`, { method: "PATCH", body: { status: s.value } });
      const v = libCache.find((x) => x.file === s.dataset.statusSel);
      if (v) v.status = s.value;
      toast("Durum güncellendi.", "ok");
    } catch (e) {
      toast(e.message, "err");
    }
  }));
  box.querySelectorAll("[data-play]").forEach((b) => (b.onclick = () => openPlayer(b.dataset.play, libCache.find((x) => x.file === b.dataset.play)?.title)));
}

const SIM_SHORT = { "marble-race": "Ülke yarışı", "last-ball-standing": "Arena", "durability-lab": "Dayanıklılık" };
const fmtClock = (s) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);
const dayLabel = (t) => {
  const d = new Date(t);
  const today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400000);
  if (diff === 0) return "Bugün";
  if (diff === 1) return "Dün";
  if (diff < 7) return `${diff} gün önce`;
  return d.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};
const looksAutoNamed = (v) => !/\s/.test(v.name) && v.suggestedName && v.suggestedName !== v.name;

// eksik kapaklar sunucuda arka planda uretilir; hazir olunca kartlari yenile
let coverPollTimer = null;
let coverPollTries = 0;
function scheduleCoverPoll(main) {
  clearTimeout(coverPollTimer);
  if (!libCache.some((v) => v.coverPending)) {
    coverPollTries = 0;
    return;
  }
  if (coverPollTries++ > 40) return;
  coverPollTimer = setTimeout(async () => {
    if (!document.body.contains(main) || !$("#lib-grid", main)) return;
    try {
      const r = await api("/api/library");
      const changed = r.videos.some((n) => {
        const o = libCache.find((x) => x.file === n.file);
        return o && o.coverPending && !n.coverPending;
      });
      if (changed) {
        libCache = r.videos;
        drawLibrary(main);
      } else scheduleCoverPoll(main);
    } catch {}
  }, 2500);
}

function libCard(v) {
  const f = encodeURIComponent(v.file);
  const flag = v.flag ? `<img class="vflag" src="/flags/${esc(v.flag)}.svg" alt="" />` : "";
  return `
    <article class="vcard">
      <div class="vcover ${v.cover ? "" : "empty"}" style="${v.cover ? `background-image:url('${v.cover}')` : ""}">
        ${v.cover ? "" : `<div class="vcover-wait">${v.coverPending ? `<span class="spin"></span>Kapak hazırlanıyor` : icon("film", 28)}</div>`}
        <span class="vtype t-${esc(v.simId)}">${esc(SIM_SHORT[v.simId] || v.category)}</span>
        <button class="vfav ${v.favorite ? "on" : ""}" title="${v.favorite ? "Favorilerden çıkar" : "Favorilere ekle"}" aria-pressed="${v.favorite}" data-a="fav" data-f="${esc(v.file)}">${icon("star", 15)}</button>
        ${v.durationSec ? `<span class="vdur">${fmtClock(v.durationSec)}</span>` : ""}
        <button class="play" data-play="${esc(v.file)}" aria-label="Oynat">${icon("play", 20)}</button>
      </div>
      <div class="vbody">
        <h3 class="vtitle" title="${esc(v.title)}">${flag}<span>${esc(v.title)}</span></h3>
        ${v.tags?.length ? `<div class="vtags">${v.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
        <div class="vmeta">${fmtSec(v.durationSec)} · ${fmtBytes(v.size)} · ${fmtDate(v.createdAt)}</div>
        <div class="vfile" title="Dosya adı: ${esc(v.file)}">${icon("folder", 12)} ${esc(v.file)}</div>
        <label class="vstate">
          <span>Durum</span>
          <select class="select" data-status-sel="${esc(v.file)}">
            ${["taslak", "hazir", "paylasildi"].map((s) => `<option value="${s}" ${v.status === s ? "selected" : ""}>${STATUS_LABEL[s]}</option>`).join("")}
          </select>
        </label>
        <div class="vmain">
          <button class="btn sm" data-play="${esc(v.file)}">${icon("play", 14)} İzle</button>
          <a class="btn sm" href="/out/${f}" download>${icon("download", 14)} İndir</a>
          <button class="btn sm" data-a="social" data-f="${esc(v.file)}">${icon("sparkle", 14)} Metin</button>
        </div>
        <div class="vactions">
          <button class="icon-btn" title="Yeniden adlandır" aria-label="Yeniden adlandır" data-a="rename" data-f="${esc(v.file)}">${icon("edit", 16)}</button>
          <button class="icon-btn" title="Kapağı yeniden oluştur" aria-label="Kapağı yeniden oluştur" data-a="cover" data-f="${esc(v.file)}">${icon("image", 16)}</button>
          <button class="icon-btn" title="Klasörde göster" aria-label="Klasörde göster" data-a="reveal" data-f="${esc(v.file)}">${icon("folder", 16)}</button>
          <button class="icon-btn danger" title="Sil" aria-label="Sil" data-a="delete" data-f="${esc(v.file)}">${icon("trash", 16)}</button>
        </div>
      </div>
    </article>`;
}

async function libAction(file, act, main) {
  const v = libCache.find((x) => x.file === file);
  try {
    if (act === "fav") {
      await api(`/api/library/${encodeURIComponent(file)}`, { method: "PATCH", body: { favorite: !v.favorite } });
      v.favorite = !v.favorite;
      drawLibrary(main);
    } else if (act === "rename") {
      const base = file.replace(/\.mp4$/, "");
      const name = await modal({
        title: "Yeniden adlandır",
        body: `<label class="label" for="rn">Yeni ad</label><input id="rn" class="input" value="${esc(base)}" maxlength="80" />${
          v.suggestedName && v.suggestedName !== base ? `<button type="button" class="btn sm" id="rn-sug" style="margin-top:8px">${icon("sparkle", 14)} Öneriyi kullan: ${esc(v.suggestedName)}</button>` : ""
        }<div class="hint">Dosya adı değişir. Harf, rakam, boşluk, nokta, tire ve alt çizgi kullanılabilir.</div>`,
        actions: [{ label: "Vazgeç", value: false }, { label: "Kaydet", kind: "primary", get: (r) => $("#rn", r).value.trim() || false }],
        onMount: (r) => {
          setTimeout(() => $("#rn", r)?.select(), 30);
          const sb = $("#rn-sug", r);
          if (sb) sb.onclick = () => ($("#rn", r).value = v.suggestedName);
        },
      });
      if (!name || name === base) return;
      await api(`/api/library/${encodeURIComponent(file)}`, { method: "PATCH", body: { name } });
      toast("Video yeniden adlandırıldı.", "ok");
      renderLibrary(main);
    } else if (act === "delete") {
      const ok = await confirmBox("Videoyu sil", `"${v.title}" kalıcı olarak silinecek. Bu işlem geri alınamaz.`, "Kalıcı olarak sil");
      if (!ok) return;
      await api(`/api/library/${encodeURIComponent(file)}`, { method: "DELETE" });
      toast("Video silindi.", "ok");
      renderLibrary(main);
    } else if (act === "reveal") {
      await api(`/api/library/${encodeURIComponent(file)}/reveal`, { method: "POST" });
    } else if (act === "cover") {
      toast("Kapak oluşturuluyor…");
      const r = await api(`/api/library/${encodeURIComponent(file)}/cover`, { method: "POST" });
      v.cover = r.cover + "?t=" + Date.now();
      toast("Kapak hazır.", "ok");
      drawLibrary(main);
    } else if (act === "social") {
      const s = await api(`/api/library/${encodeURIComponent(file)}/social`);
      openSocial(s);
    }
  } catch (e) {
    toast(e.message, "err");
  }
}

function openPlayer(file, title) {
  modal({
    title: title || file.replace(/\.mp4$/, ""),
    wide: true,
    body: `<video src="/out/${encodeURIComponent(file)}" controls autoplay playsinline></video>`,
    actions: [{ label: "Kapat", value: true }],
  });
}

function openSocial(s) {
  const copyRow = (text, label = "Kopyala") => `<div class="copy-row"><div class="txt">${esc(text)}</div><button class="btn sm" data-copy="${esc(text)}">${icon("copy", 14)} ${label}</button></div>`;
  modal({
    title: "Sosyal medya metinleri",
    wide: true,
    body: `
      <div class="note" style="margin-bottom:6px">Bu metinler yarışın verisinden şablonla üretilir. Yapay zekâ kullanılmaz; yayından önce kendin gözden geçir.</div>
      <div class="sec-title">Başlık seçenekleri</div>
      ${s.titles.map((t) => copyRow(t)).join("")}
      <div class="sec-title">Instagram açıklaması</div>
      ${copyRow(s.instagram, "Kopyala")}
      <div class="sec-title">Hashtag önerileri</div>
      ${copyRow(s.hashtags.join(" "))}
      <div class="sec-title">İngilizce açıklama</div>
      ${copyRow(s.english)}`,
    actions: [{ label: "Kapat", value: true }],
    onMount: (root) => {
      root.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = async () => {
        try {
          await navigator.clipboard.writeText(b.dataset.copy);
          toast("Kopyalandı.", "ok");
        } catch {
          toast("Kopyalanamadı. Metni elle seçebilirsin.", "err");
        }
      }));
    },
  });
}

// ---------------------------------------------------------------- sablonlar
async function renderTemplates(main) {
  const r = await api("/api/templates");
  const mine = r.templates.filter((t) => !t.builtin);
  const builtin = r.templates.filter((t) => t.builtin);
  const card = (t) => `
    <div class="card tcard">
      <div class="between"><span class="n">${esc(t.name)}</span><span class="badge ${t.builtin ? "planned" : "ready"}">${t.builtin ? "Hazır" : "Kendi şablonun"}</span></div>
      <div class="s">${esc(S.boot.sims.find((s) => s.id === t.simId)?.title || t.simId)}</div>
      <div class="summary" style="margin-top:0">${settingsChips(t.simId, t.settings).filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("")}</div>
      <div class="acts">
        <button class="btn sm primary" data-apply="${t.id}">${icon("plus", 14)} Uygula</button>
        ${t.builtin ? "" : `<button class="btn sm danger" data-del="${t.id}">${icon("trash", 14)} Sil</button>`}
      </div>
    </div>`;
  main.innerHTML = `
    <div class="page-head"><div><h2>Şablonlar</h2><p>Beğendiğin ayarları şablon olarak kaydet, tek tıkla yeniden kullan.</p></div></div>
    <div class="card-title">Kendi şablonların</div>
    ${mine.length ? `<div class="tgrid" style="margin-bottom:26px">${mine.map(card).join("")}</div>` : `<div class="empty" style="margin-bottom:26px"><div>Henüz şablonun yok. Yeni video ekranında ayarları kaydedebilirsin.</div></div>`}
    <div class="card-title">Hazır şablonlar</div>
    <div class="tgrid">${builtin.map(card).join("")}</div>`;
  const all = r.templates;
  main.querySelectorAll("[data-apply]").forEach((b) => (b.onclick = () => {
    S.pendingTemplate = all.find((t) => t.id === b.dataset.apply);
    S.form = null;
    location.hash = "#/yeni";
  }));
  main.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    const ok = await confirmBox("Şablonu sil", "Bu şablon kalıcı olarak silinecek.", "Sil");
    if (!ok) return;
    try {
      await api(`/api/templates/${b.dataset.del}`, { method: "DELETE" });
      renderTemplates(main);
    } catch (e) {
      toast(e.message, "err");
    }
  }));
}

// ---------------------------------------------------------------- marka
async function renderBrand(main) {
  const s = (await api("/api/bootstrap")).settings;
  main.innerHTML = `
    <div class="page-head"><div><h2>Marka ayarları</h2><p>Sosyal medya metinlerinde kullanılan kimlik bilgileri.</p></div></div>
    <div class="two-col">
      <div class="card card-pad">
        <div class="field"><span class="label">Marka adı</span><input class="input" id="b-name" maxlength="40" value="${esc(s.brandName)}" placeholder="ör. Fizik Lab" /></div>
        <div class="field"><span class="label">Açıklama imzası</span><textarea class="textarea" id="b-sig" maxlength="200" placeholder="ör. Her gün yeni bir fizik deneyi · @kanaladi">${esc(s.brandSignature)}</textarea><div class="hint">Sosyal medya açıklamalarının sonuna eklenir.</div></div>
        <button class="btn primary" id="b-save">${icon("save", 16)} Kaydet</button>
      </div>
      <div class="card card-pad">
        <div class="card-title">Kapsam</div>
        <div class="note warn" style="margin-bottom:12px">Logo, filigran, marka renkleri ve yazı tipi videonun üzerine henüz uygulanmıyor. Bu özellikler sonraki sürümde eklenecek.</div>
        <div class="muted" style="font-size:13px">Bugün yalnızca yukarıdaki iki alan kullanılır.</div>
      </div>
    </div>`;
  $("#b-save", main).onclick = async () => {
    try {
      await api("/api/settings", { method: "PUT", body: { brandName: $("#b-name", main).value, brandSignature: $("#b-sig", main).value } });
      S.boot.settings.brandName = $("#b-name", main).value;
      S.boot.settings.brandSignature = $("#b-sig", main).value;
      toast("Marka ayarları kaydedildi.", "ok");
    } catch (e) {
      toast(e.message, "err");
    }
  };
}

// ---------------------------------------------------------------- sistem
async function renderSystem(main) {
  const [sys, st] = await Promise.all([api("/api/system"), api("/api/settings")]);
  main.innerHTML = `
    <div class="page-head"><div><h2>Sistem</h2><p>Donanım durumu ve üretim ayarları.</p></div></div>
    <div class="two-col">
      <div class="grid">
        <div class="card card-pad">
          <div class="card-title">Donanım</div>
          <div class="sys-list">
            ${sysItem("CPU", sys.cpu.percent, sys.cpu.percent == null ? "ölçülüyor" : `%${sys.cpu.percent}`)}
            ${sysItem("RAM", sys.ram.percentUsed, `${sys.ram.usedGB} / ${sys.ram.totalGB} GB`)}
            ${sys.disk ? sysItem("Disk", sys.disk.percentUsed, `${sys.disk.freeGB} GB boş / ${sys.disk.totalGB} GB`) : `<div class="muted">Disk bilgisi alınamadı.</div>`}
          </div>
          <div class="kv mt" style="margin-top:20px">
            <div>İşlemci</div><div>${esc(sys.cpu.model)} · ${sys.cpu.cores} çekirdek</div>
            <div>İşletim sistemi</div><div>${esc(sys.os)}</div>
            <div>GPU</div><div class="muted">Okunamıyor. Bu sürüm GPU kullanımını ölçmez.</div>
            <div>FFmpeg</div><div>${S.boot.ffmpeg ? '<span style="color:var(--ok)">Kurulu</span> (kapak üretimi için)' : '<span style="color:var(--err)">Bulunamadı</span>, kapak üretimi çalışmaz'}</div>
          </div>
        </div>
      </div>
      <div class="card card-pad">
        <div class="card-title">Üretim ayarları</div>
        <div class="field">
          <span class="label">Eş zamanlı üretim</span>
          <div class="seg" id="par">${[1, 2, 3].map((n) => `<button data-p="${n}" class="${st.settings.parallel === n ? "on" : ""}">${n}</button>`).join("")}</div>
          <div class="hint">Her üretim işlemciyi yoğun kullanır. Güçlü bilgisayarlarda 2 faydalı olabilir; 1 en güvenlisidir.</div>
        </div>
        <div class="field">
          <span class="label">Bilgisayar yükü</span>
          <div class="seg" id="load">${S.boot.loads.map((l) => `<button data-l="${l.value}" class="${st.settings.renderLoad === l.value ? "on" : ""}">${LOAD_LABEL[l.value]} · ${l.workers} işçi</button>`).join("")}</div>
          <div class="hint" id="load-hint">${esc(LOAD_HINT[st.settings.renderLoad] || "")} Düşük ve Normal'de render düşük öncelikle çalışır.</div>
        </div>
        <button class="btn primary" id="sys-save">${icon("save", 16)} Kaydet</button>
        <div class="sec-title">Dosya konumları</div>
        <div class="kv" style="font-size:12.5px">
          <div>Videolar</div><div class="muted">proje/out</div>
          <div>Kuyruk ve ayarlar</div><div class="muted">proje/panel-data</div>
          <div>Yarış verisi</div><div class="muted">proje/public/runs</div>
        </div>
      </div>
    </div>`;
  let parallel = st.settings.parallel;
  let renderLoad = st.settings.renderLoad;
  main.querySelectorAll("[data-l]").forEach((b) => (b.onclick = () => {
    renderLoad = b.dataset.l;
    main.querySelectorAll("[data-l]").forEach((x) => x.classList.toggle("on", x === b));
    $("#load-hint", main).textContent = `${LOAD_HINT[renderLoad]} Düşük ve Normal'de render düşük öncelikle çalışır.`;
  }));
  main.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => {
    parallel = Number(b.dataset.p);
    main.querySelectorAll("[data-p]").forEach((x) => x.classList.toggle("on", x === b));
  }));
  $("#sys-save", main).onclick = async () => {
    try {
      await api("/api/settings", { method: "PUT", body: { parallel, renderLoad } });
      S.boot.settings.parallel = parallel;
      S.boot.settings.renderLoad = renderLoad;
      toast("Ayarlar kaydedildi.", "ok");
    } catch (e) {
      toast(e.message, "err");
    }
  };
}

// ---------------------------------------------------------------- baslangic
async function boot() {
  S.boot = await api("/api/bootstrap");
  renderNav();
  window.addEventListener("hashchange", go);
  setInterval(refreshSysMini, 3000);
  refreshSysMini();
  go();
}

boot().catch((e) => {
  $("#main").innerHTML = `<div class="error-box">Panel başlatılamadı: ${esc(e.message)}</div>`;
});
})();
