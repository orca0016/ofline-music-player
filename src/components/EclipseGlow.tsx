import { useEffect, useRef } from 'react';
import { isNative, Native } from '../lib/plugin';

export function EclipseGlow({ playing, children, colors }: { playing: boolean; children: React.ReactNode; colors: [string, string] }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (!playing || !isNative) {
      el.style.setProperty('--energy', '0');
      return;
    }
    let live = true;
    let pending = false;
    void Native.setCoverMeter({ active: true }).catch(() => {});
    const poll = async () => {
      if (pending) return;
      pending = true;
      try {
        const { level } = await Native.getCoverLevel();
        if (live) el.style.setProperty('--energy', String(Math.max(0, Math.min(1, level || 0))));
      } catch { /* The visual remains still if the native meter is unavailable. */ }
      finally { pending = false; }
    };
    void poll();
    const timer = window.setInterval(poll, 100);
    return () => {
      live = false;
      window.clearInterval(timer);
      el.style.setProperty('--energy', '0');
      void Native.setCoverMeter({ active: false }).catch(() => {});
    };
  }, [playing]);
  return <div ref={root} className="eclipse-cover" data-playing={playing} style={{ '--cover-a': colors[0], '--cover-b': colors[1] } as React.CSSProperties}>
    <div className="eclipse-light" aria-hidden="true">
      <div className="eclipse-bloom" />
      <div className="eclipse-rays" />
      <div className="eclipse-halo" />
    </div>
    {children}
  </div>;
}
