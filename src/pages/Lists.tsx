import { useMemo } from 'react';
import { Clock, FolderTree, Headphones, Heart, ImageOff, ListMusic, Plus, Sparkles, TrendingUp, Wand2, EyeOff, Sliders } from 'lucide-react';
import { SectionTitle } from '../components/ui';
import { useLib } from '../store/library';
import { useUI } from '../store/ui';
import { BUILTINS, builtinTracks } from '../lib/lists';
import { fmtNum } from '../lib/format';

const ICONS: Record<string, React.ReactNode> = {
  most: <TrendingUp size={22} />,
  fav: <Heart size={22} />,
  recent: <Sparkles size={22} />,
  stale: <Clock size={22} />,
  never: <EyeOff size={22} />,
  long: <Headphones size={22} />,
  nocover: <ImageOff size={22} />,
};

export default function Lists() {
  const tracks = useLib((s) => s.tracks);
  const stats = useLib((s) => s.stats);
  const favs = useLib((s) => s.favs);
  const playlists = useLib((s) => s.playlists);
  const smart = useLib((s) => s.smart);
  const ui = useUI.getState();

  const counts = useMemo(() => Object.fromEntries(BUILTINS.map((b) => [b.id, builtinTracks(b.id, tracks, stats, favs).length])), [tracks, stats, favs]);
  const byKey = useMemo(() => new Set(tracks.map((t) => t.key)), [tracks]);

  return (
    <div className="h-full overflow-y-auto px-5 pb-44 pt-4">
      <h1 className="text-[26px] font-black">لیست‌ها</h1>
      <p className="text-xs text-white/45">پلی‌لیست‌های زنده، شخصی و خودکار</p>

      <SectionTitle>لیست‌های هوشمند</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        {BUILTINS.map((b) => (
          <button
            key={b.id}
            onClick={() => ui.open('detail', { type: 'builtin', id: b.id })}
            className="relative overflow-hidden rounded-3xl p-4 text-start active:scale-[0.97] transition"
            style={{ background: `linear-gradient(145deg, hsl(${b.hue} 60% 30% / .85), hsl(${(b.hue + 40) % 360} 55% 14% / .9))`, border: '1px solid rgba(255,255,255,.08)' }}
          >
            <div className="mb-6 grid h-10 w-10 place-items-center rounded-2xl bg-white/15">{ICONS[b.id]}</div>
            <div className="text-[15px] font-extrabold leading-6">{b.name}</div>
            <div className="mt-0.5 line-clamp-1 text-[11px] text-white/60">{fmtNum(counts[b.id])} آهنگ</div>
          </button>
        ))}
        <button
          onClick={() => ui.open('smartEditor', {})}
          className="grid place-items-center rounded-3xl border border-dashed border-white/15 p-4 text-white/60 active:scale-[0.97] transition"
        >
          <span className="flex flex-col items-center gap-2 text-sm font-bold"><Sliders size={22} /> قاعده‌ی جدید</span>
        </button>
      </div>

      {smart.length > 0 && (
        <>
          <SectionTitle>قاعده‌های من</SectionTitle>
          <div className="space-y-2">
            {smart.map((s) => (
              <button key={s.id} onClick={() => ui.open('detail', { type: 'smart', id: s.id })} className="card flex w-full items-center gap-3 rounded-2xl p-3.5 text-start active:scale-[0.99] transition">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent/20 text-accent"><Wand2 size={20} /></span>
                <span className="font-bold">{s.name}</span>
              </button>
            ))}
          </div>
        </>
      )}

      <SectionTitle
        action={
          <div className="flex gap-2">
            <button onClick={() => ui.open('autoPlaylist')} className="flex items-center gap-1.5 rounded-full bg-white/8 px-3 py-1.5 text-xs font-bold"><FolderTree size={14} /> ساخت خودکار</button>
            <button onClick={() => ui.open('newPlaylist')} className="grid h-8 w-8 place-items-center rounded-full bg-accent text-white" aria-label="پلی‌لیست جدید"><Plus size={17} /></button>
          </div>
        }
      >
        پلی‌لیست‌های من
      </SectionTitle>
      {playlists.length === 0 ? (
        <div className="card rounded-3xl p-6 text-center text-sm leading-7 text-white/50">
          <ListMusic className="mx-auto mb-2 text-white/40" size={28} />
          هنوز پلی‌لیستی نساخته‌اید. می‌توانید دستی بسازید یا از روی پوشه‌ها، خواننده‌ها، سال و ژانر خودکار تولید کنید.
        </div>
      ) : (
        <div className="space-y-2">
          {playlists.map((p) => (
            <button key={p.id} onClick={() => ui.open('detail', { type: 'playlist', id: p.id })} className="card flex w-full items-center gap-3 rounded-2xl p-3.5 text-start active:scale-[0.99] transition">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/8 text-white/80"><ListMusic size={20} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{p.name}</span>
                <span className="text-xs text-white/45">{fmtNum(p.keys.filter((k) => byKey.has(k)).length)} آهنگ{p.auto ? ' • خودکار' : ''}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
