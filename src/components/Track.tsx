import { MarqueeTitle } from './MarqueeTitle';
import { memo, useMemo, type ReactNode } from 'react';
import { MoreVertical, Sparkles } from 'lucide-react';
import { Cover, EqBars, VList } from './ui';
import { displayArtist } from '../store/library';
import { useUI } from '../store/ui';
import { usePlayer } from '../store/player';
import { fmtNum, fmtTime } from '../lib/format';
import type { Track } from '../lib/types';

export const TrackRow = memo(function TrackRow({
  t,
  active,
  playing,
  onPlay,
  plays,
  rank,
  isNew,
}: {
  t: Track;
  active: boolean;
  playing: boolean;
  onPlay: () => void;
  plays?: number;
  rank?: number;
  isNew?: boolean;
}) {
  return (
    <div className={`flex h-[64px] items-center rounded-2xl ${active ? 'bg-white/[0.06]' : ''}`}>
      <button onClick={onPlay} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2 text-start active:bg-white/5">
        {rank !== undefined && (
          <span className={`w-6 shrink-0 text-center text-sm font-extrabold ${rank < 3 ? 'grad-text' : 'text-white/35'}`}>{fmtNum(rank + 1)}</span>
        )}
        <div className="relative">
          <Cover track={t} size={48} />
          {active && (
            <div className="absolute inset-0 grid place-items-center rounded-[14px] bg-black/50">
              <EqBars playing={playing} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <MarqueeTitle text={t.title} className={`text-[15px] font-semibold ${active ? 'text-accent' : ''}`} />
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-white/50">
            {isNew && <Sparkles size={12} className="shrink-0 text-amber" />}
            <span className="truncate">{displayArtist(t)}</span>
            <span className="shrink-0 text-white/25">•</span>
            <span className="shrink-0">{fmtTime(t.duration)}</span>
          </div>
        </div>
        {plays !== undefined && (
          <span className="shrink-0 rounded-full bg-accent/15 px-2.5 py-1 text-xs font-bold text-accent">{fmtNum(plays)} بار</span>
        )}
      </button>
      <button
        onClick={() => useUI.getState().open('trackMenu', { id: t.id })}
        className="grid h-11 w-10 shrink-0 place-items-center text-white/45"
        aria-label="گزینه‌ها"
      >
        <MoreVertical size={20} />
      </button>
    </div>
  );
});

export function TrackList({
  tracks,
  header,
  plays,
  ranked,
  newIds,
  empty,
}: {
  tracks: Track[];
  header?: ReactNode;
  plays?: (t: Track) => number;
  ranked?: boolean;
  newIds?: Set<string>;
  empty?: ReactNode;
}) {
  const currentId = usePlayer((s) => s.currentId);
  const playing = usePlayer((s) => s.playing);
  const play = usePlayer((s) => s.playList);
  const items = useMemo(() => tracks, [tracks]);
  return (
    <VList
      items={items}
      rowH={66}
      header={header}
      empty={empty}
      render={(t, i) => (
        <TrackRow
          t={t}
          active={t.id === currentId}
          playing={playing}
          onPlay={() => void play(items, i)}
          plays={plays?.(t)}
          rank={ranked ? i : undefined}
          isNew={newIds?.has(t.id)}
        />
      )}
    />
  );
}
