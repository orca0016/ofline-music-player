export interface RawTrack {
  id: string;
  key: string; // کلید پایدار برای داده‌های کاربر (نام فایل + حجم)
  title: string;
  artist: string;
  album: string;
  duration: number; // ثانیه
  size: number;
  folder: string; // مسیر نسبی مثل Music/Googoosh/
  fileName: string;
  year: number;
  genre: string;
  added: number; // epoch ثانیه
  modified: number;
  cover: -1 | 0 | 1; // -1 نامشخص، 0 ندارد، 1 دارد
  demo?: boolean;
  hash?: string; // فقط برای دمو
}

export interface Track extends RawTrack {
  rawTitle: string;
  rawArtist: string;
  rawAlbum: string;
  edited: boolean;
  search: string;
}

export interface Edit {
  title?: string;
  artist?: string;
  album?: string;
  cover?: string; // مسیر فایل (بومی) یا data URL (وب)
}

export interface Playlist {
  id: string;
  name: string;
  keys: string[];
  createdAt: number;
  auto?: string;
  color?: string;
  icon?: string;
}

export interface SmartRules {
  artist?: string;
  genre?: string;
  folder?: string;
  minMin?: number;
  maxMin?: number;
  unplayedDays?: number;
  yearFrom?: number;
  yearTo?: number;
  noCover?: boolean;
  favorites?: boolean;
}

export interface SmartPlaylist {
  id: string;
  name: string;
  rules: SmartRules;
}

export interface Stat {
  plays: number;
  last: number; // epoch ms
}

export interface Backup {
  id: string;
  label: string;
  at: number;
  edits: Record<string, Edit>;
}

export interface Settings {
  theme?: 'dark' | 'light' | 'system';
  privateCover?: boolean;
  soundLights?: boolean;
  pauseOnNoisy: boolean;
  minDuration: number; // ثانیه
  excluded: string[]; // پوشه‌های حذف‌شده
  speed: number;
  repeat: 0 | 1 | 2;
  shuffle: boolean;
  persianDigits: boolean;
}

export interface QueueItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  src?: string;
}

export interface EngineState {
  playing: boolean;
  buffering: boolean;
  index: number;
  mediaId: string;
  position: number; // ms
  duration: number; // ms
  speed: number;
  repeat: 0 | 1 | 2;
  count: number;
  sleepAt: number;
  sleepEnd: boolean;
}

export interface OutputDevice {
  id: number;
  name: string;
  kind: 'speaker' | 'bluetooth' | 'wired' | 'usb' | 'hdmi' | 'other';
  active?: boolean;
}

export interface PlayLogEntry {
  id: string;
  ts: number;
}
