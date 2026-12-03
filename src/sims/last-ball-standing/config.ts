/**
 * Last Ball Standing ("Hayatta Kalma Arenasi") ayarlari.
 *
 * Tum toplar ayni fiziksel ozelliklere sahiptir; takimlar yalnizca renkle
 * ayrilir. Baslangic konumlari seed ile karistirilir. Kazanan onceden
 * belirlenmez: sonuc Rapier fizik simulasyonundan cikar.
 */

export type TeamColor = { key: string; name: string; hex: string };

/** Takim renkleri (siralama: ilk N takim kullanilir). */
export const COLOR_SETS: Record<string, TeamColor[]> = {
  canli: [
    { key: "red", name: "KIRMIZI", hex: "#e8213a" },
    { key: "blue", name: "MAVİ", hex: "#2163f0" },
    { key: "green", name: "YEŞİL", hex: "#1fb84a" },
    { key: "yellow", name: "SARI", hex: "#ffcc12" },
    { key: "purple", name: "MOR", hex: "#8a3cf0" },
    { key: "orange", name: "TURUNCU", hex: "#ff7a14" },
    { key: "pink", name: "PEMBE", hex: "#ff4fae" },
    { key: "turquoise", name: "TURKUAZ", hex: "#12d0c4" },
    { key: "white", name: "BEYAZ", hex: "#f2f2f4" },
    { key: "gold", name: "ALTIN", hex: "#d9a426" },
  ],
  pastel: [
    { key: "red", name: "KIRMIZI", hex: "#f2667a" },
    { key: "blue", name: "MAVİ", hex: "#6a9cf7" },
    { key: "green", name: "YEŞİL", hex: "#63d48a" },
    { key: "yellow", name: "SARI", hex: "#ffe066" },
    { key: "purple", name: "MOR", hex: "#b08cf5" },
    { key: "orange", name: "TURUNCU", hex: "#ffaa66" },
    { key: "pink", name: "PEMBE", hex: "#ff9ccf" },
    { key: "turquoise", name: "TURKUAZ", hex: "#6ae6dc" },
    { key: "white", name: "BEYAZ", hex: "#fafafa" },
    { key: "gold", name: "ALTIN", hex: "#e6c46a" },
  ],
};

export type Theme = {
  name: string;
  background: string;
  fog: string;
  floor: string;
  floorInner: string;
  ice: string;
  metal: string;
  accent: string;
  warn: string;
  key: string;
  rim: string;
  hud: string;
};

export const THEMES: Record<string, Theme> = {
  antrasit: {
    name: "Antrasit",
    background: "#0e0f13",
    fog: "#0e0f13",
    floor: "#2b2e36",
    floorInner: "#353943",
    ice: "#4f7f9f",
    metal: "#8a8f99",
    accent: "#c9a24a",
    warn: "#ff9a1f",
    key: "#fff3e2",
    rim: "#9db8ff",
    hud: "#f5f5f7",
  },
  celik: {
    name: "Çelik",
    background: "#15181d",
    fog: "#15181d",
    floor: "#4a505a",
    floorInner: "#5a616c",
    ice: "#5f8fb0",
    metal: "#b4bac4",
    accent: "#6fb6ff",
    warn: "#ffb020",
    key: "#ffffff",
    rim: "#a9c7ff",
    hud: "#f5f7fa",
  },
  bakir: {
    name: "Bakır",
    background: "#120e0c",
    fog: "#120e0c",
    floor: "#33291f",
    floorInner: "#3f3226",
    ice: "#4f8590",
    metal: "#b87545",
    accent: "#e0a060",
    warn: "#ff8a2a",
    key: "#ffe9d0",
    rim: "#ffc9a0",
    hud: "#fff6ee",
  },
};

export type Difficulty = "kolay" | "orta" | "zor";

export type LastBallConfig = {
  teams: number;
  ballCount: number;
  colorSet: keyof typeof COLOR_SETS | string;
  theme: keyof typeof THEMES | string;
  difficulty: Difficulty;
  arenaSize: "kucuk" | "orta" | "buyuk";
  obstacles: { arms: boolean; hammers: boolean; ice: boolean; tilt: boolean; holes: boolean };
  physics: {
    gravity: number;
    ballRadius: number;
    ballDensity: number;
    friction: number;
    restitution: number;
    linearDamping: number;
    angularDamping: number;
    stepHz: number;
    recordHz: number;
  };
  camera: { mode: "sinematik" | "genis"; shake: boolean };
  finish: { slowMotion: boolean; slowMotionRate: number; afterWinner: number; celebration: number };
  audio: { master: number; music: number };
};

export const DEFAULT_CONFIG: LastBallConfig = {
  teams: 8,
  ballCount: 96,
  colorSet: "canli",
  theme: "antrasit",
  difficulty: "orta",
  arenaSize: "orta",
  obstacles: { arms: true, hammers: true, ice: true, tilt: true, holes: true },
  physics: {
    gravity: 18,
    ballRadius: 0.25,
    ballDensity: 1,
    friction: 0.35,
    restitution: 0.35,
    linearDamping: 0.22,
    angularDamping: 0.8,
    stepHz: 240,
    recordHz: 60,
  },
  camera: { mode: "sinematik", shake: true },
  finish: { slowMotion: true, slowMotionRate: 0.3, afterWinner: 1.2, celebration: 4.5 },
  audio: { master: 1, music: 0.5 },
};

export const DIFFICULTY: Record<Difficulty, { arms: number; armSpeed: number; hammers: number; holes: number; ice: number; tilt: number; aggression: number }> = {
  kolay: { arms: 2, armSpeed: 0.55, hammers: 2, holes: 1, ice: 2, tilt: 1.5, aggression: 0.8 },
  orta: { arms: 3, armSpeed: 0.7, hammers: 3, holes: 2, ice: 4, tilt: 2, aggression: 1 },
  zor: { arms: 3, armSpeed: 0.9, hammers: 4, holes: 3, ice: 6, tilt: 3, aggression: 1.25 },
};

export const ARENA_SCALE: Record<LastBallConfig["arenaSize"], number> = { kucuk: 0.88, orta: 1, buyuk: 1.12 };

export const teamColors = (cfg: LastBallConfig): TeamColor[] => {
  const set = COLOR_SETS[cfg.colorSet] ?? COLOR_SETS.canli;
  return set.slice(0, cfg.teams);
};

export const validateConfig = (cfg: LastBallConfig) => {
  if (!(cfg.teams >= 2 && cfg.teams <= 10)) throw new Error("Takım sayısı 2–10 olmalı.");
  if (!(cfg.ballCount >= 8 && cfg.ballCount <= 120)) throw new Error("Top sayısı 8–120 olmalı.");
  if (cfg.ballCount % cfg.teams !== 0) {
    const lo = Math.floor(cfg.ballCount / cfg.teams) * cfg.teams;
    throw new Error(`Adil takımlar için top sayısı takım sayısına tam bölünmeli (örnek: ${lo} veya ${lo + cfg.teams}).`);
  }
};
