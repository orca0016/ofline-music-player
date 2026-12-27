import { PlaylistBadge } from '../lib/playlistAppearance';
import { MarqueeTitle } from './MarqueeTitle';
import { useState } from 'react';
import {
  Bluetooth, Cable, Check, Heart, Info, ListEnd, ListPlus, ListStart, Moon, Pencil, Plus, RotateCcw, Speaker, Tv, Trash2, X, Headphones, Usb, Volume2,
} from 'lucide-react';
import { Btn, Cover, Row, Sheet, Switch, VList } from './ui';
import { useLib, displayArtist } from '../store/library';
import { usePlayer } from '../store/player';
import { useUI } from '../store/ui';
import { engine } from '../lib/engine';
import { fmtAgo, fmtNum, fmtSize, fmtTime, toFa } from '../lib/format';
import type { OutputDevice, Track } from '../lib/types';
import { useEffect } from 'react';

/* ---------- منوی آهنگ ---------- */
export function TrackMenu({ id }: { id: string }) {
  const t = useLib((s) => s.byId.get(id));
  const fav = useLib((s) => (t ? s.favs.includes(t.key) : false));
  const plays = useLib((s) => (t ? s.stats[t.key]?.plays || 0 : 0));
  const ui = useUI.getState();
  if (!t) return null;
  const p = usePlayer.getState();
  return (
    <Sheet>
      <div className="mb-3 flex items-center gap-3 rounded-2xl bg-white/5 p-3">
        <Cover track={t} size={56} radius={16} />
        <div className="min-w-0 flex-1">
          <MarqueeTitle text={t.title} className="text-base font-bold" />
          <div className="truncate text-sm text-white/55">{displayArtist(t)}</div>
        </div>
      </div>
      <Row icon={<ListStart size={20} />} title="پخش بعدی" onClick={() => { p.playNext(t); ui.close(); ui.toast('بعد از آهنگ جاری پخش می‌شود'); }} />
      <Row icon={<ListEnd size={20} />} title="افزودن به صف پخش" onClick={() => { p.enqueue(t); ui.close(); ui.toast('به صف اضافه شد'); }} />
      <Row icon={<ListPlus size={20} />} title="افزودن به پلی‌لیست" onClick={() => ui.replace('addToPlaylist', { ids: [t.id] })} />
      <Row
        icon={<Heart size={20} className={fav ? 'text-accent2' : ''} fill={fav ? 'currentColor' : 'none'} />}
        title={fav ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}
        onClick={() => { useLib.getState().toggleFav(t.key); ui.close(); }}
      />
      <Row icon={<Pencil size={20} />} title="ویرایش اطلاعات و کاور" onClick={() => ui.replace('trackEdit', { id: t.id })} />
      <Row icon={<Info size={20} />} title="اطلاعات فایل" onClick={() => ui.replace('trackInfo', { id: t.id })} />
      {plays > 0 && (
        <Row icon={<RotateCcw size={20} />} title={`ریست تعداد پخش (${fmtNum(plays)} بار)`} onClick={() => { useLib.getState().resetStats(t.key); ui.close(); ui.toast('تعداد پخش صفر شد'); }} />
      )}
      <Row danger icon={<Trash2 size={20} />} title="حذف از گوشی" desc="فایل برای همیشه پاک می‌شود" onClick={() => ui.replace('confirmDelete', { ids: [t.id] })} />
    </Sheet>
  );
}

export function TrackInfo({ id }: { id: string }) {
  const t = useLib((s) => s.byId.get(id));
  const st = useLib((s) => (t ? s.stats[t.key] : undefined));
  if (!t) return null;
  const rows: [string, string][] = [
    ['نام فایل', t.fileName],
    ['پوشه', t.folder || '—'],
    ['مدت', fmtTime(t.duration)],
    ['حجم', fmtSize(t.size)],
    ['آلبوم', t.album || '—'],
    ['ژانر', t.genre || '—'],
    ['سال', t.year ? toFa(t.year) : '—'],
    ['تعداد پخش', fmtNum(st?.plays || 0)],
    ['آخرین پخش', st?.last ? fmtAgo(st.last) : 'هرگز'],
    ['تاریخ افزوده‌شدن', fmtAgo(t.added * 1000)],
  ];
  return (
    <Sheet title="اطلاعات فایل">
      <div className="divide-y divide-white/6 rounded-2xl bg-white/4 px-4">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-4 py-3 text-sm">
            <span className="shrink-0 text-white/50">{k}</span>
            <span dir="auto" className="min-w-0 break-words text-start font-medium">{v}</span>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/* ---------- حذف مطمئن ---------- */
export function ConfirmDelete({ ids }: { ids: string[] }) {
  const byId = useLib((s) => s.byId);
  const tracks = ids.map((i) => byId.get(i)).filter(Boolean) as Track[];
  const [sure, setSure] = useState(tracks.length < 2);
  const [busy, setBusy] = useState(false);
  const web = engine.kind === 'web';
  const run = async () => {
    setBusy(true);
    const ui = useUI.getState();
    await usePlayer.getState().purge(ids);
    const done = await useLib.getState().deleteTracks(ids);
    ui.close();
    if (done.length) ui.toast(`${fmtNum(done.length)} فایل حذف شد`);
    else ui.toast('حذف انجام نشد', 'warn');
  };
  return (
    <Sheet title="حذف دائمی از گوشی">
      <div className="mb-4 flex gap-3 rounded-2xl border border-red-500/25 bg-red-500/10 p-4">
        <Trash2 className="mt-0.5 shrink-0 text-red-400" size={22} />
        <p className="text-sm leading-7 text-red-100/90">
          {tracks.length === 1 ? 'این آهنگ' : `${fmtNum(tracks.length)} آهنگ`} برای همیشه از حافظه‌ی گوشی پاک می‌شود و قابل بازگشت نیست.
          {web ? ' (در نسخه‌ی مرورگر فقط از فهرست برنامه حذف می‌شود.)' : ' اندروید یک بار هم برای تأیید نهایی از شما می‌پرسد.'}
        </p>
      </div>
      <ul className="mb-4 space-y-1.5">
        {tracks.slice(0, 4).map((t) => (
          <li key={t.id} className="flex items-center gap-3 rounded-xl bg-white/5 p-2">
            <Cover track={t} size={36} radius={10} />
            <div className="min-w-0 flex-1 text-sm">
              <MarqueeTitle text={t.title} className="font-semibold" />
              <div dir="auto" className="truncate text-xs text-white/45 text-start">{t.folder}{t.fileName}</div>
            </div>
          </li>
        ))}
        {tracks.length > 4 && <li className="px-2 text-xs text-white/50">و {fmtNum(tracks.length - 4)} آهنگ دیگر…</li>}
      </ul>
      {tracks.length > 1 && (
        <label className="mb-4 flex items-center gap-3 text-sm">
          <Switch on={sure} onChange={setSure} />
          مطمئنم که می‌خواهم همه‌ی این فایل‌ها پاک شوند
        </label>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Btn onClick={() => useUI.getState().close()}>انصراف</Btn>
        <Btn variant="danger" disabled={!sure || busy || !tracks.length} onClick={run}>
          <Trash2 size={18} /> حذف برای همیشه
        </Btn>
      </div>
    </Sheet>
  );
}

/* ---------- افزودن به پلی‌لیست ---------- */
export function AddToPlaylist({ ids }: { ids: string[] }) {
  const playlists = useLib((s) => s.playlists);
  const [name, setName] = useState('');
  const keysOf = () => ids.map((i) => useLib.getState().byId.get(i)?.key).filter(Boolean) as string[];
  const ui = useUI.getState();
  return (
    <Sheet title="افزودن به پلی‌لیست">
      <div className="mb-3 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="نام پلی‌لیست جدید…"
          className="min-w-0 flex-1 rounded-2xl bg-white/7 px-4 py-3 text-[15px] outline-none placeholder:text-white/35 focus:ring-2 focus:ring-accent/60"
        />
        <Btn
          variant="primary"
          disabled={!name.trim()}
          onClick={() => {
            useLib.getState().addPlaylist(name.trim(), keysOf());
            ui.close();
            ui.toast('پلی‌لیست ساخته شد');
          }}
        >
          <Plus size={18} />
        </Btn>
      </div>
      {playlists.length === 0 && <p className="py-6 text-center text-sm text-white/45">هنوز پلی‌لیستی ندارید</p>}
      {playlists.map((p) => {
        const keys = [...new Set(keysOf())];
        const present = keys.filter(k => p.keys.includes(k));
        const complete = keys.length > 0 && present.length === keys.length;
        return <div key={p.id} className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <Row
              icon={<PlaylistBadge color={p.color} icon={p.icon} />}
              title={p.name}
              desc={fmtNum(p.keys.length) + ' آهنگ' + (complete ? ' · از قبل موجود' : present.length ? ' · بخشی موجود است' : '')}
              right={present.length > 0 ? <Check size={19} className="shrink-0 text-mint" /> : undefined}
              onClick={() => {
                if (complete) { ui.toast('از قبل در این پلی‌لیست است', 'warn'); return; }
                useLib.getState().addToPlaylist(p.id, keys);
                ui.close();
                ui.toast('به «' + p.name + '» اضافه شد');
              }}
            />
          </div>
          {present.length > 0 && <button aria-label={'حذف آهنگ از ' + p.name}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-red-400 bg-red-500/10"
            onClick={() => {
              const lib = useLib.getState();
              for (const key of present) lib.removeFromPlaylist(p.id, key);
              ui.toast('از «' + p.name + '» حذف شد');
            }}><Trash2 size={18} /></button>}
        </div>;
      })}
    </Sheet>
  );
}

/* ---------- سرعت ---------- */
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
export function SpeedSheet() {
  const speed = usePlayer((s) => s.speed);
  const set = usePlayer((s) => s.setSpeed);
  const fmt = (v: number) => toFa(v.toFixed(2).replace(/0$/, '').replace(/\.0$/, '')).replace('.', '٫');
  return (
    <Sheet title="سرعت پخش">
      <div className="mb-5 text-center">
        <div className="grad-text text-6xl font-black tabular-nums">{fmt(speed)}<span className="text-3xl">×</span></div>
        <p className="mt-1 text-xs text-white/45">بدون تغییر در زیر و بمی صدا</p>
      </div>
      <input
        type="range"
        min={0.5}
        max={3}
        step={0.05}
        value={speed}
        onChange={(e) => set(parseFloat(e.target.value))}
        className="nava-range w-full"
        style={{ background: `linear-gradient(to right, #8f73ff ${((speed - 0.5) / 2.5) * 100}%, rgba(255,255,255,.12) 0)` }}
      />
      <div className="mt-6 grid grid-cols-3 gap-2.5">
        {SPEEDS.map((v) => (
          <button
            key={v}
            onClick={() => set(v)}
            className={`rounded-2xl py-3 text-[15px] font-bold transition active:scale-95 ${Math.abs(speed - v) < 0.01 ? 'btn-primary text-white' : 'bg-white/7 text-white/80'}`}
          >
            {fmt(v)}×
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/* ---------- تایمر خواب ---------- */
export function SleepSheet() {
  const sleepAt = usePlayer((s) => s.sleepAt);
  const sleepEnd = usePlayer((s) => s.sleepEnd);
  const set = usePlayer((s) => s.setSleep);
  const ui = useUI.getState();
  const go = (m: number, e: boolean, msg: string) => {
    void set(m, e);
    ui.close();
    ui.toast(msg);
  };
  return (
    <Sheet title="تایمر خواب">
      <div className="grid grid-cols-3 gap-2.5">
        {[5, 10, 15, 30, 45, 60, 90, 120].map((m) => (
          <button key={m} onClick={() => go(m, false, `پخش بعد از ${fmtNum(m)} دقیقه متوقف می‌شود`)} className="rounded-2xl bg-white/7 py-4 text-[15px] font-bold active:scale-95 transition">
            {fmtNum(m)} <span className="text-xs font-medium text-white/50">دقیقه</span>
          </button>
        ))}
        <button onClick={() => go(0, true, 'بعد از این آهنگ متوقف می‌شود')} className="col-span-1 flex flex-col items-center gap-1 rounded-2xl bg-white/7 py-3 text-[13px] font-bold active:scale-95 transition">
          <Moon size={18} /> پایان آهنگ
        </button>
      </div>
      {(sleepAt > 0 || sleepEnd) && (
        <Btn className="mt-4 w-full" onClick={() => go(0, false, 'تایمر لغو شد')}>
          <X size={18} /> لغو تایمر
        </Btn>
      )}
      <p className="mt-4 text-xs leading-6 text-white/40">تایمر داخل سرویس پخش اجرا می‌شود؛ حتی اگر صفحه خاموش باشد، صدا به نرمی کم می‌شود و پخش متوقف می‌گردد.</p>
    </Sheet>
  );
}

/* ---------- خروجی صدا ---------- */
const kindIcon = (k: OutputDevice['kind']) =>
  k === 'bluetooth' ? <Bluetooth size={20} /> : k === 'wired' ? <Headphones size={20} /> : k === 'usb' ? <Usb size={20} /> : k === 'hdmi' ? <Tv size={20} /> : k === 'speaker' ? <Speaker size={20} /> : <Cable size={20} />;

export function OutputSheet() {
  const [devs, setDevs] = useState<OutputDevice[]>([]);
  const [sel, setSel] = useState<number>(-1);
  const noisy = useLib((s) => s.settings.pauseOnNoisy);
  const load = () => engine.getOutputs().then(setDevs).catch(() => {});
  useEffect(() => {
    void load();
    return engine.onOutputs(() => void load());
  }, []);
  return (
    <Sheet title="پخش از کجا؟">
      <Row
        icon={<Volume2 size={20} />}
        title="خودکار (انتخاب سیستم)"
        desc="هر دستگاهی که وصل شود، اندروید خودش انتخاب می‌کند"
        onClick={() => { setSel(-1); void engine.setOutput(-1); }}
        right={sel === -1 ? <Check className="text-accent" size={20} /> : undefined}
      />
      {devs.map((d) => (
        <Row
          key={d.id}
          icon={kindIcon(d.kind)}
          title={d.name}
          desc={d.active ? 'در حال استفاده' : 'متصل'}
          onClick={() => { setSel(d.id); void engine.setOutput(d.id); useUI.getState().toast(`خروجی: ${d.name}`); }}
          right={sel === d.id ? <Check className="text-accent" size={20} /> : undefined}
        />
      ))}
      <div className="my-3 h-px bg-white/7" />
      <Row
        icon={<Headphones size={20} />}
        title="توقف هنگام جدا شدن هدفون"
        desc="با کشیدن هدفون یا قطع بلوتوث، پخش خودکار متوقف می‌شود"
        right={<Switch on={noisy} onChange={(v) => { useLib.getState().updateSettings({ pauseOnNoisy: v }); void engine.setNoisy(v); }} />}
      />
    </Sheet>
  );
}

/* ---------- صف پخش ---------- */
export function QueueSheet() {
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const byId = useLib((s) => s.byId);
  const items = queue.map((id, i) => ({ id, i })).filter((x) => byId.has(x.id));
  return (
    <Sheet title={`صف پخش (${fmtNum(queue.length)})`} tall>
      <div className="-mx-5 -mt-2 h-full">
        <VList
          items={items}
          rowH={60}
          bottomPad={20}
          render={({ id, i }) => {
            const t = byId.get(id)!;
            const active = i === index;
            return (
              <div className={`flex h-14 items-center rounded-2xl ${active ? 'bg-white/7' : ''}`}>
                <button onClick={() => usePlayer.getState().skipTo(i)} className="flex min-w-0 flex-1 items-center gap-3 px-2 text-start">
                  <Cover track={t} size={42} radius={12} />
                  <div className="min-w-0 flex-1">
                    <MarqueeTitle text={t.title} className={`text-sm font-semibold ${active ? 'text-accent' : ''}`} />
                    <div className="truncate text-xs text-white/45">{displayArtist(t)}{active && playing ? ' • در حال پخش' : ''}</div>
                  </div>
                </button>
                {!active && (
                  <button onClick={() => usePlayer.getState().removeAt(i)} className="grid h-10 w-10 place-items-center text-white/35" aria-label="حذف از صف">
                    <X size={18} />
                  </button>
                )}
              </div>
            );
          }}
        />
      </div>
    </Sheet>
  );
}
