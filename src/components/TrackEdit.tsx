import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Trash2, ZoomIn, Check } from 'lucide-react';
import { Btn, Cover, Page, Sheet, Switch } from './ui';
import { useLib } from '../store/library';
import { usePlayer } from '../store/player';
import { useUI } from '../store/ui';
import { Native, isNative } from '../lib/plugin';
import { cleanName } from '../lib/persian';
import type { Track } from '../lib/types';

function refresh(ids: string[]) {
  const lib = useLib.getState();
  for (const id of ids) {
    const t = lib.byId.get(id);
    if (t) usePlayer.getState().refreshItem(t);
  }
}

/* ---------- ویرایش اطلاعات ---------- */
export function TrackEdit({ id }: { id: string }) {
  const t = useLib((s) => s.byId.get(id));
  const [title, setTitle] = useState(t?.title || '');
  const [artist, setArtist] = useState(t?.artist || '');
  const [album, setAlbum] = useState(t?.album || '');
  const hasCustomCover = useLib((s) => (t ? !!s.edits[t.key]?.cover : false));
  if (!t) return null;
  const save = () => {
    const lib = useLib.getState();
    const cur = lib.edits[t.key] || {};
    const patch = {
      ...cur,
      title: title.trim() && title.trim() !== t.rawTitle ? title.trim() : undefined,
      artist: artist.trim() !== t.rawArtist ? artist.trim() : undefined,
      album: album.trim() !== t.rawAlbum ? album.trim() : undefined,
    };
    lib.makeBackup('ویرایش دستی «' + t.title + '»');
    lib.setEdits(t.key, patch);
    refresh([t.id]);
    useUI.getState().close();
    useUI.getState().toast('ذخیره شد');
  };
  const field = (label: string, v: string, set: (s: string) => void) => (
    <label className="mb-3 block">
      <span className="mb-1.5 block text-xs font-semibold text-white/50">{label}</span>
      <input
        value={v}
        onChange={(e) => set(e.target.value)}
        dir="auto"
        className="w-full rounded-2xl bg-white/7 px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-accent/60"
      />
    </label>
  );
  return (
    <Sheet
      title="ویرایش آهنگ"
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Btn onClick={() => useUI.getState().close()}>انصراف</Btn>
          <Btn variant="primary" onClick={save}>ذخیره</Btn>
        </div>
      }
    >
      <div className="mb-5 flex items-center gap-4">
        <button onClick={() => useUI.getState().replace('coverEditor', { id: t.id })} className="relative active:scale-95 transition">
          <Cover track={t} size={96} radius={22} big />
          <span className="absolute -bottom-1.5 -start-1.5 grid h-9 w-9 place-items-center rounded-full btn-primary text-white">
            <ImagePlus size={17} />
          </span>
        </button>
        <div className="flex-1 text-sm leading-6 text-white/55">
          برای تغییر کاور بزنید؛ می‌توانید تصویر را از گالری انتخاب، برش و جابه‌جا کنید.
          {hasCustomCover && (
            <button
              onClick={() => { useLib.getState().setEdits(t.key, { cover: undefined }); refresh([t.id]); }}
              className="mt-1 flex items-center gap-1 text-xs font-bold text-amber"
            >
              <RotateCcw size={13} /> بازگشت به کاور اصلی
            </button>
          )}
        </div>
      </div>
      {field('عنوان', title, setTitle)}
      {field('خواننده', artist, setArtist)}
      {field('آلبوم', album, setAlbum)}
      <div className="flex gap-2">
        <button
          onClick={() => { setTitle(cleanName(title)); setArtist(cleanName(artist)); setAlbum(cleanName(album)); }}
          className="rounded-full bg-mint/15 px-3.5 py-2 text-xs font-bold text-mint"
        >
          پاک‌سازی فارسی (ی/ک، نیم‌فاصله)
        </button>
        <button
          onClick={() => { setTitle(t.rawTitle); setArtist(t.rawArtist); setAlbum(t.rawAlbum); }}
          className="rounded-full bg-white/8 px-3.5 py-2 text-xs font-bold text-white/70"
        >
          مقدار اصلی
        </button>
      </div>
      <p className="mt-4 text-xs leading-6 text-white/40">تغییرات داخل پایگاه‌داده‌ی برنامه ذخیره می‌شود و فایل موسیقی شما هیچ‌وقت دست‌کاری نمی‌شود. پیش از هر ذخیره، یک بکاپ گرفته می‌شود.</p>
    </Sheet>
  );
}

/* ---------- برش و تنظیم کاور ---------- */
export function CoverEditor({ id }: { id: string }) {
  const t = useLib((s) => s.byId.get(id));
  const inputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [applyAll, setApplyAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const BOX = Math.min(window.innerWidth - 40, 360);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);

  const minScale = nat.w ? BOX / Math.min(nat.w, nat.h) : 1;
  const clamp = (s: number, x: number, y: number) => {
    const ss = Math.max(minScale, s);
    return { s: ss, x: Math.min(0, Math.max(BOX - nat.w * ss, x)), y: Math.min(0, Math.max(BOX - nat.h * ss, y)) };
  };

  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const s = BOX / Math.min(w, h);
      setNat({ w, h });
      setZoom(1);
      setView({ s, x: (BOX - w * s) / 2, y: (BOX - h * s) / 2 });
    };
    img.src = src;
  }, [src, BOX]);

  if (!t) return null;

  const setZoomAt = (z: number, cx = BOX / 2, cy = BOX / 2) => {
    const zz = Math.min(5, Math.max(1, z));
    const ns = minScale * zz;
    const ix = (cx - view.x) / view.s;
    const iy = (cy - view.y) / view.s;
    setZoom(zz);
    setView(clamp(ns, cx - ix * ns, cy - iy * ns));
  };

  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const p = pts.current.get(e.pointerId);
    if (!p) return;
    const nx = { x: e.clientX, y: e.clientY };
    if (pts.current.size === 1) {
      setView((v) => clamp(v.s, v.x + nx.x - p.x, v.y + nx.y - p.y));
    } else if (pts.current.size === 2) {
      pts.current.set(e.pointerId, nx);
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) setZoomAt(zoom * (d / pinch.current));
      pinch.current = d;
    }
    pts.current.set(e.pointerId, nx);
  };
  const onUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    pinch.current = 0;
  };

  const pick = (f?: File) => {
    if (!f) return;
    setSrc(URL.createObjectURL(f));
  };

  const render = (px: number, q: number) => {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    const sw = BOX / view.s;
    g.drawImage(imgRef.current!, -view.x / view.s, -view.y / view.s, sw, sw, 0, 0, px, px);
    return c.toDataURL('image/jpeg', q);
  };

  const save = async () => {
    if (!imgRef.current || !nat.w) return;
    setBusy(true);
    try {
      const lib = useLib.getState();
      const big = render(isNative ? 640 : 420, isNative ? 0.9 : 0.8);
      const small = render(144, 0.8);
      let path = big;
      if (isNative) {
        const r = await Native.saveCover({ key: t.key, big: big.split(',')[1], small: small.split(',')[1] });
        path = r.path;
      }
      const targets: Track[] = applyAll
        ? lib.tracks.filter((x) => (t.album ? x.album === t.album && x.artist === t.artist : x.folder === t.folder))
        : [t];
      lib.makeBackup('تغییر کاور «' + t.title + '»');
      for (const x of targets) lib.setEdits(x.key, { cover: path });
      refresh(targets.map((x) => x.id));
      useUI.getState().close();
      useUI.getState().toast(targets.length > 1 ? `کاور روی ${targets.length} آهنگ اعمال شد` : 'کاور ذخیره شد');
    } catch (e) {
      console.error(e);
      useUI.getState().toast('ذخیره‌ی کاور ناموفق بود', 'err');
      setBusy(false);
    }
  };

  return (
    <Page title="ویرایش کاور" subtitle={t.title}>
      <div className="flex h-full flex-col items-center overflow-y-auto px-5 pb-8 pt-2">
        <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        {!src ? (
          <>
            <div className="my-4"><Cover track={t} size={BOX * 0.7} radius={28} big /></div>
            <button
              onClick={() => inputRef.current?.click()}
              className="flex w-full max-w-sm flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-white/15 bg-white/4 py-10 text-white/70 active:scale-[0.98] transition"
            >
              <ImagePlus size={34} />
              <span className="text-base font-bold">انتخاب تصویر از گالری</span>
              <span className="text-xs text-white/40">بعد از انتخاب، می‌توانید برش بزنید و جابه‌جا کنید</span>
            </button>
            {useLib.getState().edits[t.key]?.cover && (
              <Btn className="mt-4" onClick={() => { useLib.getState().setEdits(t.key, { cover: undefined }); refresh([t.id]); useUI.getState().close(); }}>
                <Trash2 size={18} /> حذف کاور سفارشی
              </Btn>
            )}
          </>
        ) : (
          <>
            <p className="mb-3 text-xs text-white/50">با انگشت جابه‌جا کنید و با دو انگشت (یا اسلایدر) بزرگ‌نمایی کنید</p>
            <div
              className="relative overflow-hidden rounded-[28px] bg-black ring-1 ring-white/15"
              style={{ width: BOX, height: BOX, touchAction: 'none' }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onWheel={(e) => setZoomAt(zoom * (e.deltaY < 0 ? 1.08 : 0.93))}
            >
              <img
                ref={imgRef}
                src={src}
                alt=""
                draggable={false}
                style={{ position: 'absolute', left: 0, top: 0, width: nat.w || 'auto', height: nat.h || 'auto', maxWidth: 'none', transformOrigin: '0 0', transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
              />
              <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.25) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.25) 1px,transparent 1px)', backgroundSize: `${BOX / 3}px ${BOX / 3}px` }} />
            </div>
            <div className="mt-5 flex w-full max-w-sm items-center gap-3">
              <ZoomIn size={20} className="text-white/50" />
              <input
                type="range"
                min={1}
                max={5}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoomAt(parseFloat(e.target.value))}
                className="nava-range flex-1"
                style={{ background: `linear-gradient(to right, #8f73ff ${((zoom - 1) / 4) * 100}%, rgba(255,255,255,.12) 0)` }}
              />
            </div>
            <label className="mt-5 flex w-full max-w-sm items-center justify-between gap-3 rounded-2xl bg-white/5 px-4 py-3 text-sm">
              <span>{t.album ? 'اعمال روی همه‌ی آهنگ‌های این آلبوم' : 'اعمال روی همه‌ی آهنگ‌های این پوشه'}</span>
              <Switch on={applyAll} onChange={setApplyAll} />
            </label>
            <div className="mt-5 grid w-full max-w-sm grid-cols-2 gap-3">
              <Btn onClick={() => inputRef.current?.click()}>تصویر دیگر</Btn>
              <Btn variant="primary" disabled={busy} onClick={save}><Check size={18} /> ذخیره‌ی کاور</Btn>
            </div>
          </>
        )}
      </div>
    </Page>
  );
}
