import { isNative, Native } from './plugin';
import type { EngineState, OutputDevice, PlayLogEntry, QueueItem } from './types';

type StateCb = (s: EngineState) => void;

export interface Engine {
  kind: 'native' | 'web';
  resolver?: (id: string) => string | undefined;
  setQueue(items: QueueItem[], index: number, position: number, play: boolean): Promise<void>;
  replaceAround(before: QueueItem[], after: QueueItem[]): Promise<void>;
  addItems(items: QueueItem[], at: number): Promise<void>;
  removeItem(index: number): Promise<void>;
  updateItem(item: QueueItem): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  next(): Promise<void>;
  prev(): Promise<void>;
  seek(ms: number): Promise<void>;
  skipTo(index: number): Promise<void>;
  setSpeed(v: number): Promise<void>;
  setRepeat(m: 0 | 1 | 2): Promise<void>;
  getState(): Promise<EngineState | null>;
  getQueueIds(): Promise<string[]>;
  onState(cb: StateCb): () => void;
  getOutputs(): Promise<OutputDevice[]>;
  setOutput(id: number): Promise<void>;
  onOutputs(cb: () => void): () => void;
  setNoisy(b: boolean): Promise<void>;
  setSleep(minutes: number, endOfTrack: boolean): Promise<number>;
  drainPlayLog(): Promise<PlayLogEntry[]>;
}

/* ============================ Native (Media3 / ExoPlayer) ============================ */
class NativeEngine implements Engine {
  kind = 'native' as const;
  private cbs = new Set<StateCb>();
  private ocbs = new Set<() => void>();
  constructor() {
    Native.addListener('state', (s: EngineState) => this.cbs.forEach((c) => c(s)));
    Native.addListener('outputs', () => this.ocbs.forEach((c) => c()));
  }
  setQueue(items: QueueItem[], index: number, position: number, play: boolean) { return Native.setQueue({ items, index, position, play }); }
  replaceAround(before: QueueItem[], after: QueueItem[]) { return Native.replaceAround({ before, after }); }
  addItems(items: QueueItem[], at: number) { return Native.addItems({ items, at }); }
  removeItem(index: number) { return Native.removeItem({ index }); }
  updateItem(item: QueueItem) { return Native.updateItem({ item }); }
  play() { return Native.play(); }
  pause() { return Native.pause(); }
  next() { return Native.next(); }
  prev() { return Native.prev(); }
  seek(position: number) { return Native.seekTo({ position }); }
  skipTo(index: number) { return Native.skipTo({ index }); }
  setSpeed(speed: number) { return Native.setSpeed({ speed }); }
  setRepeat(mode: 0 | 1 | 2) { return Native.setRepeat({ mode }); }
  async getState() { return Native.getState(); }
  async getQueueIds() { return (await Native.getQueueIds()).ids; }
  onState(cb: StateCb) { this.cbs.add(cb); return () => void this.cbs.delete(cb); }
  async getOutputs() { return (await Native.getOutputs()).devices; }
  setOutput(id: number) { return Native.setOutput({ id }); }
  onOutputs(cb: () => void) { this.ocbs.add(cb); return () => void this.ocbs.delete(cb); }
  setNoisy(enabled: boolean) { return Native.setNoisy({ enabled }); }
  async setSleep(minutes: number, endOfTrack: boolean) { return (await Native.setSleep({ minutes, endOfTrack })).sleepAt; }
  async drainPlayLog() { return (await Native.drainPlayLog()).entries; }
}

/* ============================ Web fallback (HTMLAudio) ============================ */
class WebEngine implements Engine {
  kind = 'web' as const;
  resolver?: (id: string) => string | undefined;
  private a = new Audio();
  private items: QueueItem[] = [];
  private idx = -1;
  private repeat: 0 | 1 | 2 = 0;
  private speed = 1;
  private cbs = new Set<StateCb>();
  private log: PlayLogEntry[] = [];
  private logged = false;
  private sleepAt = 0;
  private sleepEnd = false;
  private sleepT: number | undefined;
  private wantPlay = false;
  private pendingPos = 0;

  constructor() {
    const a = this.a;
    a.preload = 'auto';
    (a as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
    for (const ev of ['play', 'pause', 'waiting', 'playing', 'ratechange', 'seeked', 'loadedmetadata', 'durationchange'])
      a.addEventListener(ev, () => this.emit());
    a.addEventListener('timeupdate', () => {
      if (!this.logged && a.duration && a.currentTime >= Math.min(30, a.duration / 2)) {
        this.logged = true;
        this.log.push({ id: this.items[this.idx]?.id, ts: Date.now() });
      }
    });
    a.addEventListener('loadedmetadata', () => {
      if (this.pendingPos > 0) {
        a.currentTime = this.pendingPos / 1000;
        this.pendingPos = 0;
      }
    });
    a.addEventListener('ended', () => {
      if (this.sleepEnd) {
        this.sleepEnd = false;
        this.sleepAt = 0;
        this.emit();
        return;
      }
      if (this.repeat === 1) {
        a.currentTime = 0;
        void a.play();
      } else if (this.idx < this.items.length - 1) void this.load(this.idx + 1, 0, true);
      else if (this.repeat === 2 && this.items.length) void this.load(0, 0, true);
      else this.emit();
    });
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      ms.setActionHandler('play', () => void this.play());
      ms.setActionHandler('pause', () => void this.pause());
      ms.setActionHandler('nexttrack', () => void this.next());
      ms.setActionHandler('previoustrack', () => void this.prev());
    }
  }

  private state(): EngineState {
    const a = this.a;
    return {
      playing: !a.paused && !a.ended,
      buffering: this.wantPlay && a.readyState < 3 && !a.paused,
      index: this.idx,
      mediaId: this.items[this.idx]?.id ?? '',
      position: Math.round((a.currentTime || 0) * 1000),
      duration: isFinite(a.duration) ? Math.round(a.duration * 1000) : 0,
      speed: this.speed,
      repeat: this.repeat,
      count: this.items.length,
      sleepAt: this.sleepAt,
      sleepEnd: this.sleepEnd,
    };
  }
  private emit() {
    const s = this.state();
    this.cbs.forEach((c) => c(s));
  }
  private async load(i: number, position: number, play: boolean) {
    const it = this.items[i];
    if (!it) return;
    this.idx = i;
    this.logged = false;
    this.wantPlay = play;
    this.pendingPos = position;
    const src = it.src || this.resolver?.(it.id) || '';
    this.a.src = src;
    this.a.playbackRate = this.speed;
    if (play) {
      try {
        await this.a.play();
      } catch {
        /* autoplay blocked */
      }
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: it.title,
        artist: it.artist,
        album: it.album,
        artwork: it.cover && it.cover.startsWith('data:') ? [{ src: it.cover, sizes: '320x320' }] : [],
      });
    }
    this.emit();
  }

  async setQueue(items: QueueItem[], index: number, position: number, play: boolean) {
    this.items = items.slice();
    await this.load(index, position, play);
  }
  async replaceAround(before: QueueItem[], after: QueueItem[]) {
    const cur = this.items[this.idx];
    this.items = [...before, cur, ...after];
    this.idx = before.length;
    this.emit();
  }
  async addItems(items: QueueItem[], at: number) {
    this.items.splice(at, 0, ...items);
    if (at <= this.idx) this.idx += items.length;
    this.emit();
  }
  async removeItem(index: number) {
    this.items.splice(index, 1);
    if (index < this.idx) this.idx--;
    else if (index === this.idx) await this.load(Math.min(this.idx, this.items.length - 1), 0, this.wantPlay);
    this.emit();
  }
  async updateItem(item: QueueItem) {
    const i = this.items.findIndex((x) => x.id === item.id);
    if (i >= 0) this.items[i] = { ...this.items[i], ...item };
  }
  async play() {
    this.wantPlay = true;
    try {
      await this.a.play();
    } catch {
      /* ignore */
    }
  }
  async pause() {
    this.wantPlay = false;
    this.a.pause();
  }
  async next() {
    if (this.idx < this.items.length - 1) await this.load(this.idx + 1, 0, this.wantPlay || !this.a.paused);
    else if (this.repeat === 2) await this.load(0, 0, true);
  }
  async prev() {
    if (this.a.currentTime > 3 || this.idx <= 0) this.a.currentTime = 0;
    else await this.load(this.idx - 1, 0, this.wantPlay || !this.a.paused);
  }
  async seek(ms: number) {
    this.a.currentTime = ms / 1000;
  }
  async skipTo(i: number) {
    await this.load(i, 0, true);
  }
  async setSpeed(v: number) {
    this.speed = v;
    this.a.playbackRate = v;
    this.emit();
  }
  async setRepeat(m: 0 | 1 | 2) {
    this.repeat = m;
    this.emit();
  }
  async getState() {
    return this.items.length ? this.state() : null;
  }
  async getQueueIds() {
    return this.items.map((i) => i.id);
  }
  onState(cb: StateCb) {
    this.cbs.add(cb);
    return () => void this.cbs.delete(cb);
  }
  async getOutputs(): Promise<OutputDevice[]> {
    return [{ id: 0, name: 'خروجی پیش‌فرض مرورگر', kind: 'speaker', active: true }];
  }
  async setOutput() {}
  onOutputs() {
    return () => {};
  }
  async setNoisy() {}
  async setSleep(minutes: number, endOfTrack: boolean) {
    window.clearTimeout(this.sleepT);
    this.sleepEnd = endOfTrack;
    this.sleepAt = 0;
    if (minutes > 0) {
      this.sleepAt = Date.now() + minutes * 60000;
      this.sleepT = window.setTimeout(() => {
        this.sleepAt = 0;
        void this.pause();
        this.emit();
      }, minutes * 60000);
    }
    this.emit();
    return this.sleepAt;
  }
  async drainPlayLog() {
    const l = this.log;
    this.log = [];
    return l;
  }
}

export const engine: Engine = isNative ? new NativeEngine() : new WebEngine();
