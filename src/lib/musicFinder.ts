import { registerPlugin } from '@capacitor/core';
import { isNative } from './plugin';

export type Provider = 'audd' | 'acrcloud';
export interface FinderConfig { provider: Provider; token: string; secret: string; host: string; youtubeKey?: string; soundcloudToken?: string }
export interface AudioSample { base64: string; name: string; mime: string }
export interface SongMatch {
  title: string; artist: string; album: string; score?: number;
  links: Record<string, string>;
  alternatives?: Record<string, { title: string; url: string }[]>;
}

interface FinderPlugin {
  lookupLinks(options: { query: string; youtubeKey: string; soundcloudToken: string }): Promise<any>;
  openLink(options: { url: string }): Promise<void>;
  record(): Promise<AudioSample>;
  pickSample(options: { offset: number }): Promise<AudioSample>;
  identify(options: FinderConfig & AudioSample): Promise<any>;
}

const NativeFinder = isNative ? registerPlugin<FinderPlugin>('MusicFinder') : null;
const KEY = 'nava:finder:config:v1';
const HISTORY = 'nava:finder:history:v1';
const defaults: FinderConfig = { provider: 'audd', token: '', secret: '', host: '' };

export function loadConfig(): FinderConfig {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return defaults; }
}
export function loadProviderConfig(provider: Provider): FinderConfig {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY + ':' + provider) || '{}'), provider };
  } catch { return { ...defaults, provider }; }
}
export function saveConfig(c: FinderConfig) {
  localStorage.setItem(KEY + ':' + c.provider, JSON.stringify(c));
  localStorage.setItem(KEY, JSON.stringify(c));
}
export function loadHistory(): SongMatch[] {
  try { const h = JSON.parse(localStorage.getItem(HISTORY) || '[]'); return Array.isArray(h) ? h.slice(0, 50) : []; }
  catch { return []; }
}
export function saveHistory(h: SongMatch[]) { localStorage.setItem(HISTORY, JSON.stringify(h.slice(0, 50))); }

function safeLink(value: unknown, domain: string): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && (url.hostname === domain || url.hostname.endsWith('.' + domain))) return url.href;
  } catch { /* invalid link */ }
}
function string(v: unknown): string { return typeof v === 'string' ? v.trim() : ''; }

function makeMatch(title: string, artist: string, album: string, external: any, score?: number): SongMatch {
  const query = encodeURIComponent([artist, title].filter(Boolean).join(' '));
  const links: Record<string, string> = {
    'YouTube': 'https://www.youtube.com/results?search_query=' + query,
    'Spotify': 'https://open.spotify.com/search/' + query,
    'SoundCloud': 'https://soundcloud.com/search?q=' + query,
    'Google': 'https://www.google.com/search?q=' + query,
    'Radio Javan': 'https://www.google.com/search?q=' + encodeURIComponent('site:radiojavan.com ' + [artist, title].join(' ')),
    'Musicema': 'https://www.google.com/search?q=' + encodeURIComponent('site:musicema.com ' + [artist, title].join(' ')),
  };
  const vid = string(external?.youtube?.vid);
  const spotifyId = string(external?.spotify?.track?.id);
  if (/^[A-Za-z0-9_-]{11}$/.test(vid)) links.YouTube = 'https://www.youtube.com/watch?v=' + vid;
  const spotify = safeLink(external?.spotify?.external_urls?.spotify, 'open.spotify.com');
  if (spotify) links.Spotify = spotify;
  else if (/^[A-Za-z0-9]{22}$/.test(spotifyId)) links.Spotify = 'https://open.spotify.com/track/' + spotifyId;
  const apple = safeLink(external?.apple_music?.url, 'music.apple.com');
  if (apple) links['Apple Music'] = apple;
  return { title, artist, album, links, score };
}

export function parseMatches(provider: Provider, response: any): SongMatch[] {
  if (provider === 'audd') {
    if (response.status !== 'success') throw new Error(string(response.error?.error_message) || 'خطای سرویس AudD');
    const r = response.result;
    if (!r || !string(r.title)) return [];
    return [makeMatch(string(r.title), string(r.artist), string(r.album), r)];
  }
  if (response.status?.code === 1001) return [];
  if (response.status?.code !== 0) throw new Error(string(response.status?.msg) || 'خطای سرویس ACRCloud');
  const music = response.metadata?.music;
  if (!Array.isArray(music)) return [];
  return music.filter((r: any) => string(r.title)).map((r: any) =>
    makeMatch(string(r.title), (r.artists || []).map((a: any) => string(a.name)).filter(Boolean).join(', '),
      string(r.album?.name), r.external_metadata, typeof r.score === 'number' ? r.score : undefined));
}

function blobSample(blob: Blob, name: string): Promise<AudioSample> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ base64: String(reader.result).split(',')[1], name, mime: blob.type || 'audio/wav' });
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function browserWav(file: Blob, offset: number): Promise<AudioSample> {
  if (file.size > 100 * 1024 * 1024) throw new Error('فایل در مرورگر باید کمتر از ۱۰۰ مگابایت باشد');
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    const start = Math.min(Math.floor(offset * decoded.sampleRate), decoded.length);
    const length = Math.min(decoded.length - start, 12 * decoded.sampleRate);
    if (length <= 0) throw new Error('زمان شروع خارج از فایل است');
    const channels = Math.min(decoded.numberOfChannels, 2), rate = decoded.sampleRate;
    const out = new ArrayBuffer(44 + length * channels * 2), v = new DataView(out);
    const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, out.byteLength - 8, true); str(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * channels * 2, true);
    v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, length * channels * 2, true);
    const data = Array.from({ length: channels }, (_, i) => decoded.getChannelData(i));
    let pos = 44;
    for (let i = 0; i < length; i++) for (let c = 0; c < channels; c++) {
      v.setInt16(pos, Math.max(-1, Math.min(1, data[c][start + i])) * 32767, true); pos += 2;
    }
    return await blobSample(new Blob([out], { type: 'audio/wav' }), 'sample.wav');
  } finally { await ctx.close(); }
}

export async function recordSample(): Promise<AudioSample> {
  if (NativeFinder) return NativeFinder.record();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  try {
    const recorder = new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onerror = () => reject(new Error('ضبط انجام نشد'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
      recorder.start();
      window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 12000);
    });
    return browserWav(blob, 0);
  } finally { stream.getTracks().forEach((t) => t.stop()); }
}

export async function pickSample(offset: number, file?: File): Promise<AudioSample> {
  if (NativeFinder) return NativeFinder.pickSample({ offset });
  if (!file) throw new Error('فایلی انتخاب نشده است');
  return browserWav(file, offset);
}

export async function identifySample(config: FinderConfig, sample: AudioSample): Promise<SongMatch[]> {
  const token = config.token.trim() || (config.provider === 'audd' ? 'test' : '');
  const host = config.host.trim().toLowerCase();
  if (!token || (config.provider === 'acrcloud' && (!config.secret.trim() || !/^identify-[a-z0-9-]+\.acrcloud\.com$/.test(host))))
    throw new Error('تنظیمات سرویس تشخیص را کامل کنید');
  const c = { ...config, token, host, secret: config.secret.trim() };
  if (NativeFinder) return parseMatches(c.provider, await NativeFinder.identify({ ...c, ...sample }));
  const bytes = Uint8Array.from(atob(sample.base64), (x) => x.charCodeAt(0));
  const form = new FormData();
  const acr = c.provider === 'acrcloud';
  if (acr) {
    const ts = String(Math.floor(Date.now() / 1000));
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(c.secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode('POST\n/v1/identify\n' + token + '\naudio\n1\n' + ts));
    form.append('access_key', token); form.append('timestamp', ts);
    form.append('signature', btoa(String.fromCharCode(...new Uint8Array(sig))));
    form.append('data_type', 'audio'); form.append('signature_version', '1'); form.append('sample_bytes', String(bytes.length));
  } else { form.append('api_token', token); form.append('return', 'spotify,apple_music'); }
  form.append(acr ? 'sample' : 'file', new Blob([bytes], { type: sample.mime }), sample.name);
  const res = await fetch(acr ? 'https://' + host + '/v1/identify' : 'https://api.audd.io/', { method: 'POST', body: form });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return parseMatches(c.provider, await res.json());
}


type LinkResult = { title: string; url: string };
function normalizeTitle(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}
function matchesSong(title: string, artist: string, candidate: string, creator: string): boolean {
  const t = normalizeTitle(title), a = normalizeTitle(artist);
  const c = normalizeTitle(candidate), by = normalizeTitle(creator);
  if (!t || !a || !c.includes(t) || !(c.includes(a) || by.includes(a))) return false;
  const versions = ['remix', 'live', 'cover', 'karaoke', 'instrumental', 'slowed', 'sped up', 'remaster', 'ریمیکس', 'اجرای زنده', 'بی کلام'];
  return !versions.some((v) => c.includes(v) && !t.includes(v));
}

export async function enrichLinks(matches: SongMatch[], config: FinderConfig): Promise<SongMatch[]> {
  const youtubeKey = config.youtubeKey?.trim() || '', soundcloudToken = config.soundcloudToken?.trim() || '';
  if (!youtubeKey && !soundcloudToken) return matches;
  return Promise.all(matches.slice(0, 3).map(async (m) => {
    try {
      const query = [m.artist, m.title].filter(Boolean).join(' ');
      let data: any = {};
      if (NativeFinder) data = await NativeFinder.lookupLinks({ query, youtubeKey, soundcloudToken });
      else {
        const term = encodeURIComponent(query);
        await Promise.all([
          youtubeKey ? fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&q=' + term + '&key=' + encodeURIComponent(youtubeKey))
            .then((r) => r.ok ? r.json() : null).then((r) => { if (r) data.youtube = [r]; }).catch(() => {}) : Promise.resolve(),
          soundcloudToken ? fetch('https://api.soundcloud.com/tracks?q=' + term + '&limit=15', { headers: { Authorization: 'OAuth ' + soundcloudToken } })
            .then((r) => r.ok ? r.json() : null).then((r) => { if (r) data.soundcloud = r; }).catch(() => {}) : Promise.resolve(),
        ]);
      }
      const alternatives: Record<string, LinkResult[]> = {};
      const yt = data.youtube?.[0]?.items;
      if (Array.isArray(yt)) for (const item of yt) {
        const id = string(item.id?.videoId), title = string(item.snippet?.title), creator = string(item.snippet?.channelTitle);
        if (/^[A-Za-z0-9_-]{11}$/.test(id) && matchesSong(m.title, m.artist, title, creator))
          (alternatives.YouTube ||= []).push({ title, url: 'https://www.youtube.com/watch?v=' + id });
      }
      if (Array.isArray(data.soundcloud)) for (const item of data.soundcloud) {
        const title = string(item.title), creator = string(item.metadata_artist) || string(item.user?.username);
        const url = safeLink(item.permalink_url, 'soundcloud.com');
        if (url && matchesSong(m.title, m.artist, title, creator))
          (alternatives.SoundCloud ||= []).push({ title, url });
      }
      for (const name of Object.keys(alternatives)) alternatives[name] = alternatives[name].slice(0, 5);
      return { ...m, alternatives };
    } catch { return m; }
  })).then((first) => [...first, ...matches.slice(3)]);
}

export function isDirectLink(name: string, url: string): boolean {
  if (name === 'YouTube') return url.startsWith('https://www.youtube.com/watch?');
  if (name === 'Spotify') return url.startsWith('https://open.spotify.com/track/');
  if (name === 'SoundCloud') return !url.includes('/search?');
  return name === 'Apple Music';
}

export async function openMusicLink(url: string) {
  if (NativeFinder) {
    await NativeFinder.openLink({ url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
