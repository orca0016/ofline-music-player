import type { Stat, Track } from './types';
import { coverPathOf } from '../store/library';

export interface BuiltIn {
  id: string;
  name: string;
  desc: string;
  hue: number;
}

export const BUILTINS: BuiltIn[] = [
  { id: 'most', name: 'پرپخش‌ترین‌ها', desc: 'بیشترین تعداد گوش دادن', hue: 330 },
  { id: 'fav', name: 'علاقه‌مندی‌ها', desc: 'آهنگ‌های قلب‌خورده', hue: 350 },
  { id: 'recent', name: 'تازه‌ها', desc: 'افزوده‌شده در ۳۰ روز اخیر', hue: 160 },
  { id: 'stale', name: 'سه ماه نشنیده', desc: 'آهنگ‌هایی که فراموش شده‌اند', hue: 250 },
  { id: 'never', name: 'هرگز پخش نشده', desc: 'هنوز یک بار هم نشنیده‌اید', hue: 200 },
  { id: 'long', name: 'پادکست و کتاب صوتی', desc: 'فایل‌های بالای ۲۰ دقیقه', hue: 35 },
  { id: 'nocover', name: 'بدون کاور', desc: 'برای رسیدگی در دکتر کتابخانه', hue: 280 },
];

export function builtinTracks(id: string, tracks: Track[], stats: Record<string, Stat>, favs: string[]): Track[] {
  const now = Date.now();
  switch (id) {
    case 'most':
      return tracks.filter((t) => (stats[t.key]?.plays || 0) > 0).sort((a, b) => stats[b.key].plays - stats[a.key].plays || stats[b.key].last - stats[a.key].last);
    case 'fav': {
      const s = new Set(favs);
      return tracks.filter((t) => s.has(t.key));
    }
    case 'recent':
      return tracks.filter((t) => now / 1000 - t.added < 30 * 86400).sort((a, b) => b.added - a.added);
    case 'stale':
      return tracks.filter((t) => {
        const last = stats[t.key]?.last || 0;
        return now - Math.max(last, t.added * 1000) > 90 * 86400000;
      });
    case 'never':
      return tracks.filter((t) => !stats[t.key]?.plays);
    case 'long':
      return tracks.filter((t) => t.duration >= 20 * 60);
    case 'nocover':
      return tracks.filter((t) => !coverPathOf(t) && t.cover !== -1);
    default:
      return tracks;
  }
}

export interface Group {
  key: string;
  name: string;
  sub?: string;
  tracks: Track[];
}

export function groupBy(tracks: Track[], kind: 'artist' | 'album' | 'folder' | 'year' | 'genre'): Group[] {
  const m = new Map<string, Group>();
  for (const t of tracks) {
    let key = '';
    let name = '';
    let sub: string | undefined;
    if (kind === 'artist') {
      key = name = t.artist || 'خواننده ناشناس';
    } else if (kind === 'album') {
      name = t.album || 'بدون آلبوم';
      sub = t.artist || undefined;
      key = name + '||' + (t.artist || '');
    } else if (kind === 'folder') {
      key = t.folder || '/';
      const parts = key.split('/').filter(Boolean);
      name = parts[parts.length - 1] || 'ریشه';
      sub = parts.slice(0, -1).join(' / ') || undefined;
    } else if (kind === 'year') {
      if (!t.year) continue;
      key = name = String(t.year);
    } else {
      if (!t.genre) continue;
      key = name = t.genre;
    }
    const g = m.get(key);
    if (g) g.tracks.push(t);
    else m.set(key, { key, name, sub, tracks: [t] });
  }
  return [...m.values()];
}
