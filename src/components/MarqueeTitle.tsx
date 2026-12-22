import { useLayoutEffect, useRef } from 'react';

/** Scrolls overflowing titles in both directions while they are visible. */
export function MarqueeTitle({ text, className = '' }: { text: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const outer = box.current;
    const inner = label.current;
    if (!outer || !inner) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      const overflow = Math.max(0, Math.ceil(inner.getBoundingClientRect().width - outer.clientWidth));
      const rtl = getComputedStyle(outer).direction === 'rtl';
      outer.classList.toggle('marquee-overflow', overflow > 1);
      outer.style.setProperty('--marquee-distance', `${rtl ? overflow : -overflow}px`);
      outer.style.setProperty('--marquee-duration', `${Math.max(6, Math.min(60, overflow / 24 * 2 + 3))}s`);
    };
    measure();
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    resize?.observe(outer);
    resize?.observe(inner);
    const visibility = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([entry]) => outer.classList.toggle('marquee-visible', entry.isIntersecting))
      : null;
    if (visibility) visibility.observe(outer);
    else outer.classList.add('marquee-visible');
    void document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => {
      active = false;
      resize?.disconnect();
      visibility?.disconnect();
      window.removeEventListener('resize', measure);
      outer.classList.remove('marquee-overflow', 'marquee-visible');
    };
  }, [text]);

  return (
    <span ref={box} dir="auto" className={`marquee-title ${className}`} title={text}>
      <span ref={label} className="marquee-title-text">{text}</span>
    </span>
  );
}
