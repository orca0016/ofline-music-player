import { useEffect, useState } from 'react';
import { hashHue } from './format';
import { isNative, Native } from './plugin';

export type Colors = [string, string, ...string[]];
const cache = new Map<string, Colors>();
const pending = new Map<string, Promise<Colors | undefined>>();

function fallback(seed: string): Colors {
  const h = hashHue(seed);
  return [`hsl(${h} 55% 43%)`, `hsl(${(h + 42) % 360} 52% 32%)`];
}

function paletteFromPixels(pixels: number[]): Colors | undefined {
  const bins = new Map<string, { rgb: number[]; count: number; score: number }>();
  for (const pixel of pixels) {
    const r = (pixel >>> 16) & 255, g = (pixel >>> 8) & 255, b = pixel & 255;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), chroma = hi - lo;
    const key = [r, g, b].map(v => Math.floor(v / 32)).join(',');
    const bin = bins.get(key) || { rgb: [0, 0, 0], count: 0, score: 0 };
    bin.rgb[0] += r; bin.rgb[1] += g; bin.rgb[2] += b; bin.count++;
    bin.score += (0.35 + chroma / 90) * (hi < 24 ? .3 : 1);
    bins.set(key, bin);
  }
  const candidates = [...bins.values()].map(v => ({ rgb: v.rgb.map(c => c / v.count), score: v.score }))
    .sort((a, b) => b.score - a.score);
  if (!candidates.length) return;
  const selected: number[][] = [candidates[0].rgb];
  for (const { rgb } of candidates) {
    if (selected.length >= 6) break;
    if (selected.every(v => Math.hypot(...rgb.map((c, i) => c - v[i])) > 48)) selected.push(rgb);
  }
  if (selected.length === 1) selected.push(selected[0]);
  const hex = (rgb: number[]) => '#' + rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('');
  return selected.map(hex) as Colors;
}

function readImage(url: string): Promise<number[] | undefined> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 48;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) { resolve(undefined); return; }
        ctx.drawImage(img, 0, 0, 48, 48);
        const data = ctx.getImageData(0, 0, 48, 48).data;
        const pixels: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] >= 128) pixels.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
        }
        resolve(pixels);
      } catch { resolve(undefined); }
    };
    img.onerror = () => resolve(undefined);
    img.src = url;
  });
}

export function loadCoverPalette(url: string, path?: string): Promise<Colors | undefined> {
  const saved = cache.get(url);
  if (saved) return Promise.resolve(saved);
  const existing = pending.get(url);
  if (existing) return existing;
  const task = (async () => {
    let pixels: number[] | undefined;
    if (isNative && path && !/^(data:|blob:|https?:)/i.test(path)) {
      try { pixels = (await Native.getCoverPixels({ path })).pixels; } catch { /* use image fallback */ }
    }
    if (!pixels?.length) pixels = await readImage(url);
    const result = pixels && paletteFromPixels(pixels);
    if (result) {
      if (cache.size >= 200) cache.delete(cache.keys().next().value!);
      cache.set(url, result);
    }
    return result;
  })().finally(() => pending.delete(url));
  pending.set(url, task);
  return task;
}

export function useCoverColors(url: string | undefined, seed: string, path?: string): Colors {
  const [colors, setColors] = useState<Colors>(() => (url && cache.get(url)) || fallback(seed));
  useEffect(() => {
    if (!url) { setColors(fallback(seed)); return; }
    const saved = cache.get(url);
    if (saved) { setColors(saved); return; }
    let live = true;
    void loadCoverPalette(url, path).then(result => {
      if (live) setColors(result || fallback(seed));
    });
    return () => { live = false; };
  }, [url, seed, path]);
  return colors;
}
