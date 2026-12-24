import { PlaylistAppearancePicker } from '../lib/playlistAppearance';
import { MarqueeTitle } from '../components/MarqueeTitle';
import { useMemo, useState } from 'react';
import { Pencil, Play, Shuffle, Trash2, X, Check, Plus } from 'lucide-react';
import { Btn, Chip, Cover, Page, Sheet, Switch, VList } from '../components/ui';
import { TrackList } from '../components/Track';
import { useLib } from '../store/library';
import { usePlayer } from '../store/player';
import { useUI } from '../store/ui';
import { BUILTINS, builtinTracks, groupBy } from '../lib/lists';
import { matchRules } from '../lib/doctor';
import { fmtDuration, fmtNum, collator } from '../lib/format';
import { engine } from '../lib/engine';
import { Native } from '../lib/plugin';
import type { SmartRules, Track } from '../lib/types';

interface DetailProps {
  type: 'artist' | 'album' | 'folder' | 'playlist' | 'smart' | 'builtin';
  name?: string;
  artist?: string;
  path?: string;
  id?: string;
}

export function useDetailTracks(p: DetailProps) {
  const tracks = useLib((s) => s.tracks);
  const stats = useLib((s) => s.stats);
  const favs = useLib((s) => s.favs);
  const playlists = useLib((s) => s.playlists);
  const smart = useLib((s) => s.smart);
  return useMemo(() => {
    let title = '';
    let list: Track[] = [];
    let kind = '';
    switch (p.type) {
      case 'artist':
        title = p.name || 'خواننده ناشناس';
        list = tracks.filter((t) => t.artist === (p.name || '')).sort((a, b) => collator.compare(a.album, b.album) || collator.compare(a.title, b.title));
        break;
      case 'album':
        title = p.name || 'بدون آلبوم';
        list = tracks.filter((t) => t.album === (p.name || '') && t.artist === (p.artist || ''));
        break;
      case 'folder':
        title = (p.path || '').split('/').filter(Boolean).pop() || 'ریشه';
        list = tracks.filter((t) => t.folder === p.path).sort((a, b) => collator.compare(a.fileName, b.fileName));
        break;
      case 'playlist': {
        const pl = playlists.find((x) => x.id === p.id);
        title = pl?.name || '';
        kind = 'playlist';
        const by = new Map(tracks.map((t) => [t.key, t]));
        list = (pl?.keys || []).map((k) => by.get(k)).filter(Boolean) as Track[];
        break;
      }
      case 'smart': {
        const sp = smart.find((x) => x.id === p.id);
        title = sp?.name || '';
        kind = 'smart';
        const fs = new Set(favs);
        list = sp ? tracks.filter((t) => matchRules(t, sp.rules, stats[t.key], fs.has(t.key))) : [];
        break;
      }
      case 'builtin':
        title = BUILTINS.find((b) => b.id === p.id)?.name || '';
        kind = 'builtin';
        list = builtinTracks(p.id!, tracks, stats, favs);
        break;
    }
    return { title, list, kind };
  }, [p.type, p.name, p.artist, p.path, p.id, tracks, stats, favs, playlists, smart]);
}

export function Detail(p: DetailProps) {
  const { title, list, kind } = useDetailTracks(p);
  const stats = useLib((s) => s.stats);
  const play = usePlayer((s) => s.playList);
  const [edit, setEdit] = useState(false);
  const total = useMemo(() => list.reduce((n, t) => n + t.duration, 0), [list]);
  const ui = useUI.getState();
  const isMost = p.type === 'builtin' && p.id === 'most';

  const actions =
    kind === 'playlist' ? (
      <button onClick={() => ui.open('playlistMenu', { id: p.id })} className="grid h-10 w-10 place-items-center rounded-full bg-white/7" aria-label="ویرایش">
        <Pencil size={18} />
      </button>
    ) : kind === 'smart' ? (
      <button onClick={() => ui.open('smartEditor', { id: p.id })} className="grid h-10 w-10 place-items-center rounded-full bg-white/7" aria-label="ویرایش قاعده">
        <Pencil size={18} />
      </button>
    ) : null;

  const header = (
    <div className="pb-3 pt-1">
      <div className="mb-4 flex gap-3">
        <Btn variant="primary" className="flex-1" onClick={() => void play(list, 0, { shuffle: false })} disabled={!list.length}>
          <Play size={18} fill="currentColor" /> پخش همه
        </Btn>
        <Btn className="flex-1" onClick={() => void play(list, Math.floor(Math.random() * list.length), { shuffle: true })} disabled={!list.length}>
          <Shuffle size={18} /> درهم
        </Btn>
        {kind === 'playlist' && list.length > 0 && (
          <Btn onClick={() => setEdit(!edit)}>{edit ? <Check size={18} /> : <Trash2 size={18} />}</Btn>
        )}
      </div>
      {isMost && list.length > 0 && (
        <Btn className="mb-3 w-full !py-2 text-sm" onClick={() => { useLib.getState().resetStats(); ui.toast('همه‌ی شمارنده‌ها صفر شد'); }}>
          ریست همه‌ی شمارنده‌ها
        </Btn>
      )}
    </div>
  );

  return (
    <Page title={title} subtitle={`${fmtNum(list.length)} آهنگ • ${fmtDuration(total)}`} actions={actions}>
      {edit && p.type === 'playlist' ? (
        <VList
          items={list}
          rowH={62}
          header={header}
          render={(t) => (
            <div className="flex h-[58px] items-center gap-3 px-2">
              <Cover track={t} size={44} radius={12} />
              <MarqueeTitle text={t.title} className="flex-1 text-sm font-semibold" />
              <button onClick={() => useLib.getState().removeFromPlaylist(p.id!, t.key)} className="grid h-10 w-10 place-items-center rounded-full bg-red-500/15 text-red-400" aria-label="حذف از پلی‌لیست">
                <X size={18} />
              </button>
            </div>
          )}
        />
      ) : (
        <TrackList
          tracks={list}
          header={header}
          ranked={isMost}
          plays={isMost ? (t) => stats[t.key]?.plays || 0 : undefined}
          empty={<p className="py-14 text-center text-sm text-white/45">اینجا هنوز چیزی نیست</p>}
        />
      )}
    </Page>
  );
}

/* ---------- منوی پلی‌لیست ---------- */
export function PlaylistMenu({ id }: { id: string }) {
  const pl = useLib((s) => s.playlists.find((x) => x.id === id));
  const [name, setName] = useState(pl?.name || '');
  const [appearance, setAppearance] = useState<{ color?: string; icon?: string }>({ color: pl?.color, icon: pl?.icon });
  if (!pl) return null;
  const ui = useUI.getState();
  return (
    <Sheet title="ویرایش پلی‌لیست">
      <input value={name} onChange={(e) => setName(e.target.value)} className="mb-3 w-full rounded-2xl bg-white/7 px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-accent/60" />
      <PlaylistAppearancePicker value={appearance} onChange={setAppearance} />
      <div className="grid grid-cols-2 gap-3">
        <Btn variant="primary" onClick={() => { useLib.getState().renamePlaylist(id, name.trim() || pl.name); useLib.getState().updatePlaylistAppearance(id, appearance); ui.close(); }}>ذخیره</Btn>
        <Btn onClick={() => void exportM3U(pl.name, pl.keys)}>خروجی M3U</Btn>
        <Btn variant="danger" className="col-span-2" onClick={() => { useLib.getState().deletePlaylist(id); ui.close(2); ui.toast('پلی‌لیست حذف شد'); }}>
          <Trash2 size={17} /> حذف پلی‌لیست
        </Btn>
      </div>
    </Sheet>
  );
}

export async function exportM3U(name: string, keys: string[]) {
  const by = useLib.getState().byKey;
  const lines = ['#EXTM3U', `#PLAYLIST:${name}`];
  for (const k of keys) {
    const t = by.get(k);
    if (!t) continue;
    lines.push(`#EXTINF:${Math.round(t.duration)},${t.artist ? t.artist + ' - ' : ''}${t.title}`);
    lines.push(`${t.folder}${t.fileName}`);
  }
  await saveText(`${name.replace(/[\\/:*?"<>|]/g, '_')}.m3u8`, lines.join('\n'));
}

export async function saveText(fileName: string, text: string) {
  const ui = useUI.getState();
  if (engine.kind === 'native') {
    try {
      const r = await Native.exportText({ fileName, text });
      ui.toast(`ذخیره شد: ${r.path}`);
    } catch {
      ui.toast('ذخیره‌ی فایل ناموفق بود', 'err');
    }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = fileName;
    a.click();
  }
}

/* ---------- ساخت پلی‌لیست ---------- */
export function NewPlaylist() {
  const [name, setName] = useState('');
  const [appearance, setAppearance] = useState<{ color?: string; icon?: string }>({});
  const ui = useUI.getState();
  return (
    <Sheet title="پلی‌لیست جدید">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="نام پلی‌لیست…" className="mb-4 w-full rounded-2xl bg-white/7 px-4 py-3.5 text-[15px] outline-none placeholder:text-white/35 focus:ring-2 focus:ring-accent/60" />
      <PlaylistAppearancePicker value={appearance} onChange={setAppearance} />
      <Btn variant="primary" className="w-full" disabled={!name.trim()} onClick={() => { const lib = useLib.getState(); const id = lib.addPlaylist(name.trim(), []); lib.updatePlaylistAppearance(id, appearance); ui.close(); ui.toast('پلی‌لیست ساخته شد'); }}>
        <Plus size={18} /> ساخت
      </Btn>
    </Sheet>
  );
}

/* ---------- پلی‌لیست خودکار از پوشه/خواننده/سال/ژانر ---------- */
export function AutoPlaylist() {
  const tracks = useLib((s) => s.tracks);
  const [kind, setKind] = useState<'folder' | 'artist' | 'year' | 'genre'>('folder');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const groups = useMemo(() => groupBy(tracks, kind).filter((g) => g.tracks.length >= 2).sort((a, b) => b.tracks.length - a.tracks.length), [tracks, kind]);
  const ui = useUI.getState();
  const toggle = (k: string) => {
    const n = new Set(sel);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setSel(n);
  };
  const make = () => {
    const lib = useLib.getState();
    let c = 0;
    for (const g of groups) if (sel.has(g.key)) {
      lib.addPlaylist(g.name, g.tracks.map((t) => t.key), kind);
      c++;
    }
    ui.close();
    ui.toast(`${fmtNum(c)} پلی‌لیست ساخته شد`);
  };
  return (
    <Sheet
      title="ساخت خودکار پلی‌لیست"
      tall
      footer={<Btn variant="primary" className="w-full" disabled={!sel.size} onClick={make}>ساخت {sel.size ? fmtNum(sel.size) : ''} پلی‌لیست</Btn>}
    >
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {([['folder', 'از پوشه‌ها'], ['artist', 'از خواننده‌ها'], ['year', 'از سال'], ['genre', 'از ژانر']] as const).map(([k, l]) => (
          <Chip key={k} active={kind === k} onClick={() => { setKind(k); setSel(new Set()); }}>{l}</Chip>
        ))}
      </div>
      {groups.length === 0 && <p className="py-10 text-center text-sm text-white/45">گروهی با حداقل ۲ آهنگ پیدا نشد</p>}
      {groups.map((g) => (
        <button key={g.key} onClick={() => toggle(g.key)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-start active:bg-white/5">
          <Cover track={g.tracks[0]} size={44} radius={12} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold">{g.name}</div>
            <div className="truncate text-xs text-white/45">{fmtNum(g.tracks.length)} آهنگ{g.sub ? ' • ' + g.sub : ''}</div>
          </div>
          <span className={`grid h-6 w-6 place-items-center rounded-full border ${sel.has(g.key) ? 'border-transparent bg-accent' : 'border-white/25'}`}>
            {sel.has(g.key) && <Check size={14} />}
          </span>
        </button>
      ))}
    </Sheet>
  );
}

/* ---------- قاعده‌ی پلی‌لیست زنده ---------- */
export function SmartEditor({ id }: { id?: string }) {
  const existing = useLib((s) => s.smart.find((x) => x.id === id));
  const tracks = useLib((s) => s.tracks);
  const stats = useLib((s) => s.stats);
  const favs = useLib((s) => s.favs);
  const [name, setName] = useState(existing?.name || '');
  const [r, setR] = useState<SmartRules>(existing?.rules || {});
  const ui = useUI.getState();
  const n = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))));
  const count = useMemo(() => {
    const fs = new Set(favs);
    return tracks.filter((t) => matchRules(t, r, stats[t.key], fs.has(t.key))).length;
  }, [tracks, r, stats, favs]);
  const inp = (label: string, v: string | number | undefined, on: (s: string) => void, ph = '', numeric = false) => (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-white/50">{label}</span>
      <input
        value={v ?? ''}
        inputMode={numeric ? 'numeric' : undefined}
        placeholder={ph}
        onChange={(e) => on(e.target.value)}
        className="w-full rounded-xl bg-white/7 px-3.5 py-2.5 text-sm outline-none placeholder:text-white/30 focus:ring-2 focus:ring-accent/60"
      />
    </label>
  );
  const set = (p: Partial<SmartRules>) => setR({ ...r, ...p });
  return (
    <Sheet
      tall
      title={existing ? 'ویرایش پلی‌لیست زنده' : 'پلی‌لیست زنده‌ی جدید'}
      footer={
        <div className="flex gap-3">
          {existing && <Btn variant="danger" onClick={() => { useLib.getState().deleteSmart(existing.id); ui.close(2); }}><Trash2 size={18} /></Btn>}
          <Btn variant="primary" className="flex-1" disabled={!name.trim()} onClick={() => {
            useLib.getState().upsertSmart({ id: existing?.id || Math.random().toString(36).slice(2, 9), name: name.trim(), rules: r });
            ui.close();
          }}>
            ذخیره ({fmtNum(count)} آهنگ)
          </Btn>
        </div>
      }
    >
      <p className="mb-4 text-xs leading-6 text-white/45">این لیست خودکار و آفلاین بر اساس قاعده‌ها به‌روز می‌شود؛ مثلاً «آهنگ‌های فلان خواننده زیر ۵ دقیقه».</p>
      <div className="space-y-3">
        {inp('نام لیست', name, setName, 'مثلاً: کوتاه‌های آرش')}
        <div className="grid grid-cols-2 gap-3">
          {inp('خواننده شامل', r.artist, (s) => set({ artist: s || undefined }))}
          {inp('ژانر شامل', r.genre, (s) => set({ genre: s || undefined }))}
        </div>
        {inp('پوشه شامل', r.folder, (s) => set({ folder: s || undefined }), 'مثلاً Telegram')}
        <div className="grid grid-cols-2 gap-3">
          {inp('حداقل مدت (دقیقه)', r.minMin, (s) => set({ minMin: n(s) }), '', true)}
          {inp('حداکثر مدت (دقیقه)', r.maxMin, (s) => set({ maxMin: n(s) }), '', true)}
          {inp('از سال', r.yearFrom, (s) => set({ yearFrom: n(s) }), '', true)}
          {inp('تا سال', r.yearTo, (s) => set({ yearTo: n(s) }), '', true)}
        </div>
        {inp('پخش‌نشده در … روز گذشته', r.unplayedDays, (s) => set({ unplayedDays: n(s) }), 'مثلاً ۹۰', true)}
        <label className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-3 text-sm">فقط بدون کاور <Switch on={!!r.noCover} onChange={(v) => set({ noCover: v || undefined })} /></label>
        <label className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-3 text-sm">فقط علاقه‌مندی‌ها <Switch on={!!r.favorites} onChange={(v) => set({ favorites: v || undefined })} /></label>
      </div>
    </Sheet>
  );
}
