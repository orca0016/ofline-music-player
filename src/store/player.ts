import { create } from 'zustand';
import { engine } from '../lib/engine';
import { isNative, Native } from '../lib/plugin';
import { useUI } from './ui';
import type { EngineState, QueueItem, Track } from '../lib/types';
import { coverPathOf, useLib } from './library';

const MAX_QUEUE = 800;
const RS = 'nava:resume:v1';

interface Player {
  queue: string[];
  orig: string[];
  index: number;
  currentId: string;
  playing: boolean;
  buffering: boolean;
  basePos: number;
  baseAt: number;
  duration: number;
  speed: number;
  repeat: 0 | 1 | 2;
  shuffle: boolean;
  sleepAt: number;
  sleepEnd: boolean;
  ready: boolean;

  playList: (tracks: Track[], start: number, opts?: { shuffle?: boolean }) => Promise<void>;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (ms: number) => void;
  skipTo: (i: number) => void;
  setSpeed: (v: number) => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  playNext: (t: Track) => void;
  enqueue: (t: Track) => void;
  removeAt: (i: number) => void;
  purge: (ids: string[]) => Promise<void>;
  refreshItem: (t: Track) => void;
  setSleep: (min: number, end: boolean) => Promise<void>;
  restore: () => Promise<void>;
  applyState: (s: EngineState) => void;
}

export function qItem(t: Track): QueueItem {
  const c = coverPathOf(t);
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    cover: isNative ? c : c.startsWith('data:') ? c : '',
  };
}

const shuffleArr = <T,>(a: T[]): T[] => {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};

export const usePlayer = create<Player>((set, get) => ({
  queue: [],
  orig: [],
  index: -1,
  currentId: '',
  playing: false,
  buffering: false,
  basePos: 0,
  baseAt: Date.now(),
  duration: 0,
  speed: useLib.getState().settings.speed,
  repeat: useLib.getState().settings.repeat,
  shuffle: useLib.getState().settings.shuffle,
  sleepAt: 0,
  sleepEnd: false,
  ready: false,

  playList: async (tracks, start, opts) => {
    if (!tracks.length) return;
    const lib = useLib.getState();
    const shuffle = opts?.shuffle ?? get().shuffle;
    let startIdx = Math.max(0, Math.min(start, tracks.length - 1));
    const cur = tracks[startIdx];
    let win = tracks;
    if (tracks.length > MAX_QUEUE) {
      const from = Math.max(0, Math.min(startIdx - 50, tracks.length - MAX_QUEUE));
      win = tracks.slice(from, from + MAX_QUEUE);
      startIdx -= from;
    }
    const orig = win.map((t) => t.id);
    let order = win;
    let idx = startIdx;
    if (shuffle) {
      order = [win[startIdx], ...shuffleArr(win.filter((_, i) => i !== startIdx))];
      idx = 0;
    }
    const pos = cur.duration > 900 ? lib.resumePos[cur.key] || 0 : 0;
    set({
      queue: order.map((t) => t.id),
      orig,
      index: idx,
      currentId: cur.id,
      playing: true,
      shuffle,
      basePos: pos,
      baseAt: Date.now(),
      duration: cur.duration * 1000,
      ready: true,
    });
    lib.updateSettings({ shuffle });
    await engine.setQueue(order.map(qItem), idx, pos, true);
    await engine.setSpeed(get().speed);
    await engine.setRepeat(get().repeat);
  },

  toggle: () => {
    const s = get();
    if (!s.ready) return;
    set({ playing: !s.playing, basePos: livePos(), baseAt: Date.now() });
    void (s.playing ? engine.pause() : engine.play());
  },
  next: () => void engine.next(),
  prev: () => void engine.prev(),
  seek: (ms) => {
    set({ basePos: ms, baseAt: Date.now() });
    void engine.seek(ms);
  },
  skipTo: (i) => void engine.skipTo(i),
  setSpeed: (v) => {
    const speed = Math.round(Math.min(3, Math.max(0.5, v)) * 100) / 100;
    set({ basePos: livePos(), baseAt: Date.now(), speed });
    useLib.getState().updateSettings({ speed });
    void engine.setSpeed(speed);
  },
  cycleRepeat: () => {
    const repeat = ((get().repeat + 1) % 3) as 0 | 1 | 2; // 0 خاموش، 1 تکرار یک آهنگ، 2 تکرار همه
    set({ repeat });
    useLib.getState().updateSettings({ repeat });
    void engine.setRepeat(repeat);
  },
  toggleShuffle: () => {
    const s = get();
    const shuffle = !s.shuffle;
    set({ shuffle });
    useLib.getState().updateSettings({ shuffle });
    if (!s.ready || s.index < 0) return;
    const cur = s.queue[s.index];
    let before: string[];
    let after: string[];
    if (shuffle) {
      const rest = shuffleArr(s.queue.filter((_, i) => i !== s.index));
      before = [];
      after = rest;
    } else {
      const oi = s.orig.indexOf(cur);
      if (oi < 0) return;
      before = s.orig.slice(0, oi);
      after = s.orig.slice(oi + 1);
    }
    const by = useLib.getState().byId;
    const mapItems = (ids: string[]) => ids.map((id) => by.get(id)).filter(Boolean).map((t) => qItem(t as Track));
    const queue = [...before, cur, ...after];
    set({ queue, index: before.length, orig: shuffle ? s.orig : queue });
    void engine.replaceAround(mapItems(before), mapItems(after));
  },
  playNext: (t) => {
    const s = get();
    if (!s.ready) return void get().playList([t], 0);
    const at = s.index + 1;
    const queue = [...s.queue];
    queue.splice(at, 0, t.id);
    set({ queue, orig: [...s.orig, t.id] });
    void engine.addItems([qItem(t)], at);
  },
  enqueue: (t) => {
    const s = get();
    if (!s.ready) return void get().playList([t], 0);
    set({ queue: [...s.queue, t.id], orig: [...s.orig, t.id] });
    void engine.addItems([qItem(t)], s.queue.length);
  },
  removeAt: (i) => {
    const s = get();
    const id = s.queue[i];
    const queue = s.queue.filter((_, k) => k !== i);
    set({ queue, orig: s.orig.filter((x) => x !== id), index: i < s.index ? s.index - 1 : s.index });
    void engine.removeItem(i);
  },
  purge: async (ids) => {
    const s = get();
    const set_ = new Set(ids);
    if (!s.queue.some((id) => set_.has(id))) return;
    if (set_.has(s.currentId)) {
      // اگر آهنگ جاری حذف می‌شود، ابتدا بپر به آهنگ بعدی که حذف نمی‌شود
      const nextIdx = s.queue.findIndex((id, i) => i > s.index && !set_.has(id));
      if (nextIdx >= 0) await engine.skipTo(nextIdx);
      else await engine.pause();
    }
    const cur = get();
    for (let i = cur.queue.length - 1; i >= 0; i--) if (set_.has(cur.queue[i])) await engine.removeItem(i);
    const queue = get().queue.filter((id) => !set_.has(id));
    set({ queue, orig: get().orig.filter((id) => !set_.has(id)) });
    if (!queue.length) set({ ready: false, currentId: '', playing: false, index: -1 });
  },
  refreshItem: (t) => {
    if (get().queue.includes(t.id)) void engine.updateItem(qItem(t));
  },
  setSleep: async (min, end) => {
    const at = await engine.setSleep(min, end);
    set({ sleepAt: at, sleepEnd: end });
  },

  applyState: (s) => {
    const prev = get();
    const idx = s.index;
    const id = s.mediaId || prev.currentId;
    const lib = useLib.getState();
    set({
      playing: s.playing,
      buffering: s.buffering,
      basePos: s.position,
      baseAt: Date.now(),
      duration: s.duration || (lib.byId.get(id)?.duration ?? 0) * 1000,
      speed: s.speed || prev.speed,
      repeat: s.repeat,
      index: idx >= 0 ? idx : prev.index,
      currentId: id,
      sleepAt: s.sleepAt,
      sleepEnd: s.sleepEnd,
      ready: s.count > 0 || prev.ready,
    });
    if (prev.currentId && prev.currentId !== id) {
      const pt = lib.byId.get(prev.currentId);
      if (pt && pt.duration > 900) lib.savePos(pt.key, prev.playing ? livePosOf(prev) : prev.basePos);
    }
    if (!s.playing) {
      const ct = lib.byId.get(id);
      if (ct && ct.duration > 900) lib.savePos(ct.key, s.position);
    }
    if (prev.currentId !== id || prev.playing !== s.playing) void syncLog();
    persistResume();
  },

  restore: async () => {
    try {
      const st = await engine.getState();
      const lib = useLib.getState();
      if (st && st.count > 0) {
        const ids = await engine.getQueueIds();
        set({ queue: ids, orig: ids });
        get().applyState(st);
        return;
      }
      const j = JSON.parse(localStorage.getItem(RS) || 'null');
      if (!j || !Array.isArray(j.queue)) return;
      const tracks = (j.queue as string[]).map((id) => lib.byId.get(id)).filter(Boolean) as Track[];
      if (!tracks.length) return;
      const idx = Math.max(0, tracks.findIndex((t) => t.id === j.current));
      set({
        queue: tracks.map((t) => t.id),
        orig: tracks.map((t) => t.id),
        index: idx,
        currentId: tracks[idx].id,
        basePos: j.position || 0,
        baseAt: Date.now(),
        duration: tracks[idx].duration * 1000,
        ready: true,
        playing: false,
      });
      await engine.setQueue(tracks.map(qItem), idx, j.position || 0, false);
      await engine.setSpeed(get().speed);
      await engine.setRepeat(get().repeat);
    } catch (e) {
      console.warn('restore failed', e);
    }
  },
}));

function livePosOf(s: Player) {
  if (!s.playing) return s.basePos;
  const p = s.basePos + (Date.now() - s.baseAt) * s.speed;
  return s.duration ? Math.min(p, s.duration) : p;
}
export function livePos() {
  return livePosOf(usePlayer.getState());
}

let rsT = 0;
export function persistResume() {
  const now = Date.now();
  if (now - rsT < 4000) return;
  rsT = now;
  const s = usePlayer.getState();
  if (!s.ready) return;
  try {
    localStorage.setItem(RS, JSON.stringify({ queue: s.queue, current: s.currentId, position: Math.round(livePosOf(s)) }));
  } catch {
    /* ignore */
  }
}

export async function syncLog() {
  try {
    const e = await engine.drainPlayLog();
    if (e.length) useLib.getState().recordPlays(e);
  } catch {
    /* ignore */
  }
}

let started = false;
export function startPlayerSync() {
  if (started) return;
  started = true;
  engine.onState((s) => usePlayer.getState().applyState(s));
  if (isNative) void Native.addListener('error', () => useUI.getState().toast('پخش این فایل متوقف شد. می‌توانید آهنگ دیگری انتخاب کنید.', 'err'));
  window.setInterval(() => {
    if (usePlayer.getState().playing) {
      persistResume();
      void syncLog();
    }
  }, 10000);
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    void syncLog();
    const st = await engine.getState();
    if (st) usePlayer.getState().applyState(st);
  });
  window.addEventListener('pagehide', () => {
    rsT = 0;
    persistResume();
  });
}
