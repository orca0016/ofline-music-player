import { SoundLights } from './SoundLights';
import { createPortal } from 'react-dom';
import { layerZ, useLayerMotion } from './LayerMotion';
import { useResolvedTheme, setSystemBars } from '../lib/appearance';
import { MarqueeTitle } from './MarqueeTitle';
import { useSwipeDismiss } from '../lib/useSwipeDismiss';
import { useEffect, useRef, useState } from 'react';
import {
  Bluetooth, ChevronDown, Headphones, Heart, ImagePlus, ListMusic, ListPlus, Moon, Pause, Play, Repeat, Repeat1, Shuffle,
  SkipBack, SkipForward, Speaker, Gauge, MoreVertical, Loader2,
} from 'lucide-react';
import { Cover, useRaf } from './ui';
import { livePos, usePlayer } from '../store/player';
import { useLib, displayArtist } from '../store/library';
import { useUI } from '../store/ui';
import { fmtTime, toFa } from '../lib/format';
import { toUrl } from '../lib/plugin';
import { loadCoverPalette, useCoverColors } from '../lib/useCoverColors';
import type { Track } from '../lib/types';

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

function useNextTrack(): Track | undefined {
  const id = usePlayer((s) => s.queue[s.index + 1] || (s.repeat === 2 && s.queue.length > 1 ? s.queue[0] : ''));
  return useLib((s) => s.byId.get(id));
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
  const prev = usePlayer((s) => s.prev);
  const upcoming = useNextTrack();
  if (!t) return null;
  return (
    <div className="glass relative mx-3 mb-2 flex items-center gap-3 overflow-hidden rounded-[22px] p-2 pe-3 shadow-2xl shadow-black/50">
      <button onClick={() => useUI.getState().open('nowPlaying')} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className="shrink-0"><Cover track={t} size={46} radius={15} /></span>
        <div className="min-w-0 flex-1">
          <MarqueeTitle text={t.title} className="text-[14.5px] font-bold" />
          <div className="truncate text-xs text-white/55">{displayArtist(t)}</div>
        {upcoming && <MarqueeTitle text={`بعدی · ${upcoming.title}`} className="text-[10px] text-white/45" />}
        </div>
      </button>
      <div dir="ltr" className="flex shrink-0 items-center gap-2">
      <button onClick={prev} className="grid h-9 w-8 shrink-0 place-items-center text-white/80" aria-label="آهنگ قبلی">
        <SkipBack size={20} fill="currentColor" />
      </button>
      <button onClick={toggle} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-black active:scale-90 transition" aria-label="پخش/توقف">
        {buffering ? <Loader2 size={20} className="animate-spin" /> : playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" className="ms-[-2px]" />}
      </button>
      <button onClick={next} className="grid h-10 w-9 place-items-center text-white/80" aria-label="بعدی">
        <SkipForward size={22} fill="currentColor" />
      </button>
      </div>
      <MiniProgress />
    </div>
  );
}

/* ---------- کاور قابل‌کشیدن ---------- */
function SwipeCover({ queue, index, privateCover, togglePrivacy, onStep }: {
  queue: string[]; index: number; privateCover: boolean; togglePrivacy: () => void; onStep: (index: number) => void;
}) {
  const tracks = useLib(s => s.byId);
  const playing = usePlayer(s => s.playing);
  const gesture = useRef({ x: 0, dx: 0, down: false, suppressClick: false });
  const finish = (node: HTMLDivElement, cancel = false) => {
    const g = gesture.current;
    if (!g.down) return;
    g.down = false;
    g.suppressClick = Math.abs(g.dx) > 8;
    delete node.dataset.dragging;
    node.style.setProperty('--drag-x', '0px');
    if (!cancel && Math.abs(g.dx) > 50) {
      const target = index + (g.dx < 0 ? 1 : -1);
      if (target >= 0 && target < queue.length) onStep(target);
    }
  };
  return <div
    role="button" tabIndex={0} aria-pressed={privateCover}
    aria-label={privateCover ? 'نمایش کاور' : 'تغییر حالت حریم خصوصی کاور'}
    className="swipe-cover touch-pan-y"
    style={{ transform: playing ? 'scale(1)' : 'scale(.94)' }}
    onPointerDown={e => {
      gesture.current = { x: e.clientX, dx: 0, down: true, suppressClick: false };
      e.currentTarget.dataset.dragging = 'true';
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e => {
      if (!gesture.current.down) return;
      let dx = e.clientX - gesture.current.x;
      if ((index <= 0 && dx > 0) || (index >= queue.length - 1 && dx < 0)) dx *= .18;
      gesture.current.dx = dx;
      e.currentTarget.style.setProperty('--drag-x', dx + 'px');
    }}
    onPointerUp={e => finish(e.currentTarget)}
    onPointerCancel={e => finish(e.currentTarget, true)}
    onClick={() => { if (!gesture.current.suppressClick) togglePrivacy(); gesture.current.suppressClick = false; }}
    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePrivacy(); } }}
  >
    {[index - 1, index, index + 1].filter(i => i >= 0 && i < queue.length).map(i => {
      const track = tracks.get(queue[i]);
      if (!track) return null;
      return <div key={i + ':' + track.id} className="cover-slide" aria-hidden={i !== index}
        style={{ '--offset': i - index } as React.CSSProperties}>
        <div className={'cover-art ' + (privateCover ? 'cover-private' : '')}>
          <Cover track={track} size="100%" radius={30} big />
          <div className="cover-privacy-layer" aria-hidden="true" />
        </div>
      </div>;
    })}
  </div>;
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
  const motion = useLayerMotion();
  const actual = useCurrent();
  const p = usePlayer();
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const displayIndex = previewIndex ?? p.index;
  const t = useLib(s => s.byId.get(p.queue[displayIndex])) || actual;
  const soundLights = useLib(s => s.settings.soundLights !== false);
  useEffect(() => {
    if (previewIndex === null) return;
    if (p.index === previewIndex) { setPreviewIndex(null); return; }
    const timer = window.setTimeout(() => setPreviewIndex(null), 1600);
    return () => window.clearTimeout(timer);
  }, [p.index, previewIndex]);
  const stepTo = (index: number) => {
    if (index < 0 || index >= p.queue.length) return;
    setPreviewIndex(index);
    p.skipTo(index);
  };
  const fav = useLib((s) => (t ? s.favs.includes(t.key) : false));
  const path = useLib((s) => (t ? (s.edits[t.key]?.cover ?? s.covers[t.id]) : undefined));
  const outputs = useOutputKind();
  const privateCover = useLib((s) => !!s.settings.privateCover);
  const close = useUI((s) => s.close);
  const swipeDismiss = useSwipeDismiss(() => close(), 'page');
  const coverColors = useCoverColors(toUrl(path, true), t?.album || t?.title || '', path);
  const [colorA, colorB] = coverColors;
  const upcoming = useLib(s => s.byId.get(p.queue[displayIndex + 1] || (p.repeat === 2 ? p.queue[0] : '')));
  const theme = useResolvedTheme();
  const covers = useLib(s => s.covers);
  const edits = useLib(s => s.edits);
  const byId = useLib(s => s.byId);
  useEffect(() => {
    const images: HTMLImageElement[] = [];
    for (const id of [p.queue[displayIndex - 1], p.queue[displayIndex], p.queue[displayIndex + 1]]) {
      const track = byId.get(id);
      if (!track) continue;
      const path = edits[track.key]?.cover ?? covers[id];
      const small = toUrl(path, true);
      if (small) void loadCoverPalette(small, path);
      const url = toUrl(path);
      if (!url) continue;
      const image = new Image();
      image.src = url;
      void image.decode().catch(() => {});
      images.push(image);
    }
    return () => { images.length = 0; };
  }, [p.queue, displayIndex, byId, covers, edits]);
  useEffect(() => { setSystemBars(theme === 'light', colorA); }, [theme, colorA]);
  useEffect(() => () => setSystemBars(theme === 'light'), [theme]);
  useEffect(() => {
    if (!t) useUI.getState().close();
  }, [t]);
  if (!t) return null;
  const ui = useUI.getState();
  return createPortal(
    <div ref={swipeDismiss} className={`layer-screen layer-player fixed inset-0 flex flex-col overflow-hidden bg-bg ${motion.exiting ? 'layer-exiting' : ''} ${motion.replacing ? 'layer-replaced' : ''}`}
      style={{ zIndex: layerZ(motion.index) }} inert={motion.covered}>
      <div className="cover-atmosphere absolute inset-0 overflow-hidden pointer-events-none"
        data-playing={p.playing}
        style={{ '--cover-a': colorA, '--cover-b': colorB, '--cover-c': coverColors[2] || colorB } as React.CSSProperties}>
        <div className="cover-atmosphere-top" />
        {soundLights && <SoundLights trackId={actual?.id || t.id} playing={p.playing} suspended={motion.covered || motion.exiting} palette={coverColors} />}
        <div className="cover-atmosphere-bottom" />
      </div>
      <div data-dismiss-handle className="relative z-10 flex items-center justify-between px-4 pt-3">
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
        <div className="player-cover">
          <SwipeCover queue={p.queue} index={displayIndex} onStep={stepTo} privateCover={privateCover} togglePrivacy={() => useLib.getState().updateSettings({ privateCover: !privateCover })} />
        </div>
      </div>

      <div className="relative z-10 px-6 pb-5">
        <div className="mb-3 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-extrabold leading-8"><MarqueeTitle text={t.title} /></h1>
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

        <button onClick={() => ui.open('addToPlaylist', { ids: [t.id] })} className="mt-2 flex items-center gap-2 text-sm text-white/75" aria-label="افزودن به پلی‌لیست"><ListPlus size={19} /> افزودن به پلی‌لیست</button>
        {upcoming && <MarqueeTitle text={`آهنگ بعدی · ${upcoming.title}`} className="mt-3 text-xs text-white/55" />}
        <div className="mt-4 grid grid-cols-5 gap-2">
          <Action onClick={() => ui.open('speed')} active={p.speed !== 1} icon={<Gauge size={20} />} label={`${toFa(p.speed)}×`.replace('.', '٫')} />
          <Action onClick={() => ui.open('sleep')} active={!!p.sleepAt || p.sleepEnd} icon={<Moon size={20} />} label={<SleepLabel />} />
          <Action onClick={() => ui.open('output')} icon={outputs} label="خروجی" />
          <Action onClick={() => ui.open('queue')} icon={<ListMusic size={20} />} label="صف پخش" />
          <Action onClick={() => ui.open('trackEdit', { id: t.id, focusCover: true })} icon={<ImagePlus size={20} />} label="کاور" />
        </div>
      </div>
    </div>,
    document.body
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
