import { useEffect, useRef } from 'react';
import { isNative, Native } from '../lib/plugin';
import { livePos } from '../store/player';

const columns = Array.from({ length: 24 }, (_, i) => ({
  x: (i * 4.12 + ((i * 17) % 7) * .19) % 100,
  width: 3.2 + ((i * 13) % 9) * .65,
  depth: .57 + ((i * 19) % 11) * .035,
}));

export function SoundLights({ trackId, playing }: { trackId: string; playing: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let live = true;
    let pending = false;
    let chunk = -1;
    let bands: number[][] = [];
    let retryAt = 0;
    const paint = (levels?: number[]) => {
      for (let i = 0; i < columns.length; i++) {
        const node = el.children[i] as HTMLElement | undefined;
        if (node) node.style.setProperty('--level', String(levels?.[i] ?? 0));
      }
    };
    if (!playing) { paint(); return; }
    const tick = async () => {
      if (!live || !isNative) return;
      const pos = Math.max(0, livePos());
      const windowStart = Math.floor(pos / 8000) * 8000;
      if (chunk !== windowStart && !pending && Date.now() >= retryAt) {
        pending = true;
        try {
          const result = await Native.getCoverSpectrum({ id: trackId, startMs: windowStart });
          if (!live) return;
          if (result.frames.length) { bands = result.frames; chunk = windowStart; }
          else { bands = []; retryAt = Date.now() + 5000; }
        } catch { retryAt = Date.now() + 5000; }
        finally { pending = false; }
      }
      if (!live) return;
      const frame = chunk === windowStart ? bands[Math.floor((pos - chunk) / 100)] : undefined;
      paint(frame);
    };
    void tick();
    const timer = window.setInterval(tick, 100);
    return () => { live = false; window.clearInterval(timer); paint(); };
  }, [trackId, playing]);
  return <div ref={root} className="sound-lights" aria-hidden="true">
    {columns.map((c, i) => <span key={i} style={{ left: c.x + '%', width: c.width + '%', '--depth': c.depth } as React.CSSProperties} />)}
  </div>;
}
