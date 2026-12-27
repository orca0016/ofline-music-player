import { ExploreMusic } from '../components/ExploreMusic';
import { MarqueeTitle } from '../components/MarqueeTitle';
import { AudioLines } from 'lucide-react';
import { useMemo } from 'react';
import { ChevronLeft, Play, Shuffle, Stethoscope, Loader2, Sparkles } from 'lucide-react';
import { Cover, SectionTitle } from '../components/ui';
import { useLib, displayArtist } from '../store/library';
import { usePlayer } from '../store/player';
import { useUI } from '../store/ui';
import { builtinTracks } from '../lib/lists';
import { fmtDuration, fmtNum, fmtSize, greeting, fmtTime } from '../lib/format';
import { useReport } from './Doctor';
import type { Track } from '../lib/types';

function HRow({ title, list, plays, onAll }: { title: string; list: Track[]; plays?: (t: Track) => number; onAll?: () => void }) {
  const play = usePlayer((s) => s.playList);
  if (!list.length) return null;
  return (
    <>
      <SectionTitle action={onAll && <button onClick={onAll} className="flex items-center text-xs font-bold text-white/55">همه <ChevronLeft size={15} /></button>}>{title}</SectionTitle>
      <div className="-mx-5 flex gap-3.5 overflow-x-auto px-5 pb-1">
        {list.map((t, i) => (
          <button key={t.id} onClick={() => void play(list, i)} className="w-[116px] shrink-0 text-start active:scale-95 transition">
            <div className="relative">
              <Cover track={t} size={116} radius={22} big />
              {plays && (
                <span className="absolute bottom-1.5 end-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-bold backdrop-blur">{fmtNum(plays(t))}×</span>
              )}
            </div>
            <MarqueeTitle text={t.title} className="mt-2 text-[13.5px] font-bold" />
            <div className="truncate text-xs text-white/45">{displayArtist(t)}</div>
          </button>
        ))}
      </div>
    </>
  );
}

function Ring({ value }: { value: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const col = value >= 80 ? '#2de2b0' : value >= 50 ? '#ffb547' : '#ff5c7a';
  return (
    <div className="relative h-[76px] w-[76px] shrink-0">
      <svg viewBox="0 0 76 76" className="-rotate-90">
        <circle cx="38" cy="38" r={r} stroke="rgba(255,255,255,.1)" strokeWidth="7" fill="none" />
        <circle cx="38" cy="38" r={r} stroke={col} strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} style={{ transition: 'stroke-dashoffset .8s' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-lg font-black">{fmtNum(value)}</div>
    </div>
  );
}

export default function Home() {
  const tracks = useLib((s) => s.tracks);
  const stats = useLib((s) => s.stats);
  const favs = useLib((s) => s.favs);
  const scanning = useLib((s) => s.scanning);
  const newIds = useLib((s) => s.newIds);
  const currentId = usePlayer((s) => s.currentId);
  const playing = usePlayer((s) => s.playing);
  const toggle = usePlayer((s) => s.toggle);
  const play = usePlayer((s) => s.playList);
  const byId = useLib((s) => s.byId);
  const cur = byId.get(currentId);
  const report = useReport();
  const setTab = useUI((s) => s.setTab);

  const most = useMemo(() => builtinTracks('most', tracks, stats, favs).slice(0, 10), [tracks, stats, favs]);
  const recent = useMemo(() => {
    const s = new Set(newIds);
    const a = tracks.slice().sort((x, y) => y.added - x.added).slice(0, 10);
    return a.sort((x, y) => Number(s.has(y.id)) - Number(s.has(x.id)));
  }, [tracks, newIds]);
  const totals = useMemo(() => ({ dur: tracks.reduce((n, t) => n + t.duration, 0), size: tracks.reduce((n, t) => n + t.size, 0) }), [tracks]);
  const issues = report.dupFiles + report.noCover.length + report.noTags.length + report.broken.length + report.persian.length;

  return (
    <div className="h-full overflow-y-auto px-5 pb-44 pt-5">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <p className="text-sm text-white/50">{greeting()} 👋</p>
          <h1 className="grad-text text-[28px] font-black leading-tight">نوا</h1>
        </div>
        {scanning && (
          <span className="flex items-center gap-2 rounded-full bg-white/8 px-3 py-1.5 text-xs font-semibold text-white/70"><Loader2 size={14} className="animate-spin" /> اسکن…</span>
        )}
      </div>

      {recent.length > 0 && <HRow title={newIds.length ? `تازه‌ها (${fmtNum(newIds.length)} جدید)` : 'تازه‌ها'}
        list={recent} onAll={() => useUI.getState().open('detail', { type: 'builtin', id: 'recent' })} />}

      <div className="google-frame mb-4"><button onClick={() => useUI.getState().open('finder')} className="google-frame-inner flex w-full items-center gap-3 px-4 py-3 text-start">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/20 text-accent"><AudioLines size={21} /></span>
        <span className="flex-1"><span className="block text-sm font-bold">تشخیص آهنگ</span><span className="text-xs text-white/50">ضبط محیط یا انتخاب فایل</span></span>
      </button></div>

      {cur ? (
        <div className="relative overflow-hidden rounded-[28px] p-4" style={{ background: 'linear-gradient(135deg, rgba(143,115,255,.35), rgba(255,77,157,.22))', border: '1px solid rgba(255,255,255,.1)' }}>
          <p className="mb-3 text-xs font-bold text-white/70">ادامه از همان‌جا که ماندید</p>
          <div className="flex items-center gap-4">
            <button onClick={() => useUI.getState().open('nowPlaying')}><Cover track={cur} size={84} radius={20} big /></button>
            <div className="min-w-0 flex-1">
              <MarqueeTitle text={cur.title} className="text-lg font-extrabold" />
              <div className="truncate text-sm text-white/65">{displayArtist(cur)}</div>
              <div className="mt-1 text-xs text-white/45">{fmtTime(cur.duration)}</div>
            </div>
            <button onClick={toggle} className="continue-play grid h-14 w-14 place-items-center rounded-full bg-white text-black active:scale-90 transition" aria-label="پخش">
              <Play size={24} fill="currentColor" className={playing ? 'hidden' : 'ms-[-2px]'} />
              {playing && <span className="flex gap-1"><i className="h-5 w-1.5 rounded bg-black" /><i className="h-5 w-1.5 rounded bg-black" /></span>}
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => tracks.length && void play(tracks, Math.floor(Math.random() * tracks.length), { shuffle: true })}
          className="btn-primary flex w-full items-center justify-between rounded-[28px] p-5 text-start text-white active:scale-[0.98] transition"
        >
          <span>
            <span className="block text-xl font-extrabold">پخش درهم همه‌ی آهنگ‌ها</span>
            <span className="mt-1 block text-sm text-white/80">{fmtNum(tracks.length)} آهنگ • {fmtDuration(totals.dur)}</span>
          </span>
          <Shuffle size={30} />
        </button>
      )}

      <ExploreMusic />

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {[
          [fmtNum(tracks.length), 'آهنگ'],
          [fmtDuration(totals.dur), 'زمان کل'],
          [fmtSize(totals.size), 'حجم'],
        ].map(([v, l]) => (
          <div key={l} className="card rounded-2xl px-3 py-3 text-center">
            <div className="truncate text-[15px] font-extrabold">{v}</div>
            <div className="text-[11px] text-white/45">{l}</div>
          </div>
        ))}
      </div>

      <button onClick={() => setTab('doctor')} className="card mt-4 flex w-full items-center gap-4 rounded-[26px] p-4 text-start active:scale-[0.98] transition">
        <Ring value={report.health} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[15px] font-extrabold"><Stethoscope size={17} className="text-mint" /> دکتر کتابخانه</div>
          <p className="mt-1 text-xs leading-6 text-white/55">
            {issues === 0 ? 'کتابخانه‌ات سالم و مرتب است ✨' : `${fmtNum(issues)} مورد برای رسیدگی پیدا شد؛ بزن تا یک‌جا درستشان کنیم.`}
          </p>
        </div>
        <ChevronLeft className="text-white/40" />
      </button>

      <HRow title="پرپخش‌ترین‌ها" list={most} plays={(t) => stats[t.key]?.plays || 0} onAll={() => useUI.getState().open('detail', { type: 'builtin', id: 'most' })} />

      {most.length === 0 && (
        <div className="card mt-6 flex items-start gap-3 rounded-2xl p-4 text-sm leading-7 text-white/55">
          <Sparkles size={20} className="mt-1 shrink-0 text-amber" />
          هر آهنگی که بیش از ۳۰ ثانیه گوش بدهید شمرده می‌شود و اینجا در «پرپخش‌ترین‌ها» دیده خواهد شد.
        </div>
      )}
    </div>
  );
}
