import { useEffect, useRef } from 'react';

/** Dismiss sheets from the top of their scroll area, or pages from an edge/header. */
export function useSwipeDismiss(onDismiss: () => void, mode: 'sheet' | 'page') {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let gesture: { x: number; y: number; axis: '' | 'x' | 'y'; edge: number; down: boolean; dx: number; dy: number } | null = null;
    let timer: number | undefined;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1 || timer !== undefined) { gesture = null; return; }
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [role="slider"], [data-no-dismiss]')) { gesture = null; return; }
      const touch = e.touches[0];
      let atTop = true;
      for (let node: HTMLElement | null = target; node && node !== root; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight + 1 && node.scrollTop > 1) { atTop = false; break; }
      }
      const edge = touch.clientX < 24 ? 1 : touch.clientX > window.innerWidth - 24 ? -1 : 0;
      const down = atTop && (mode === 'sheet' || !!target.closest('[data-dismiss-handle]'));
      gesture = { x: touch.clientX, y: touch.clientY, axis: '', edge: mode === 'page' ? edge : 0, down, dx: 0, dy: 0 };
    };
    const move = (e: TouchEvent) => {
      if (!gesture || e.touches.length !== 1) return;
      const g = gesture, t = e.touches[0];
      g.dx = t.clientX - g.x; g.dy = t.clientY - g.y;
      if (!g.axis) {
        if (Math.max(Math.abs(g.dx), Math.abs(g.dy)) < 9) return;
        if (g.edge && g.dx * g.edge > 0 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3) g.axis = 'x';
        else if (g.down && g.dy > 0 && g.dy > Math.abs(g.dx) * 1.3) g.axis = 'y';
        else { gesture = null; return; }
      }
      if (e.cancelable) e.preventDefault();
      root.style.transition = 'none';
      root.style.transform = g.axis === 'x'
        ? 'translate3d(' + (g.dx * g.edge > 0 ? g.dx : 0) + 'px,0,0)'
        : 'translate3d(0,' + Math.max(0, g.dy) + 'px,0)';
    };
    const finish = (cancel = false) => {
      const g = gesture; gesture = null;
      if (!g || !g.axis) return;
      const close = !cancel && (g.axis === 'x' ? g.dx * g.edge > 85 : g.dy > 90);
      if (close) {
        root.style.setProperty('--layer-drag', root.style.transform || 'none');
        root.style.setProperty('--layer-exit', g.axis === 'x' ? 'translate3d(' + (g.edge * 100) + '%,0,0)' : 'translate3d(0,100%,0)');
        root.style.transition = 'none';
        dismiss.current();
      } else {
        root.style.transition = 'transform 170ms ease-out';
        root.style.transform = '';
        timer = window.setTimeout(() => { timer = undefined; root.style.transition = ''; }, 180);
      }
    };
    const end = () => finish();
    const cancel = () => finish(true);
    root.addEventListener('touchstart', start, { passive: true });
    root.addEventListener('touchmove', move, { passive: false });
    root.addEventListener('touchend', end, { passive: true });
    root.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      root.removeEventListener('touchstart', start); root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', end); root.removeEventListener('touchcancel', cancel);
      root.style.transform = ''; root.style.transition = '';
      root.style.removeProperty('--layer-drag'); root.style.removeProperty('--layer-exit');
    };
  }, [mode]);
  return ref;
}
