import { useEffect, useState } from 'react';
import { hashHue } from './format';

export type Colors = [string, string, ...string[]];
const cache = new Map<string, Colors>();

function fallback(seed: string): Colors {
  const h = hashHue(seed);
  return [`hsl(${h} 55% 43%)`, `hsl(${(h + 42) % 360} 52% 32%)`];
}

export function useCoverColors(url: string | undefined, seed: string): Colors {
  const [colors, setColors] = useState<Colors>(() => (url && cache.get(url)) || fallback(seed));
  useEffect(() => {
    if (!url) {
      setColors(fallback(seed));
      return;
    }
    const saved = cache.get(url);
    if (saved) {
      setColors(saved);
      return;
    }
    let cancelled = false;
    setColors(fallback(seed));
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 16;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 16, 16);
        const pixels = ctx.getImageData(0, 0, 16, 16).data;
        const bins = new Map<string, { r: number; g: number; b: number; weight: number }>();
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 128) continue;
          const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          if (max < 25 || min > 235) continue;
          const key = [r, g, b].map((v) => Math.floor(v / 48)).join(',');
          const bin = bins.get(key) || { r: 0, g: 0, b: 0, weight: 0 };
          const w = 1 + (max - min) / 80;
          bin.r += r * w; bin.g += g * w; bin.b += b * w; bin.weight += w;
          bins.set(key, bin);
        }
        const ranked = [...bins.values()].sort((a, b) => b.weight - a.weight)
          .map((x) => [x.r / x.weight, x.g / x.weight, x.b / x.weight]);
        if (!ranked.length) return;
        const first = ranked[0];
        const distance = (v: number[]) => Math.hypot(...v.map((c, i) => c - first[i]));
        const second = ranked.find((v) => distance(v) > 65) || ranked[1] || first;
        const rgb = (v: number[]) => `rgb(${v.map(Math.round).join(' ')})`;
        const chosen = [first, second];
        for (const candidate of ranked) {
          if (chosen.length >= 6) break;
          if (chosen.every((v) => Math.hypot(...candidate.map((c, i) => c - v[i])) > 48)) chosen.push(candidate);
        }
        const result: Colors = [rgb(first), rgb(second), ...chosen.slice(2).map(rgb)];
        if (cache.size > 200) cache.clear();
        cache.set(url, result);
        if (!cancelled) setColors(result);
      } catch {
        // Keep the fallback when the image cannot be read.
      }
    };
    img.src = url;
    return () => { cancelled = true; };
  }, [url, seed]);
  return colors;
}
