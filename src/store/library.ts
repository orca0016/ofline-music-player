import { create } from 'zustand';
import { Native, isNative } from '../lib/plugin';
import { engine } from '../lib/engine';
import { buildDemo, demoCover, demoWav } from '../lib/demo';
import { guessFromFile, normKey } from '../lib/persian';
import { uid } from '../lib/format';
import type { Backup, Edit, Playlist, PlayLogEntry, RawTrack, Settings, SmartPlaylist, Stat, Track } from '../lib/types';
import { useUI } from './ui';

const LS = 'nava:user:v1';

const defaultSettings: Settings = {
  pauseOnNoisy: true,
  minDuration: 30,
  excluded: [],
  speed: 1,
  repeat: 0,
  shuffle: false,
  persianDigits: true,
};

interface UserData {
  edits: Record<string, Edit>;
  stats: Record<string, Stat>;
  playlists: Playlist[];
  smart: SmartPlaylist[];
  favs: string[];
  backups: Backup[];
  settings: Settings;
  resumePos: Record<string, number>;
  lastSeen: number;
}

function loadUser(): UserData {
  try {
    const j = JSON.parse(localStorage.getItem(LS) || '{}');
    return {
      edits: j.edits || {},
      stats: j.stats || {},
      playlists: j.playlists || [],
      smart: j.smart || [],
      favs: j.favs || [],
      backups: j.backups || [],
      settings: { ...defaultSettings, ...(j.settings || {}) },
      resumePos: j.resumePos || {},
      lastSeen: j.lastSeen || 0,
    };
  } catch {
    return { edits: {}, stats: {}, playlists: [], smart: [], favs: [], backups: [], settings: defaultSettings, resumePos: {}, lastSeen: 0 };
  }
}

function buildTracks(raw: RawTrack[], edits: Record<string, Edit>, st: Settings): Track[] {
  const out: Track[] = [];
  for (const r of raw) {
    if (r.duration < st.minDuration) continue;
    if (st.excluded.length && st.excluded.some((f) => r.folder.startsWith(f))) continue;
    const e = edits[r.key];
    const title = e?.title ?? r.title;
    const artist = e?.artist ?? r.artist;
    const album = e?.album ?? r.album;
    out.push({
      ...r,
      rawTitle: r.title,
      rawArtist: r.artist,
      rawAlbum: r.album,
      title,
      artist,
      album,
      edited: !!e && (e.title !== undefined || e.artist !== undefined || e.album !== undefined || e.cover !== undefined),
      search: normKey(`${title} ${artist} ${album} ${r.fileName}`),
    });
  }
  return out;
}

interface Lib extends UserData {
  raw: RawTrack[];
  tracks: Track[];
  byId: Map<string, Track>;
  byKey: Map<string, Track>;
  covers: Record<string, string>;
  coverDir: string;
  status: 'init' | 'needPerm' | 'ready' | 'error';
  scanning: boolean;
  demoMode: boolean;
  newIds: string[];
  hashes: Record<string, string>;
  hashing: { done: number; total: number } | null;
  coversPending: number;

  init: () => Promise<void>;
  scan: (opts?: { deep?: boolean; silent?: boolean }) => Promise<void>;
  rebuild: () => void;
  loadDemo: () => void;
  addWebFiles: (files: File[]) => Promise<void>;
  setEdits: (key: string, patch: Edit | null) => void;
  applyBatch: (patches: Record<string, Edit>, label: string) => void;
  makeBackup: (label: string) => void;
  restoreBackup: (id: string) => void;
  recordPlays: (entries: PlayLogEntry[]) => void;
  resetStats: (key?: string) => void;
  savePos: (key: string, pos: number) => void;
  updateSettings: (p: Partial<Settings>) => void;
  addPlaylist: (name: string, keys: string[], auto?: string) => string;
  updatePlaylistAppearance: (id: string, appearance: { color?: string; icon?: string }) => void;
  renamePlaylist: (id: string, name: string) => void;
  deletePlaylist: (id: string) => void;
  addToPlaylist: (id: string, keys: string[]) => void;
  removeFromPlaylist: (id: string, key: string) => void;
  upsertSmart: (s: SmartPlaylist) => void;
  deleteSmart: (id: string) => void;
  toggleFav: (key: string) => void;
  deleteTracks: (ids: string[]) => Promise<string[]>;
  hashAll: () => Promise<void>;
  setCover: (id: string, path: string) => void;
}

let initPromise: Promise<void> | null = null;
let coverListenerStarted = false;

function withStartupTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Android operation timed out')), ms);
    promise.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}

const webSrc = new Map<string, string>();
const webFiles = new Map<string, File>();

export const useLib = create<Lib>((set, get) => {
  const user = loadUser();
  return {
    ...user,
    raw: [],
    tracks: [],
    byId: new Map(),
    byKey: new Map(),
    covers: {},
    coverDir: '',
    status: 'init',
    scanning: false,
    demoMode: false,
    newIds: [],
    hashes: {},
    hashing: null,
    coversPending: 0,

    rebuild: () => {
      const { raw, edits, settings } = get();
      const tracks = buildTracks(raw, edits, settings);
      set({ tracks, byId: new Map(tracks.map((t) => [t.id, t])), byKey: new Map(tracks.map((t) => [t.key, t])) });
    },

    init: () => {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        engine.resolver = (id) => webSrc.get(id) || (id.startsWith('demo') ? demoWav(id, get().byId.get(id)?.duration || 60) : undefined);
        try {
          if (isNative) {
            if (!coverListenerStarted) {
              coverListenerStarted = true;
              void Native.addListener('coverBatch', (d: { ids: string[]; none: string[]; pending: number }) => {
                const { coverDir, covers } = get();
                const next = { ...covers };
                for (const id of d.ids) next[id] = `${coverDir}/${id}.jpg`;
                for (const id of d.none) {
                  const t = get().byId.get(id);
                  if (t) t.cover = 0;
                }
                set({ covers: next, coversPending: d.pending });
              }).catch((e) => {
                coverListenerStarted = false;
                console.warn('cover listener failed', e);
              });
            }
            const p = await withStartupTimeout(Native.permissionStatus(), 10000);
            if (!p.audio) {
              set({ status: 'needPerm' });
              return;
            }
            // Show the app immediately; MediaStore scanning can take time on large libraries.
            set({ status: 'ready' });
            await get().scan();
          } else {
            get().loadDemo();
            set({ status: 'ready' });
          }
        } catch (e) {
          console.error('startup failed', e);
          set({ status: 'error' });
        }
      })().finally(() => { initPromise = null; });
      return initPromise;
    },

    scan: async (opts) => {
      if (!isNative) return;
      if (get().scanning) return;
      set({ scanning: true });
      try {
        if (opts?.deep) await Native.rescanStorage();
        const before = get().raw.length;
        const res = await withStartupTimeout(Native.scan(), 30000);
        const raw: RawTrack[] = res.tracks.map((n) => ({ ...n, key: `${n.fileName}|${n.size}`, cover: n.cover as -1 | 0 | 1 }));
        const covers: Record<string, string> = {};
        const pending: string[] = [];
        for (const r of raw) {
          if (r.cover === 1) covers[r.id] = `${res.coverDir}/${r.id}.jpg`;
          else if (r.cover === -1) pending.push(r.id);
        }
        const lastSeen = get().lastSeen;
        const newIds = lastSeen ? raw.filter((r) => r.added > lastSeen).map((r) => r.id) : [];
        set({ raw, covers, coverDir: res.coverDir, newIds: newIds.length ? newIds : get().newIds, coversPending: pending.length });
        get().rebuild();
        if (!get().lastSeen || (!opts?.silent && before === 0)) set({ lastSeen: Math.floor(Date.now() / 1000) });
        if (pending.length) void Native.extractCovers({ ids: pending }).catch((e) => console.warn('cover extraction failed', e));
        if (before > 0 && raw.length > before) {
          useUI.getState().toast(`${raw.length - before} آهنگ جدید پیدا شد ✨`);
        }
      } catch (e) {
        useUI.getState().toast('خطا در اسکن کتابخانه', 'err');
        console.error(e);
      } finally {
        set({ scanning: false });
      }
    },

    loadDemo: () => {
      const raw = buildDemo();
      const covers: Record<string, string> = {};
      for (const r of raw) if (r.cover === 1) covers[r.id] = demoCover(r.album || r.title);
      set({ raw, covers, demoMode: true, lastSeen: get().lastSeen || Math.floor(Date.now() / 1000) });
      get().rebuild();
    },

    addWebFiles: async (files) => {
      const audio = files.filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i.test(f.name));
      if (!audio.length) return;
      const base = get().demoMode ? [] : get().raw;
      const added: RawTrack[] = [];
      for (const f of audio) {
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || '';
        const folder = rel ? rel.slice(0, rel.lastIndexOf('/') + 1) : 'Music/';
        const g = guessFromFile(f.name, folder);
        const id = 'web' + uid();
        const url = URL.createObjectURL(f);
        webSrc.set(id, url);
        webFiles.set(id, f);
        const duration = await new Promise<number>((res) => {
          const a = new Audio();
          a.preload = 'metadata';
          a.onloadedmetadata = () => res(a.duration || 0);
          a.onerror = () => res(0);
          a.src = url;
        });
        added.push({
          id,
          key: `${f.name}|${f.size}`,
          title: g.title || f.name,
          artist: g.artist || '',
          album: g.album || '',
          duration,
          size: f.size,
          folder,
          fileName: f.name,
          year: 0,
          genre: '',
          added: Math.floor(Date.now() / 1000),
          modified: Math.floor(f.lastModified / 1000),
          cover: 0,
        });
      }
      set({ raw: [...base, ...added], demoMode: false, covers: get().demoMode ? {} : get().covers });
      get().rebuild();
      useUI.getState().toast(`${added.length} آهنگ اضافه شد`);
    },

    setEdits: (key, patch) => {
      const edits = { ...get().edits };
      if (patch === null) delete edits[key];
      else edits[key] = { ...edits[key], ...patch };
      set({ edits });
      get().rebuild();
    },

    applyBatch: (patches, label) => {
      get().makeBackup(label);
      const edits = { ...get().edits };
      for (const [k, p] of Object.entries(patches)) edits[k] = { ...edits[k], ...p };
      set({ edits });
      get().rebuild();
    },

    makeBackup: (label) => {
      const b: Backup = { id: uid(), label, at: Date.now(), edits: JSON.parse(JSON.stringify(get().edits)) };
      set({ backups: [b, ...get().backups].slice(0, 12) });
    },

    restoreBackup: (id) => {
      const b = get().backups.find((x) => x.id === id);
      if (!b) return;
      get().makeBackup('پیش از بازگردانی');
      set({ edits: JSON.parse(JSON.stringify(b.edits)) });
      get().rebuild();
    },

    recordPlays: (entries) => {
      if (!entries.length) return;
      const stats = { ...get().stats };
      const { byId } = get();
      for (const e of entries) {
        const t = byId.get(e.id);
        if (!t) continue;
        const s = stats[t.key] || { plays: 0, last: 0 };
        stats[t.key] = { plays: s.plays + 1, last: Math.max(s.last, e.ts) };
      }
      set({ stats });
    },

    resetStats: (key) => {
      if (!key) set({ stats: {} });
      else {
        const s = { ...get().stats };
        delete s[key];
        set({ stats: s });
      }
    },

    savePos: (key, pos) => {
      const r = { ...get().resumePos };
      if (pos < 5000) delete r[key];
      else r[key] = pos;
      set({ resumePos: r });
    },

    updateSettings: (p) => {
      set({ settings: { ...get().settings, ...p } });
      if (p.minDuration !== undefined || p.excluded !== undefined) get().rebuild();
    },

    addPlaylist: (name, keys, auto) => {
      const id = uid();
      set({ playlists: [...get().playlists, { id, name, keys, createdAt: Date.now(), auto }] });
      return id;
    },
    updatePlaylistAppearance: (id, appearance) => set({ playlists: get().playlists.map(p => p.id === id ? { ...p, ...appearance } : p) }),
    renamePlaylist: (id, name) => set({ playlists: get().playlists.map((p) => (p.id === id ? { ...p, name } : p)) }),
    deletePlaylist: (id) => set({ playlists: get().playlists.filter((p) => p.id !== id) }),
    addToPlaylist: (id, keys) =>
      set({
        playlists: get().playlists.map((p) => (p.id === id ? { ...p, keys: [...p.keys, ...keys.filter((k) => !p.keys.includes(k))] } : p)),
      }),
    removeFromPlaylist: (id, key) =>
      set({ playlists: get().playlists.map((p) => (p.id === id ? { ...p, keys: p.keys.filter((k) => k !== key) } : p)) }),
    upsertSmart: (s) => {
      const list = get().smart;
      set({ smart: list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s] });
    },
    deleteSmart: (id) => set({ smart: get().smart.filter((s) => s.id !== id) }),
    toggleFav: (key) => {
      const f = get().favs;
      set({ favs: f.includes(key) ? f.filter((k) => k !== key) : [...f, key] });
    },

    deleteTracks: async (ids) => {
      let deleted = ids;
      if (isNative) {
        try {
          deleted = (await Native.deleteTracks({ ids })).deleted;
        } catch (e) {
          console.error(e);
          return [];
        }
      }
      if (!deleted.length) return [];
      const set_ = new Set(deleted);
      const keys = new Set(get().raw.filter((r) => set_.has(r.id)).map((r) => r.key));
      const stillHas = new Set(get().raw.filter((r) => !set_.has(r.id)).map((r) => r.key));
      set({
        raw: get().raw.filter((r) => !set_.has(r.id)),
        playlists: get().playlists.map((p) => ({ ...p, keys: p.keys.filter((k) => !keys.has(k) || stillHas.has(k)) })),
      });
      get().rebuild();
      return deleted;
    },

    hashAll: async () => {
      const { tracks, hashes } = get();
      const bySize = new Map<number, Track[]>();
      for (const t of tracks) {
        const a = bySize.get(t.size) || [];
        a.push(t);
        bySize.set(t.size, a);
      }
      const cand = [...bySize.values()].filter((a) => a.length > 1).flat().filter((t) => !hashes[t.id]);
      if (!cand.length) {
        set({ hashing: null });
        return;
      }
      set({ hashing: { done: 0, total: cand.length } });
      const next = { ...hashes };
      if (isNative) {
        const h = await Native.addListener('hashProgress', (d: { done: number; total: number }) => set({ hashing: { done: d.done, total: d.total } }));
        try {
          const res = await Native.hashTracks({ ids: cand.map((t) => t.id) });
          Object.assign(next, res.hashes);
        } finally {
          void h.remove();
        }
      } else {
        let done = 0;
        for (const t of cand) {
          if (t.demo) next[t.id] = t.hash || t.id;
          else {
            const f = webFiles.get(t.id);
            if (f) {
              const buf = await crypto.subtle.digest('SHA-1', await f.arrayBuffer());
              next[t.id] = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
            }
          }
          set({ hashing: { done: ++done, total: cand.length } });
          if (done % 5 === 0) await new Promise((r) => setTimeout(r, 0));
        }
      }
      set({ hashes: next, hashing: null });
    },

    setCover: (id, path) => set({ covers: { ...get().covers, [id]: path } }),
  };
});

// ذخیره‌ی خودکار داده‌های کاربر (با تأخیر)
let saveT: number | undefined;
useLib.subscribe((s, p) => {
  if (
    s.edits === p.edits && s.stats === p.stats && s.playlists === p.playlists && s.smart === p.smart && s.favs === p.favs &&
    s.backups === p.backups && s.settings === p.settings && s.resumePos === p.resumePos && s.lastSeen === p.lastSeen
  )
    return;
  window.clearTimeout(saveT);
  saveT = window.setTimeout(() => {
    const d: UserData = {
      edits: s.edits, stats: s.stats, playlists: s.playlists, smart: s.smart, favs: s.favs,
      backups: s.backups, settings: s.settings, resumePos: s.resumePos, lastSeen: s.lastSeen,
    };
    try {
      localStorage.setItem(LS, JSON.stringify(d));
    } catch {
      /* quota */
    }
  }, 500);
});

export function coverPathOf(t: { id: string; key: string }): string {
  const s = useLib.getState();
  return s.edits[t.key]?.cover ?? s.covers[t.id] ?? '';
}

export const displayArtist = (t: { artist: string }) => t.artist || 'خواننده ناشناس';
