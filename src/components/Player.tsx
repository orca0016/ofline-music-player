import { useEffect, useRef, useState } from 'react';
import {
  Bluetooth, ChevronDown, Headphones, Heart, ImagePlus, ListMusic, Moon, Pause, Play, Repeat, Repeat1, Shuffle,
  SkipBack, SkipForward, Speaker, Gauge, MoreVertical, Loader2,
} from 'lucide-react';
import { Cover, useRaf } from './ui';
import { livePos, usePlayer } from '../store/player';
import { useLib, displayArtist } from '../store/library';
import { useUI } from '../store/ui';
import { fmtTime, toFa } from '../lib/format';
import { toUrl } from '../lib/plugin';
import { hashHue } from '../lib/format';
import type { Track } from '../lib/types';

/* ---------- رنگ غالب کاور ---------- */
const domCache = new Map<string, string>();
function useAmbient(url: string | undefined, fallbackHue: number) {
  const [c, setC] = useState(() => (url && domCache.get(url)) || `hsl(${fallbackHue} 65% 40%)`);
  useEffect(() => {
    if (!url) {
      setC(`hsl(${fallbackHue} 65% 40%)`);
      return;
    }
    if (domCache.has(url)) return setC(domCache.get(url)!);
    let dead = false;
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = cv.height = 8;
        const g = cv.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, 8, 8);
        const d = g.getImageData(0, 0, 8, 8).data;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          const mx = Math.max(d[i], d[i + 1], d[i + 2]);
          const mn = Math.min(d[i], d[i + 1], d[i + 2]);
          const w = 1 + (mx - mn) / 40; // رنگ‌های پرسیرتر وزن بیشتری دارند
          r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; n += w;
        }
        const col = `rgb(${Math.round(r / n)} ${Math.round(gg / n)} ${Math.round(b / n)})`;
        domCache.set(url, col);
        if (!dead) setC(col);
      } catch {
        /* tainted */
      }
    };
    img.src = url;
    return () => {
      dead = true;
    };
  }, [url, fallbackHue]);
  return c;
}

/* ---------- نوار پیشرفت ---------- */
export function Seekbar() {
  const duration = usePlayer((s) => s.duration);
  const seek = usePlayer((s) => s.seek);
  const fill = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const cur = useRef<HTMLSpanElement>(null);
  const rem = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const lastSec = useRef(-1);

  useRaf(() => {
    const dur = usePlayer.getState().duration;
    const pos = drag.current !== null ? drag.current * dur : livePos();
    const r = dur ? Math.min(1, Math.max(0, pos / dur)) : 0;
    if (fill.current) fill.current.style.transform = `scaleX(${r})`;
    if (thumb.current) thumb.current.style.left = `calc(${r * 100}% - 8px)`;
    const sec = Math.floor(pos / 1000);
    if (sec !== lastSec.current) {
      lastSec.current = sec;
      if (cur.current) cur.current.textContent = fmtTime(pos / 1000);
      if (rem.current) rem.current.textContent = '-' + fmtTime(Math.max(0, dur - pos) / 1000);
    }
  });

  const ratio = (e: React.PointerEvent) => {
    const rc = box.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width));
  };
  return (
    <div dir="ltr" className="select-none">
      <div
        ref={box}
        className="relative flex h-8 cursor-pointer items-center"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = ratio(e);
        }}
        onPointerMove={(e) => {
          if (drag.current !== null) drag.current = ratio(e);
        }}
        onPointerUp={(e) => {
          if (drag.current !== null) {
            seek(ratio(e) * duration);
            drag.current = null;
          }
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        <div className="relative h-[6px] w-full overflow-hidden rounded-full bg-white/15">
          <div ref={fill} className="absolute inset-0 origin-left rounded-full bg-white" style={{ transform: 'scaleX(0)' }} />
        </div>
        <div ref={thumb} className="pointer-events-none absolute h-4 w-4 rounded-full bg-white shadow-[0_2px_12px_rgba(0,0,0,0.6)]" style={{ left: -8 }} />
      </div>
      <div className="flex justify-between text-xs font-medium tabular-nums text-white/55">
        <span ref={cur}>{fmtTime(0)}</span>
        <span ref={rem}>{fmtTime(0)}</span>
      </div>
    </div>
  );
}

function MiniProgress() {
  const el = useRef<HTMLDivElement>(null);
  useRaf(() => {
    const dur = usePlayer.getState().duration;
    if (el.current) el.current.style.transform = `scaleX(${dur ? Math.min(1, livePos() / dur) : 0})`;
  });
  return (
    <div dir="ltr" className="absolute inset-x-4 bottom-0 h-[2.5px] overflow-hidden rounded-full bg-white/10">
      <div ref={el} className="h-full origin-left bg-gradient-to-r from-accent to-accent2" style={{ transform: 'scaleX(0)' }} />
    </div>
  );
}

function useCurrent(): Track | undefined {
  const id = usePlayer((s) => s.currentId);
  return useLib((s) => s.byId.get(id));
}

/* ---------- مینی‌پلیر ---------- */
export function MiniPlayer() {
  const t = useCurrent();
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  if (!t) return null;
  return (
    <div className="glass relative mx-3 mb-2 flex items-center gap-3 overflow-hidden rounded-[22px] p-2 pe-3 shadow-2xl shadow-black/50">
      <button onClick={() => useUI.getState().open('nowPlaying')} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <Cover track={t} size={46} radius={15} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] font-bold">{t.title}</div>
          <div className="truncate text-xs text-white/55">{displayArtist(t)}</div>
        </div>
      </button>
      <button onClick={toggle} className="grid h-11 w-11 place-items-center rounded-full bg-white text-black active:scale-90 transition" aria-label="پخش/توقف">
        {buffering ? <Loader2 size={20} className="animate-spin" /> : playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" className="ms-[-2px]" />}
      </button>
      <button onClick={next} className="grid h-10 w-9 place-items-center text-white/80" aria-label="بعدی">
        <SkipForward size={22} fill="currentColor" className="scale-x-[-1]" />
      </button>
      <MiniProgress />
    </div>
  );
}

/* ---------- کاور قابل‌کشیدن ---------- */
function SwipeCover({ t }: { t: Track }) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef({ x0: 0, dx: 0, down: false });
  const playing = usePlayer((s) => s.playing);
  const go = (dx: number) => {
    const p = usePlayer.getState();
    if (dx < 0) p.next();
    else p.prev();
  };
  return (
    <div
      ref={el}
      className="aspect-square w-[min(80vw,40dvh)] touch-pan-y"
      style={{ transition: 'transform .25s cubic-bezier(.2,.9,.25,1)', transform: playing ? 'scale(1)' : 'scale(0.9)' }}
      onPointerDown={(e) => {
        st.current = { x0: e.clientX, dx: 0, down: true };
        el.current!.style.transition = 'none';
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!st.current.down) return;
        const dx = e.clientX - st.current.x0;
        st.current.dx = dx;
        el.current!.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg) scale(1)`;
      }}
      onPointerUp={() => {
        const { dx } = st.current;
        st.current.down = false;
        el.current!.style.transition = '';
        el.current!.style.transform = '';
        if (Math.abs(dx) > 80) go(dx);
      }}
    >
      <div className="h-full w-full overflow-hidden rounded-[30px] shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9)]">
        <Cover track={t} size="100%" radius={30} big />
      </div>
    </div>
  );
}

function SleepLabel() {
  const sleepAt = usePlayer((s) => s.sleepAt);
  const sleepEnd = usePlayer((s) => s.sleepEnd);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sleepAt) return;
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [sleepAt]);
  if (sleepEnd) return <>پایان آهنگ</>;
  if (!sleepAt) return <>تایمر</>;
  const left = Math.max(0, sleepAt - Date.now());
  return <>{fmtTime(left / 1000)}</>;
}

/* ---------- پخش‌کننده‌ی تمام‌صفحه ---------- */
export function NowPlaying() {
  const t = useCurrent();
  const p = usePlayer();
  const fav = useLib((s) => (t ? s.favs.includes(t.key) : false));
  const path = useLib((s) => (t ? (s.edits[t.key]?.cover ?? s.covers[t.id]) : undefined));
  const outputs = useOutputKind();
  const close = useUI((s) => s.close);
  const color = useAmbient(toUrl(path, true), hashHue(t?.album || t?.artist || t?.title || ''));
  useEffect(() => {
    if (!t) useUI.getState().close();
  }, [t]);
  if (!t) return null;
  const ui = useUI.getState();
  return (
    <div className="anim-np fixed inset-0 z-40 flex flex-col overflow-hidden bg-bg">
      <div
        className="absolute inset-0 transition-[background] duration-700"
        style={{ background: `radial-gradient(130% 70% at 50% 0%, ${color} 0%, transparent 72%), linear-gradient(#07070d00, #07070d 85%)`, opacity: 0.75 }}
      />
      <div className="relative z-10 flex items-center justify-between px-4 pt-3">
        <button onClick={() => close()} className="grid h-11 w-11 place-items-center rounded-full bg-black/25" aria-label="بستن">
          <ChevronDown size={24} />
        </button>
        <div className="text-center">
          <div className="text-[11px] font-semibold tracking-wide text-white/60">در حال پخش از</div>
          <div className="max-w-[55vw] truncate text-sm font-bold">{t.album || 'کتابخانه شما'}</div>
        </div>
        <button onClick={() => ui.open('trackMenu', { id: t.id })} className="grid h-11 w-11 place-items-center rounded-full bg-black/25" aria-label="گزینه‌ها">
          <MoreVertical size={20} />
        </button>
      </div>

      <div className="relative z-10 flex flex-1 items-center justify-center">
        <SwipeCover t={t} />
      </div>

      <div className="relative z-10 px-6 pb-5">
        <div className="mb-3 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[22px] font-extrabold leading-8">{t.title}</h1>
            <button
              onClick={() => ui.open('artist', { name: t.artist })}
              disabled={!t.artist}
              className="block max-w-full truncate text-[15px] text-white/65"
            >
              {displayArtist(t)}
            </button>
          </div>
          <button onClick={() => useLib.getState().toggleFav(t.key)} className="grid h-11 w-11 place-items-center rounded-full bg-white/8" aria-label="علاقه‌مندی">
            <Heart size={22} className={fav ? 'text-accent2' : 'text-white/70'} fill={fav ? 'currentColor' : 'none'} />
          </button>
        </div>

        <Seekbar />

        <div dir="ltr" className="mt-1 flex items-center justify-between">
          <button onClick={p.toggleShuffle} className={`grid h-11 w-11 place-items-center rounded-full ${p.shuffle ? 'text-accent' : 'text-white/60'}`} aria-label="درهم">
            <Shuffle size={21} />
          </button>
          <button onClick={p.prev} className="grid h-14 w-14 place-items-center rounded-full active:scale-90 transition" aria-label="قبلی">
            <SkipBack size={30} fill="currentColor" />
          </button>
          <button onClick={p.toggle} className="grid h-[74px] w-[74px] place-items-center rounded-full bg-white text-black shadow-[0_10px_40px_-8px_rgba(255,255,255,0.45)] active:scale-95 transition" aria-label="پخش/توقف">
            {p.buffering ? <Loader2 size={30} className="animate-spin" /> : p.playing ? <Pause size={34} fill="currentColor" /> : <Play size={34} fill="currentColor" className="ms-1" />}
          </button>
          <button onClick={p.next} className="grid h-14 w-14 place-items-center rounded-full active:scale-90 transition" aria-label="بعدی">
            <SkipForward size={30} fill="currentColor" />
          </button>
          <button onClick={p.cycleRepeat} className={`grid h-11 w-11 place-items-center rounded-full ${p.repeat ? 'text-accent' : 'text-white/60'}`} aria-label="تکرار">
            {p.repeat === 1 ? <Repeat1 size={21} /> : <Repeat size={21} />}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-5 gap-2">
          <Action onClick={() => ui.open('speed')} active={p.speed !== 1} icon={<Gauge size={20} />} label={`${toFa(p.speed)}×`.replace('.', '٫')} />
          <Action onClick={() => ui.open('sleep')} active={!!p.sleepAt || p.sleepEnd} icon={<Moon size={20} />} label={<SleepLabel />} />
          <Action onClick={() => ui.open('output')} icon={outputs} label="خروجی" />
          <Action onClick={() => ui.open('queue')} icon={<ListMusic size={20} />} label="صف پخش" />
          <Action onClick={() => ui.open('trackEdit', { id: t.id, focusCover: true })} icon={<ImagePlus size={20} />} label="کاور" />
        </div>
      </div>
    </div>
  );
}

function Action({ icon, label, onClick, active }: { icon: React.ReactNode; label: React.ReactNode; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-1.5 rounded-2xl py-2.5 text-[11px] font-semibold active:scale-95 transition ${active ? 'bg-accent/20 text-accent' : 'bg-white/6 text-white/75'}`}>
      {icon}
      <span className="tabular-nums">{label}</span>
    </button>
  );
}

import { engine } from '../lib/engine';
function useOutputKind() {
  const [kind, setKind] = useState<string>('speaker');
  useEffect(() => {
    let dead = false;
    const load = () =>
      engine.getOutputs().then((d) => {
        if (!dead) setKind(d.find((x) => x.active)?.kind || 'speaker');
      }).catch(() => {});
    load();
    const off = engine.onOutputs(load);
    return () => {
      dead = true;
      off();
    };
  }, []);
  return kind === 'bluetooth' ? <Bluetooth size={20} /> : kind === 'wired' || kind === 'usb' ? <Headphones size={20} /> : <Speaker size={20} />;
}
