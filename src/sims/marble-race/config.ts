/**
 * Marble Race yapilandirmasi. Her alan CLI'dan JSON dosyasi ile ezilebilir
 * (bkz. configs/*.json ve scripts/produce.ts --config).
 */
export const SEGMENT_TYPES = [
  "ramp",
  "turn",
  "spiral",
  "funnel",
  "hammers",
  "spinners",
  "platforms",
  "tunnel",
  "pegDrop",
  "jump",
  "bumpers",
  "stairs",
] as const;
export type SegmentType = (typeof SEGMENT_TYPES)[number] | "start" | "finish";

export type PaletteName = "candy" | "midnight" | "sunset" | "arctic" | "gala" | "neon" | "kanyon" | "sakura";

export type Palette = {
  name: PaletteName;
  /** sahne arka plani: ust ve alt gradyan renkleri */
  skyTop: string;
  skyBottom: string;
  fog: string;
  ground: string;
  /** parkur parcalarinin renk dongusu */
  track: string[];
  trackInner: string;
  metal: string;
  accent: string;
  neon: string;
  glass: string;
  keyLight: string;
  rimLight: string;
};

export const PALETTES: Record<PaletteName, Palette> = {
  candy: {
    name: "candy",
    skyTop: "#1b1640",
    skyBottom: "#5b3a8c",
    fog: "#3a2a68",
    ground: "#241b4a",
    track: ["#ff6b9d", "#ffb84d", "#4dd8ff", "#8a7dff", "#5ee6a8"],
    trackInner: "#fff6fb",
    metal: "#d9dde6",
    accent: "#ffd23f",
    neon: "#ff5fd2",
    glass: "#bfe9ff",
    keyLight: "#fff1e0",
    rimLight: "#8fb8ff",
  },
  midnight: {
    name: "midnight",
    skyTop: "#05070f",
    skyBottom: "#12203d",
    fog: "#0c1528",
    ground: "#0a1020",
    track: ["#2f6bff", "#00d1c1", "#7a5cff", "#ff4f7b", "#20c3ff"],
    trackInner: "#e9f1ff",
    metal: "#c7d0e0",
    accent: "#ffcc33",
    neon: "#00e5ff",
    glass: "#9fdcff",
    keyLight: "#e6efff",
    rimLight: "#4d7dff",
  },
  sunset: {
    name: "sunset",
    skyTop: "#2b1035",
    skyBottom: "#ff7a59",
    fog: "#8c3b52",
    ground: "#3a1630",
    track: ["#ff9f1c", "#ff4d6d", "#ffd166", "#06d6a0", "#ef476f"],
    trackInner: "#fff8ef",
    metal: "#e8dcd2",
    accent: "#ffe066",
    neon: "#ff8fab",
    glass: "#ffd9c2",
    keyLight: "#ffe2c4",
    rimLight: "#ff8fab",
  },
  arctic: {
    name: "arctic",
    skyTop: "#0f2a3d",
    skyBottom: "#8fd3e8",
    fog: "#4d8aa6",
    ground: "#163a4f",
    track: ["#38b6ff", "#ffffff", "#7ae7c7", "#5c7cfa", "#ffd6e0"],
    trackInner: "#f4fbff",
    metal: "#e1e8ee",
    accent: "#ffd23f",
    neon: "#7df9ff",
    glass: "#dff6ff",
    keyLight: "#ffffff",
    rimLight: "#9ad8ff",
  },
  /** gece yarisi yayini: fildisi, grafit ve sampanya altini */
  gala: {
    name: "gala",
    skyTop: "#05060a",
    skyBottom: "#1a1f2b",
    fog: "#10141c",
    ground: "#0b0e14",
    track: ["#ece6d8", "#3a4352", "#c9a25a", "#56657a", "#f4efe4"],
    trackInner: "#f7f3ea",
    metal: "#d9d2c3",
    accent: "#f2c46d",
    neon: "#f6d58e",
    glass: "#dfe7ef",
    keyLight: "#fff3e0",
    rimLight: "#8fa6c6",
  },
  /** gece sehri: koyu lacivert parkur, camgobegi ve pembe neon */
  neon: {
    name: "neon",
    skyTop: "#04010c",
    skyBottom: "#1b0b3d",
    fog: "#160a33",
    ground: "#07060f",
    track: ["#232850", "#341c5e", "#14385a", "#45184f", "#1a3d57"],
    trackInner: "#2e3566",
    metal: "#a9b1d6",
    accent: "#3ee8ff",
    neon: "#ff3df2",
    glass: "#9fe9ff",
    keyLight: "#d7ddff",
    rimLight: "#ff4fd8",
  },
  /** gun batiminda col kanyonu: kum, pas ve turkuaz */
  kanyon: {
    name: "kanyon",
    skyTop: "#3b1d3f",
    skyBottom: "#f29a5b",
    fog: "#d98a5e",
    ground: "#a8613a",
    track: ["#f4e3c8", "#2f6f73", "#e0a458", "#8c4a2f", "#f7efe2"],
    trackInner: "#fbf3e6",
    metal: "#d8cfc4",
    accent: "#ffcf5c",
    neon: "#ffe08a",
    glass: "#ffe6d0",
    keyLight: "#ffe0b8",
    rimLight: "#7fb7c9",
  },
  /** Japonya alacakaranligi: sakura pembesi, torii kirmizisi, mürekkep grisi */
  sakura: {
    name: "sakura",
    skyTop: "#2f3570",
    skyBottom: "#ffc4cf",
    fog: "#f2b9c6",
    ground: "#5c7a44",
    track: ["#f5ece0", "#d63a30", "#8a5a3c", "#e8b04e", "#fbf6ee"],
    trackInner: "#fbf5ec",
    metal: "#d9d2ca",
    accent: "#ff5a64",
    neon: "#ffc6d4",
    glass: "#ffe6ee",
    keyLight: "#fff0e4",
    rimLight: "#ff9fb8",
  },
};

/** parkurun gectigi dunya: studyo (bos sahne), gece sehri, col kanyonu veya Japonya */
export const WORLDS = ["studyo", "sehir", "kanyon", "japonya"] as const;
export type World = (typeof WORLDS)[number];
export const WORLD_NAMES: Record<World, string> = { studyo: "Stüdyo", sehir: "Neon Şehir", kanyon: "Kızıl Kanyon", japonya: "Japonya" };

export type RaceStyle = "klasik" | "gala";

export type MarbleRaceConfig = {
  /** yarisci sayisi (2-24) */
  marbleCount: number;
  /** sabit ulke listesi (iso2). Bos ise seed ile havuzdan secilir. */
  countries: string[];
  /** her yarista mutlaka yer alacak ulkeler (iso2). Kazanma sansini degistirmez. */
  mustInclude: string[];
  track: {
    width: number;
    wallHeight: number;
    /** sabit bolum sirasi. Bos ise seed ile uretilir. */
    segments: SegmentType[];
    /** rastgele uretimde her bolumun secilme agirligi */
    weights: Partial<Record<SegmentType, number>>;
    /** bu bolumler her parkurda en az bir kez bulunur */
    required: SegmentType[];
    /** parkur uzunlugu carpani (1 = hedef sureye gore otomatik) */
    lengthScale: number;
  };
  physics: {
    gravity: number;
    marbleRadius: number;
    marbleDensity: number;
    marbleFriction: number;
    marbleRestitution: number;
    trackFriction: number;
    trackRestitution: number;
    linearDamping: number;
    angularDamping: number;
    /** saniyedeki fizik adimi */
    stepHz: number;
    /** kayit frekansi (yavas cekim icin video fps'inden yuksek) */
    recordHz: number;
    maxSimTime: number;
  };
  palette: PaletteName | "auto";
  /** cevre: binalar / kayalar gibi dekor ve zemin (fizik etkilenmez) */
  world: World;
  /** gorsel anlatim: klasik (Ingilizce HUD) veya gala (Turkce yayin HUD'u + giris kancasi) */
  presentation: {
    style: RaceStyle;
    /** yaris baslamadan once tanitim + geri sayim (sn); 0 = yok */
    intro: number;
    /** sabit satirda takip edilen ulke (iso2); bos = hicbiri (tum ulkeler esit gosterilir) */
    focus: string;
  };
  camera: {
    fov: number;
    distanceScale: number;
    shake: boolean;
  };
  finish: {
    slowMotion: boolean;
    slowMotionRate: number;
    /** kazanan cizgiyi gectikten sonra yaris kac sn daha gosterilir */
    afterWinner: number;
    celebration: number;
  };
  audio: {
    master: number;
    impacts: number;
    rolling: number;
    music: number;
  };
};

export const DEFAULT_CONFIG: MarbleRaceConfig = {
  marbleCount: 16,
  countries: [],
  mustInclude: ["tr"],
  track: {
    width: 2.6,
    wallHeight: 0.55,
    segments: [],
    weights: {
      ramp: 1,
      turn: 0,
      spiral: 1.2,
      funnel: 1.3,
      hammers: 1.2,
      spinners: 1.1,
      platforms: 1,
      tunnel: 1,
      pegDrop: 1.2,
      jump: 1,
      bumpers: 0,
      stairs: 0,
    },
    required: ["funnel", "spiral", "hammers", "platforms", "tunnel", "pegDrop"],
    lengthScale: 1,
  },
  physics: {
    gravity: 24,
    marbleRadius: 0.25,
    marbleDensity: 2.5,
    marbleFriction: 0.3,
    marbleRestitution: 0.42,
    trackFriction: 0.35,
    trackRestitution: 0.3,
    linearDamping: 0.02,
    angularDamping: 0.03,
    stepHz: 240,
    recordHz: 120,
    maxSimTime: 75,
  },
  palette: "auto",
  world: "studyo",
  presentation: { style: "klasik", intro: 0, focus: "" },
  camera: {
    fov: 42,
    distanceScale: 1.45,
    shake: true,
  },
  finish: {
    slowMotion: true,
    slowMotionRate: 0.35,
    afterWinner: 1.4,
    celebration: 5,
  },
  audio: {
    master: 1,
    impacts: 1,
    rolling: 0.7,
    music: 0.5,
  },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const mergeConfig = <T>(base: T, over: unknown): T => {
  if (!isObj(over)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = isObj(b) && isObj(v) ? mergeConfig(b, v) : v;
  }
  return out as T;
};
