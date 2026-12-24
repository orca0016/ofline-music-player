import { Capacitor, registerPlugin } from '@capacitor/core';
import type { EngineState, OutputDevice, PlayLogEntry, QueueItem } from './types';

export interface NativeTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  size: number;
  folder: string;
  fileName: string;
  year: number;
  genre: string;
  added: number;
  modified: number;
  cover: number;
}

type Handle = { remove: () => Promise<void> };

export interface NativePlayerPlugin {
  permissionStatus(): Promise<{ audio: boolean; notifications: boolean }>;
  ensurePermissions(): Promise<{ audio: boolean; notifications: boolean }>;
  scan(): Promise<{ tracks: NativeTrack[]; coverDir: string }>;
  rescanStorage(): Promise<{ scanned: number }>;
  extractCovers(o: { ids: string[] }): Promise<void>;
  hashTracks(o: { ids: string[] }): Promise<{ hashes: Record<string, string> }>;
  setQueue(o: { items: QueueItem[]; index: number; position: number; play: boolean }): Promise<void>;
  replaceAround(o: { before: QueueItem[]; after: QueueItem[] }): Promise<void>;
  addItems(o: { items: QueueItem[]; at: number }): Promise<void>;
  removeItem(o: { index: number }): Promise<void>;
  updateItem(o: { item: QueueItem }): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  next(): Promise<void>;
  prev(): Promise<void>;
  seekTo(o: { position: number }): Promise<void>;
  skipTo(o: { index: number }): Promise<void>;
  setSpeed(o: { speed: number }): Promise<void>;
  setRepeat(o: { mode: number }): Promise<void>;
  getState(): Promise<EngineState>;
  setSystemAppearance(o: { light: boolean; coverColor?: string }): Promise<void>;
  getCoverPixels(o: { path: string }): Promise<{ pixels: number[] }>;
  getCoverSpectrum(o: { id: string; startMs: number }): Promise<{ frames: number[][] }>;
  getQueueIds(): Promise<{ ids: string[] }>;
  getOutputs(): Promise<{ devices: OutputDevice[] }>;
  setOutput(o: { id: number }): Promise<void>;
  setNoisy(o: { enabled: boolean }): Promise<void>;
  setSleep(o: { minutes: number; endOfTrack: boolean }): Promise<{ sleepAt: number }>;
  drainPlayLog(): Promise<{ entries: PlayLogEntry[] }>;
  deleteTracks(o: { ids: string[] }): Promise<{ deleted: string[] }>;
  saveCover(o: { key: string; big: string; small: string }): Promise<{ path: string }>;
  exportText(o: { fileName: string; text: string }): Promise<{ path: string }>;
  batteryStatus(): Promise<{ ignoring: boolean }>;
  openBatterySettings(): Promise<void>;
  addListener(event: string, cb: (data: any) => void): Promise<Handle>;
}

export const isNative = Capacitor.isNativePlatform();
export const Native = isNative ? registerPlugin<NativePlayerPlugin>('NativePlayer') : (null as unknown as NativePlayerPlugin);

/** مسیر فایل (یا data URL) → آدرس قابل نمایش */
export function toUrl(path: string | undefined | null, small = false): string | undefined {
  if (!path) return undefined;
  if (path.startsWith('data:') || path.startsWith('blob:') || path.startsWith('http')) return path;
  const p = small ? path.replace(/\.jpg$/, '_s.jpg') : path;
  return isNative ? Capacitor.convertFileSrc(p) : p;
}
