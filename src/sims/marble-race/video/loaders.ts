import { useEffect, useState } from "react";
import { CanvasTexture, SRGBColorSpace, type Texture } from "three";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";
import { MarbleSampler, type RunData } from "../run";
import type { Country } from "../countries";

export type LoadedRun = { run: RunData; camera: Float32Array; sampler: MarbleSampler };

const runCache = new Map<string, Promise<LoadedRun>>();

export const loadRun = (runId: string): Promise<LoadedRun> => {
  let p = runCache.get(runId);
  if (!p) {
    p = (async () => {
      const run: RunData = await fetch(staticFile(`runs/${runId}/run.json`)).then((r) => {
        if (!r.ok) throw new Error(`run bulunamadi: ${runId} (once "npm run produce" calistirin)`);
        return r.json();
      });
      const [mb, cb] = await Promise.all([
        fetch(staticFile(run.files.marbles)).then((r) => r.arrayBuffer()),
        fetch(staticFile(run.files.camera)).then((r) => r.arrayBuffer()),
      ]);
      const sampler = new MarbleSampler(new Float32Array(mb), run.countries.length, run.recordHz, run.records);
      return { run, camera: new Float32Array(cb), sampler };
    })();
    runCache.set(runId, p);
  }
  return p;
};

/** delayRender ile asenkron kaynak yukleme */
export const useAsset = <T,>(label: string, fn: () => Promise<T>, deps: unknown[]): T | null => {
  const [value, setValue] = useState<T | null>(null);
  const [handle] = useState(() => delayRender(label, { timeoutInMilliseconds: 60000 }));
  useEffect(() => {
    let alive = true;
    fn()
      .then((v) => {
        if (!alive) return;
        setValue(v);
        continueRender(handle);
      })
      .catch((e) => cancelRender(e));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
};

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(`gorsel yuklenemedi: ${src}`));
    img.src = src;
  });

/** Bayrak dokulari: kure icin bayrak iki kez yan yana, ince parlak cerceveli. */
export const loadFlagTextures = async (countries: Country[]): Promise<Texture[]> => {
  return Promise.all(
    countries.map(async (c) => {
      const img = await loadImage(staticFile(`flags/${c.iso2}.svg`));
      const cv = document.createElement("canvas");
      cv.width = 1024;
      cv.height = 512;
      const g = cv.getContext("2d")!;
      g.fillStyle = c.accent;
      g.fillRect(0, 0, 1024, 512);
      // kurenin ekvator bolgesi en gorunur yer: bayragi biraz basik ciz
      for (const x of [0, 512]) g.drawImage(img, x, 64, 512, 384);
      // kutuplarda bayrak kenar renklerini uzat
      g.drawImage(cv, 0, 64, 1024, 2, 0, 0, 1024, 64);
      g.drawImage(cv, 0, 446, 1024, 2, 0, 448, 1024, 64);
      const t = new CanvasTexture(cv);
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    }),
  );
};

export const waitForFonts = async () => {
  await document.fonts.ready;
  await Promise.all(
    ["400 20px Inter", "700 20px Inter", "800 20px Inter", "900 20px Inter", "400 20px 'Bebas Neue'"].map((f) => document.fonts.load(f)),
  );
};
