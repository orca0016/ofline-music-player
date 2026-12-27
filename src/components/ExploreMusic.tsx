import { useMemo, useRef } from 'react';
import { Play, Sparkles } from 'lucide-react';
import { Cover, SectionTitle } from './ui';
import { useLib, displayArtist } from '../store/library';
import { usePlayer } from '../store/player';

function randomScore(id: string, seed: number) {
  let h = seed | 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function ExploreMusic() {
  const tracks = useLib(s => s.tracks);
  const favs = useLib(s => s.favs);
  const stats = useLib(s => s.stats);
  const current = usePlayer(s => s.currentId);
  const play = usePlayer(s => s.playList);
  const seed = useRef(Math.floor(Math.random() * 0x7fffffff)).current;
  const picks = useMemo(() => {
    const favorite = new Set(favs);
    const artists = new Set(tracks.filter(t => favorite.has(t.key)).map(t => t.artist).filter(Boolean));
    const artist = tracks.find(t => t.id === current)?.artist;
    return tracks.filter(t => t.id !== current).map(t => ({
      t,
      score: randomScore(t.id, seed) + (artists.has(t.artist) ? .18 : 0)
        + (artist && t.artist === artist ? .15 : 0)
        + (!stats[t.key]?.plays ? .10 : 0) + (t.cover === 1 ? .07 : 0),
    })).sort((a, b) => b.score - a.score).slice(0, 10).map(x => x.t);
  }, [tracks, favs, stats, current, seed]);
  const sizes = useMemo(() => {
    const groups = [['wide'], ['small', 'small'], ['square', 'square'], ['wide'], ['square', 'square']];
    if (seed % 2) [groups[0], groups[1]] = [groups[1], groups[0]];
    return ['square', 'square', ...groups.flat()];
  }, [seed]);
  if (!picks.length) return null;
  return <section className="mt-4">
    <SectionTitle><span className="inline-flex items-center gap-2"><Sparkles size={18} className="text-accent" /> کشف موسیقی</span></SectionTitle>
    <div className="explore-grid">
      {picks.map((t, i) => <button key={t.id} className={'explore-tile explore-' + sizes[i]}
        onClick={() => void play(picks, i)} aria-label={'پخش ' + t.title}>
        <Cover track={t} size="100%" radius={0} className="absolute inset-0" />
        <span className="explore-caption">
          <span className="min-w-0 flex-1 text-start">
            <span className="block truncate text-sm font-bold">{t.title}</span>
            <span className="block truncate text-xs text-white/75">{displayArtist(t)}</span>
          </span>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/20"><Play size={15} fill="white" /></span>
        </span>
      </button>)}
    </div>
  </section>;
}
