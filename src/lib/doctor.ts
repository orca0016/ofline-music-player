import type { Edit, SmartRules, Stat, Track } from './types';
import { cleanName, fixMojibake, guessFromFile, isUnknown, looksBroken, normKey } from './persian';
import { coverPathOf } from '../store/library';

export interface NameFix {
  track: Track;
  patch: Edit;
  before: string;
  after: string;
}
export interface DupGroup {
  id: string;
  exact: boolean;
  tracks: Track[];
}
export interface Report {
  dupExact: DupGroup[];
  dupLikely: DupGroup[];
  noCover: Track[];
  noTags: { track: Track; guess: Edit }[];
  broken: NameFix[];
  persian: NameFix[];
  health: number;
  dupFiles: number;
}

const fields = ['title', 'artist', 'album'] as const;

export function analyze(tracks: Track[], hashes: Record<string, string>): Report {
  const noCover: Track[] = [];
  const noTags: Report['noTags'] = [];
  const broken: NameFix[] = [];
  const persian: NameFix[] = [];

  for (const t of tracks) {
    if (!coverPathOf(t) && t.cover !== -1) noCover.push(t);

    // تگ خراب (mojibake یا علامت سؤال)
    const bp: Edit = {};
    let bBefore = '';
    let bAfter = '';
    for (const f of fields) {
      const v = t[f];
      if (!v) continue;
      const fx = fixMojibake(v);
      if (fx) {
        bp[f] = fx;
        bBefore ||= v;
        bAfter ||= fx;
      } else if (looksBroken(v)) {
        bBefore ||= v;
      }
    }
    if (bBefore) broken.push({ track: t, patch: bp, before: bBefore, after: bAfter });

    // بدون تگ (عنوان = نام فایل یا خواننده ناشناس)
    const base = t.fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
    const titleIsFile = !t.title || normKey(t.title) === normKey(base) || /^\d{1,3}[-_. ]/.test(t.title);
    const needsArtist = isUnknown(t.artist);
    if ((needsArtist || titleIsFile) && !bBefore) {
      const g = guessFromFile(t.fileName, t.folder);
      const guess: Edit = {};
      if (needsArtist && g.artist) guess.artist = cleanName(g.artist);
      if (titleIsFile && g.title && g.title !== t.title) guess.title = cleanName(g.title);
      if (isUnknown(t.album) && g.album) guess.album = cleanName(g.album);
      noTags.push({ track: t, guess });
    }

    // نام فارسی ناهماهنگ
    const pp: Edit = {};
    let before = '';
    let after = '';
    for (const f of fields) {
      const v = t[f];
      if (!v || isUnknown(v)) continue;
      const c = cleanName(v);
      if (c !== v) {
        pp[f] = c;
        before ||= v;
        after ||= c;
      }
    }
    if (before && !bBefore) persian.push({ track: t, patch: pp, before, after });
  }

  // تکراری‌ها
  const byHash = new Map<string, Track[]>();
  for (const t of tracks) {
    const h = hashes[t.id];
    if (!h) continue;
    const a = byHash.get(h) || [];
    a.push(t);
    byHash.set(h, a);
  }
  const dupExact: DupGroup[] = [];
  const inExact = new Set<string>();
  for (const [h, a] of byHash)
    if (a.length > 1) {
      dupExact.push({ id: h, exact: true, tracks: a });
      a.forEach((t) => inExact.add(t.id));
    }
  const byName = new Map<string, Track[]>();
  for (const t of tracks) {
    if (!t.title || isUnknown(t.title)) continue;
    const k = normKey(t.title) + '|' + normKey(t.artist);
    const a = byName.get(k) || [];
    a.push(t);
    byName.set(k, a);
  }
  const dupLikely: DupGroup[] = [];
  for (const [k, a] of byName) {
    if (a.length < 2) continue;
    const fresh = a.filter((t) => !inExact.has(t.id));
    const distinctGroups = new Set(a.map((t) => (inExact.has(t.id) ? hashes[t.id] : t.id)));
    if (fresh.length === 0 || distinctGroups.size < 2) continue;
    const base = a[0].duration;
    const same = a.filter((t) => Math.abs(t.duration - base) <= 3);
    if (same.length > 1 && !same.every((t) => inExact.has(t.id) && hashes[t.id] === hashes[same[0].id]))
      dupLikely.push({ id: k, exact: false, tracks: same });
  }
  const dupFiles = dupExact.reduce((n, g) => n + g.tracks.length - 1, 0);

  const n = Math.max(1, tracks.length);
  const penalty =
    (noCover.length / n) * 25 + (noTags.length / n) * 30 + (broken.length / n) * 25 + (persian.length / n) * 15 + (dupFiles / n) * 25;
  const health = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  return { dupExact, dupLikely, noCover, noTags, broken, persian, health, dupFiles };
}

/** انتخاب بهترین فایل برای نگه داشتن در یک گروه تکراری */
export function pickKeeper(g: DupGroup, plays: (t: Track) => number): Track {
  return [...g.tracks].sort((a, b) => {
    const ca = coverPathOf(a) ? 1 : 0;
    const cb = coverPathOf(b) ? 1 : 0;
    if (ca !== cb) return cb - ca;
    const pa = plays(a);
    const pb = plays(b);
    if (pa !== pb) return pb - pa;
    const ma = a.folder.startsWith('Music') ? 1 : 0;
    const mb = b.folder.startsWith('Music') ? 1 : 0;
    if (ma !== mb) return mb - ma;
    return b.size - a.size;
  })[0];
}

// ---------- قاعده‌های پلی‌لیست زنده ----------
export function matchRules(t: Track, r: SmartRules, stat: Stat | undefined, fav: boolean): boolean {
  const mins = t.duration / 60;
  if (r.artist && !normKey(t.artist).includes(normKey(r.artist))) return false;
  if (r.genre && !normKey(t.genre).includes(normKey(r.genre))) return false;
  if (r.folder && !normKey(t.folder).includes(normKey(r.folder))) return false;
  if (r.minMin !== undefined && mins < r.minMin) return false;
  if (r.maxMin !== undefined && mins > r.maxMin) return false;
  if (r.yearFrom && t.year < r.yearFrom) return false;
  if (r.yearTo && t.year > r.yearTo) return false;
  if (r.unplayedDays) {
    const last = stat?.last || 0;
    if (last && Date.now() - last < r.unplayedDays * 86400000) return false;
  }
  if (r.noCover && coverPathOf(t)) return false;
  if (r.favorites && !fav) return false;
  return true;
}
