import { Config } from "@remotion/cli/config";

// Studio onizlemesi icin ayni ayarlar (render ayarlari scripts/produce.ts icinde).
Config.setVideoImageFormat("jpeg");
Config.setChromiumOpenGlRenderer("angle");
Config.setConcurrency(4);
