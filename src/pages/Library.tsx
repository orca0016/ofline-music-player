import { useDeferredValue, useMemo, useState } from 'react';
import { ArrowDownUp, Disc3, FolderOpen, Music2, Search, User, X, Plus, FolderPlus } from 'lucide-react';
import { Chip, Cover, Empty, VList } from '../components/ui';
import { TrackList } from '../components/Track';
import { useLib } from '../store/library';
import { useUI } from '../store/ui';
import { collator, fmtNum } from '../lib/format';
import { groupBy, type Group } from '../lib/lists';
import { normKey } from '../lib/persian';
import { useRef } from 'react';
import { engine } from '../lib/engine';

type Seg = 'songs' | 'artists' | 'albums' | 'folders';
type Sort = 'title' | 'new' | 'plays' | 'artist' | 'duration';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'title', label: 'عنوان' },
  { id: 'artist', label: 'خواننده' },
  { id: 'new', label: 'تازه‌ترین' },
  { id: 'plays', label: 'پرپخش' },
  { id: 'duration', label: 'مدت' },
];

export default function Library() {
  const tracks = useLib((s) => s.tracks);
  const stats = useLib((s) => s.stats);
  const newIds = useLib((s) => s.newIds);
  const demo = useLib((s) => s.demoMode);
  const [seg, setSeg] = useState<Seg>('songs');
  const [sort, setSort] = useState<Sort>('title');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const newSet = useMemo(() => new Set(newIds), [newIds]);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const k = normKey(dq);
    return k ? tracks.filter((t) => t.search.includes(k)) : tracks;
  }, [tracks, dq]);

  const sorted = useMemo(() => {
    const a = filtered.slice();
    switch (sort) {
      case 'new': return a.sort((x, y) => y.added - x.added);
      case 'plays': return a.sort((x, y) => (stats[y.key]?.plays || 0) - (stats[x.key]?.plays || 0));
      case 'duration': return a.sort((x, y) => y.duration - x.duration);
      case 'artist': return a.sort((x, y) => collator.compare(x.artist || '~', y.artist || '~') || collator.compare(x.title, y.title));
      default: return a.sort((x, y) => collator.compare(x.title, y.title));
    }
  }, [filtered, sort, stats]);

  const groups = useMemo<Group[]>(() => {
    if (seg === 'songs') return [];
    const g = groupBy(filtered, seg === 'artists' ? 'artist' : seg === 'albums' ? 'album' : 'folder');
    return g.sort((a, b) => collator.compare(a.name, b.name));
  }, [filtered, seg]);

  const isWeb = engine.kind === 'web';

  const header = (
    <div className="pb-2 pt-1">
      {seg === 'songs' && (
        <div className="-mx-3 flex gap-2 overflow-x-auto px-4 pb-3 pt-1">
          <span className="grid shrink-0 place-items-center text-white/40"><ArrowDownUp size={16} /></span>
          {SORTS.map((s) => (
            <Chip key={s.id} active={sort === s.id} onClick={() => setSort(s.id)}>{s.label}</Chip>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-2 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[26px] font-black">کتابخانه</h1>
            <p className="text-xs text-white/45">{fmtNum(tracks.length)} آهنگ{demo ? ' • نسخه نمایشی' : ''}</p>
          </div>
          {isWeb && (
            <>
              <input ref={fileRef} type="file" multiple accept="audio/*" hidden onChange={(e) => void useLib.getState().addWebFiles([...(e.target.files || [])])} />
              <button onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 rounded-full bg-white/9 px-4 py-2 text-sm font-bold"><Plus size={16} /> افزودن آهنگ</button>
            </>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-white/7 px-4 py-3 focus-within:ring-2 focus-within:ring-accent/60">
          <Search size={18} className="text-white/45" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جست‌وجو در آهنگ، خواننده، آلبوم…"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-white/35"
          />
          {q && (
            <button onClick={() => setQ('')} aria-label="پاک کردن"><X size={18} className="text-white/50" /></button>
          )}
        </div>
        <div className="mt-3 grid grid-cols-4 rounded-2xl bg-white/6 p-1">
          {([['songs', 'آهنگ‌ها', Music2], ['artists', 'خواننده‌ها', User], ['albums', 'آلبوم‌ها', Disc3], ['folders', 'پوشه‌ها', FolderOpen]] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setSeg(id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[12.5px] font-bold transition ${seg === id ? 'bg-white text-black' : 'text-white/60'}`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {seg === 'songs' ? (
          <TrackList
            tracks={sorted}
            header={header}
            newIds={newSet}
            plays={sort === 'plays' ? (t) => stats[t.key]?.plays || 0 : undefined}
            empty={<Empty icon={<Music2 size={34} />} title="آهنگی پیدا نشد" desc={q ? 'عبارت دیگری را جست‌وجو کنید' : 'پوشه‌های موسیقی را از تنظیمات بررسی کنید'} />}
          />
        ) : (
          <VList
            items={groups}
            rowH={72}
            empty={<Empty icon={<FolderPlus size={34} />} title="موردی نیست" />}
            render={(g) => (
              <button
                onClick={() =>
                  useUI.getState().open('detail', seg === 'artists' ? { type: 'artist', name: g.name === 'خواننده ناشناس' ? '' : g.name } : seg === 'albums' ? { type: 'album', name: g.name === 'بدون آلبوم' ? '' : g.name, artist: g.sub || '' } : { type: 'folder', path: g.key })
                }
                className="flex h-[68px] w-full items-center gap-3.5 rounded-2xl px-2 text-start active:bg-white/5"
              >
                <Cover track={g.tracks[0]} size={52} radius={seg === 'artists' ? 26 : 14} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-bold">{g.name}</div>
                  <div className="truncate text-xs text-white/45">{g.sub ? g.sub + ' • ' : ''}{fmtNum(g.tracks.length)} آهنگ</div>
                </div>
              </button>
            )}
          />
        )}
      </div>
    </div>
  );
}
