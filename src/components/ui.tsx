import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { MarqueeTitle } from './MarqueeTitle';
import { useSwipeDismiss } from '../lib/useSwipeDismiss';
import { createPortal } from 'react-dom';
import { layerZ, useLayerMotion } from './LayerMotion';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowRight, Music2, X } from 'lucide-react';
import { useLib } from '../store/library';
import { useUI } from '../store/ui';
import { toUrl } from '../lib/plugin';
import { hashHue } from '../lib/format';

/* ---------------- Cover ---------------- */
export const Cover = memo(function Cover({
  track,
  size = 48,
  big = false,
  radius = 14,
  className = '',
}: {
  track: { id: string; key: string; title: string; album: string; artist: string };
  size?: number | string;
  big?: boolean;
  radius?: number;
  className?: string;
}) {
  const path = useLib((s) => s.edits[track.key]?.cover ?? s.covers[track.id]);
  const [failed, setFailed] = useState(false);
  const [bigFailed, setBigFailed] = useState(false);
  const url = toUrl(path, !big && !failed);
  const hue = hashHue(track.album || track.artist || track.title);
  const dim = typeof size === 'number' ? size : undefined;
  const style = { width: size, height: size, borderRadius: radius } as const;
  if (url && !bigFailed) {
    return (
      <img
        src={url}
        alt=""
        loading={big ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        onError={() => (failed ? setBigFailed(true) : setFailed(true))}
        style={style}
        className={`shrink-0 object-cover bg-surface2 ${className}`}
      />
    );
  }
  return (
    <div
      style={{
        ...style,
        background: `linear-gradient(135deg, hsl(${hue} 65% 42%), hsl(${(hue + 50) % 360} 70% 22%))`,
      }}
      className={`relative shrink-0 overflow-hidden flex items-center justify-center ${className}`}
    >
      <div className="absolute -top-1/4 -left-1/4 h-3/4 w-3/4 rounded-full bg-white/10" />
      <Music2 size={dim ? dim * 0.42 : 40} className="relative" style={{ color: "#fff" }} strokeWidth={1.8} />
    </div>
  );
});

export function EqBars({ playing }: { playing: boolean }) {
  return (
    <div className={`flex h-4 items-end gap-[3px] ${playing ? '' : 'eq-paused'}`}>
      {[0, 0.3, 0.6].map((d) => (
        <span key={d} className="eq-bar w-[3px] h-full rounded-full bg-white" style={{ animationDelay: `${d}s` }} />
      ))}
    </div>
  );
}

/* ---------------- Sheet / Page ---------------- */
export function Sheet({ title, children, tall = false, footer }: { title?: string; children: ReactNode; tall?: boolean; footer?: ReactNode }) {
  const close = useUI((s) => s.close);
  const swipe = useSwipeDismiss(() => close(), 'sheet');
  const motion = useLayerMotion();
  return createPortal(
    <div className={`layer-sheet fixed inset-0 flex items-end ${motion.exiting ? 'layer-exiting' : ''} ${motion.replacing ? 'layer-replaced' : ''}`}
      style={{ zIndex: layerZ(motion.index) }} inert={motion.covered} onClick={() => { if (!motion.exiting) close(); }}>
      <div className="layer-sheet-backdrop absolute inset-0" aria-hidden="true" />
      <div
        ref={swipe} role="dialog" aria-modal="true" aria-label={title || 'پنجره'}
        onClick={(e) => e.stopPropagation()}
        className={`layer-sheet-panel relative w-full rounded-t-[28px] bg-[#14141f] border-t border-white/10 flex flex-col ${tall ? 'h-[88%]' : 'max-h-[88%]'}`}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/20" />
        {title && (
          <div className="flex items-center justify-between px-5 pt-3 pb-2">
            <h3 className="text-[17px] font-bold">{title}</h3>
            <button onClick={() => close()} className="grid h-8 w-8 place-items-center rounded-full bg-white/8 text-white/70" aria-label="بستن">
              <X size={18} />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-2">{children}</div>
        {footer && <div className="px-5 pb-5 pt-2 border-t border-white/5">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Page({ title, children, actions, subtitle }: { title: string; subtitle?: string; children: ReactNode; actions?: ReactNode }) {
  const close = useUI((s) => s.close);
  const swipe = useSwipeDismiss(() => close(), 'page');
  const motion = useLayerMotion();
  return createPortal(
    <div ref={swipe} className={`layer-screen fixed inset-0 flex flex-col bg-bg ${motion.exiting ? 'layer-exiting' : ''} ${motion.replacing ? 'layer-replaced' : ''}`}
      style={{ zIndex: layerZ(motion.index) }} inert={motion.covered}>
      <div className="aurora" />
      <div data-dismiss-handle className="relative z-10 flex items-center gap-2 px-4 pb-2 pt-3">
        <button onClick={() => close()} className="grid h-10 w-10 place-items-center rounded-full bg-white/7" aria-label="بازگشت">
          <ArrowRight size={20} />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <h2 className="text-lg font-extrabold"><MarqueeTitle text={title} /></h2>
          {subtitle && <MarqueeTitle text={subtitle} className="text-xs text-white/50" />}
        </div>
        {actions}
      </div>
      <div className="relative z-10 min-h-0 flex-1">{children}</div>
    </div>,
    document.body
  );
}

/* ---------------- Controls ---------------- */
export function Switch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      dir="ltr"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-white/15'}`}
    >
      <span
        className="absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all"
        style={{ left: on ? 'calc(100% - 24px)' : 4 }}
      />
    </button>
  );
}

export function Row({
  icon,
  title,
  desc,
  right,
  onClick,
  danger,
}: {
  icon?: ReactNode;
  title: string;
  desc?: string;
  right?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`flex w-full items-center gap-3.5 rounded-2xl px-3 py-3 text-start ${onClick ? 'active:bg-white/6' : ''}`}
    >
      {icon && (
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${danger ? 'bg-red-500/15 text-red-400' : 'bg-white/7 text-white/85'}`}>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={`block text-[15px] font-semibold ${danger ? 'text-red-400' : ''}`}>{title}</span>
        {desc && <span className="mt-0.5 block text-xs leading-5 text-white/50">{desc}</span>}
      </span>
      {right}
    </Tag>
  );
}

export function Chip({ children, active, onClick, tone }: { children: ReactNode; active?: boolean; onClick?: () => void; tone?: 'warn' | 'ok' }) {
  const base = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors';
  const c = active
    ? 'bg-white text-black'
    : tone === 'warn'
      ? 'bg-amber/15 text-amber'
      : tone === 'ok'
        ? 'bg-mint/15 text-mint'
        : 'bg-white/8 text-white/80';
  return onClick ? (
    <button onClick={onClick} className={`${base} ${c}`}>
      {children}
    </button>
  ) : (
    <span className={`${base} ${c}`}>{children}</span>
  );
}

export function Btn({
  children,
  onClick,
  variant = 'ghost',
  disabled,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  className?: string;
}) {
  const v =
    variant === 'primary'
      ? 'btn-primary text-white'
      : variant === 'danger'
        ? 'bg-red-500/90 text-white'
        : 'bg-white/9 text-white';
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-[15px] font-bold transition active:scale-[0.97] disabled:opacity-40 ${v} ${className}`}
    >
      {children}
    </button>
  );
}

export function Empty({ icon, title, desc, children }: { icon: ReactNode; title: string; desc?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-8 py-16 text-center">
      <div className="mb-4 grid h-20 w-20 place-items-center rounded-3xl bg-white/6 text-white/60">{icon}</div>
      <h3 className="text-lg font-bold">{title}</h3>
      {desc && <p className="mt-1.5 max-w-xs text-sm leading-6 text-white/50">{desc}</p>}
      <div className="mt-5">{children}</div>
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-6 flex items-center justify-between px-1">
      <h3 className="text-[17px] font-extrabold">{children}</h3>
      {action}
    </div>
  );
}

/* ---------------- Virtual list ---------------- */
export function VList<T>({
  items,
  rowH,
  render,
  header,
  bottomPad = 170,
  empty,
}: {
  items: T[];
  rowH: number;
  render: (item: T, i: number) => ReactNode;
  header?: ReactNode;
  bottomPad?: number;
  empty?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: items.length, getScrollElement: () => ref.current, estimateSize: () => rowH, overscan: 8 });
  return (
    <div ref={ref} className="h-full overflow-y-auto px-3" style={{ contain: 'strict' }}>
      {header}
      {items.length === 0 && empty}
      <div style={{ height: v.getTotalSize() + bottomPad, position: 'relative' }}>
        {v.getVirtualItems().map((vi) => (
          <div key={vi.key} style={{ position: 'absolute', top: 0, insetInline: 0, height: rowH, transform: `translateY(${vi.start}px)` }}>
            {render(items[vi.index], vi.index)}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- hooks ---------------- */
export function useRaf(cb: () => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    let id = 0;
    const loop = () => {
      ref.current();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
}
