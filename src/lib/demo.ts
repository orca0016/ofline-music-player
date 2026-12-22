import type { RawTrack } from './types';

// ---------- داده‌ی نمایشی (فقط وقتی برنامه در مرورگر باز شود) ----------
let cp1256: Map<string, number> | null = null;
function moji(s: string): string {
  if (!cp1256) {
    cp1256 = new Map();
    const d = new TextDecoder('windows-1256');
    for (let b = 0x80; b <= 0xff; b++) cp1256.set(d.decode(Uint8Array.of(b)), b);
  }
  const bytes: number[] = [];
  for (const ch of s.replace(/ی/g, 'ي')) {
    const c = ch.charCodeAt(0);
    if (c < 0x80) bytes.push(c);
    else if (cp1256.has(ch)) bytes.push(cp1256.get(ch)!);
    else bytes.push(0x3f);
  }
  return new TextDecoder('windows-1252').decode(Uint8Array.from(bytes));
}

interface Album {
  n: string;
  y: number;
  g: string;
  c: boolean;
  t: string[];
}
const CATALOG: { n: string; albums: Album[] }[] = [
  {
    n: 'آرش مهر',
    albums: [
      { n: 'مهتاب', y: 2019, g: 'پاپ', c: true, t: ['شب بارانی', 'کوچه‌های خیس', 'دل‌تنگی', 'نسیم سحر', 'ماه و ستاره'] },
    ],
  },
  {
    n: 'سارا کیان',
    albums: [
      { n: 'آینه', y: 2021, g: 'سنتی', c: true, t: ['آینه', 'خواب بهار', 'مهمان خاطره', 'چشم‌انتظار'] },
      { n: 'تک‌آهنگ‌ها', y: 2022, g: 'پاپ', c: true, t: ['برگرد'] },
    ],
  },
  {
    n: 'نیلوفر رادمان',
    albums: [{ n: 'کوچ', y: 2017, g: 'فولک', c: false, t: ['کوچ', 'ایل من', 'سرزمین گندم', 'دشت سبز', 'بوی نان'] }],
  },
  {
    n: 'کوروش ایمانی',
    albums: [{ n: 'غروب شیشه‌ای', y: 2015, g: 'راک', c: true, t: ['غروب شیشه‌ای', 'جاده', 'آتش و باد', 'شهر خاموش'] }],
  },
  {
    n: 'پرستو شمس',
    albums: [{ n: 'نیمه‌شب', y: 2020, g: 'جاز', c: true, t: ['نیمه‌شب', 'قهوه و باران', 'پیانوی تنها', 'خیابان آبی'] }],
  },
  {
    n: 'بهنام آریا',
    albums: [{ n: 'نبض', y: 2023, g: 'الکترونیک', c: true, t: ['نبض', 'سیگنال', 'اتاق نور', 'امواج'] }],
  },
];

const DAY = 86400;
export function buildDemo(): RawTrack[] {
  const now = Math.floor(Date.now() / 1000);
  const out: RawTrack[] = [];
  let n = 1;
  const mk = (p: Partial<RawTrack> & { title: string }): RawTrack => {
    const clean = Object.fromEntries(
      Object.entries(p).filter(([k, v]) => v !== undefined && k !== 'id' && k !== 'key'),
    ) as Partial<RawTrack> & { title: string };
    const id = 'demo' + n;
    const seed = n * 7919;
    const duration = clean.duration ?? 50 + (seed % 70);
    const fileName = clean.fileName ?? `${clean.artist ? clean.artist + ' - ' : ''}${clean.title}.mp3`;
    const size = clean.size ?? Math.round(duration * 40000 + (seed % 9000));
    n++;
    return {
      artist: '',
      album: '',
      folder: 'Music/',
      year: 0,
      genre: '',
      added: now - ((seed % 300) + 8) * DAY,
      modified: now - ((seed % 300) + 8) * DAY,
      cover: 0,
      demo: true,
      hash: 'h' + id,
      ...clean,
      id,
      key: `${fileName}|${size}`,
      duration,
      fileName,
      size,
    } as RawTrack;
  };
  for (const a of CATALOG)
    for (const al of a.albums)
      for (const t of al.t)
        out.push(
          mk({
            title: t,
            artist: a.n,
            album: al.n,
            year: al.y,
            genre: al.g,
            folder: `Music/${a.n}/${al.n}/`,
            fileName: `${String(out.length + 1).padStart(2, '0')} - ${t}.mp3`,
            cover: al.c ? 1 : 0,
          }),
        );
  // تازه‌های هفته‌ی اخیر
  for (let i = 0; i < 3; i++) out[out.length - 1 - i].added = now - (i + 1) * DAY;

  const dup = out[0];
  // تکراری دقیق
  out.push(
    mk({ ...dup, folder: 'Download/', fileName: 'Shab-e-Barani.mp3', cover: 0 }),
    mk({ ...dup, folder: 'Telegram/Telegram Audio/', cover: 0 }),
  );
  // تکراری احتمالی (با اسم‌نویسی عربی و حجم متفاوت)
  out.push(
    mk({ title: 'شب بارانی', artist: 'آرش مهر', album: 'مهتاب', duration: dup.duration + 1, size: dup.size + 52311, folder: 'Music/Old/', fileName: 'shab barani (320).mp3', cover: 1, year: 2019 }),
  );
  // نام‌های عربی و نیم‌فاصله
  out.push(
    mk({ title: 'می خواهم تو را', artist: 'كوروش ايماني', album: 'غروب شيشه اي', folder: 'Download/', fileName: 'mikham to ra.mp3', cover: 0, year: 2015, genre: 'راک' }),
    mk({ title: 'کتاب ها و باران ٣', artist: 'پرستو شمس', album: 'نیمه‌شب', folder: 'Download/', fileName: 'ketabha.mp3', cover: 0, year: 2020, genre: 'جاز' }),
    mk({ title: 'آسمان   بی ستاره', artist: ' سارا کیان ', album: 'آینه', folder: 'Download/', fileName: 'asman.mp3', cover: 1, year: 2021, genre: 'سنتی' }),
  );
  // بدون تگ + واترمارک
  out.push(
    mk({ title: 'ماه گل - نگاه تو [www.mp3fa.com]', artist: '', album: '', folder: 'Telegram/Telegram Audio/', fileName: 'ماه گل - نگاه تو [www.mp3fa.com].mp3', cover: 0 }),
    mk({ title: '05_dele_man', artist: '', album: '', folder: 'Music/ترانه صبا/', fileName: '05_dele_man.mp3', cover: 0 }),
    mk({ title: 'بهار', artist: '', album: '', folder: 'Music/پرستو شمس/نیمه‌شب/', fileName: 'بهار - پرستو شمس.mp3', cover: 0 }),
  );
  // تگ خراب
  out.push(
    mk({ title: moji('شب تنهایی'), artist: moji('سارا کیان'), album: moji('آینه'), folder: 'Music/Old/', fileName: 'old_01.mp3', cover: 0 }),
    mk({ title: moji('دریا'), artist: moji('بهنام آریا'), album: '', folder: 'Music/Old/', fileName: 'old_02.mp3', cover: 1 }),
    mk({ title: '?????? ???', artist: 'کوروش ایمانی', album: '', folder: 'Music/Old/', fileName: 'old_03.mp3', cover: 0 }),
  );
  // یک فایل بلند (پادکست) برای تست سرعت
  out.push(mk({ title: 'پادکست شبانه - قسمت ۱', artist: 'رادیو شب', album: 'پادکست‌ها', duration: 120, folder: 'Podcasts/', fileName: 'ep01.mp3', cover: 1, genre: 'Podcast', year: 2024 }));
  return out;
}

// ---------- کاور نمایشی ----------
const coverCache = new Map<string, string>();
export function demoCover(seed: string): string {
  if (coverCache.has(seed)) return coverCache.get(seed)!;
  const c = document.createElement('canvas');
  c.width = c.height = 320;
  const g = c.getContext('2d')!;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 33 + seed.charCodeAt(i)) >>> 0;
  const h1 = h % 360;
  const h2 = (h1 + 50 + (h % 80)) % 360;
  const gr = g.createLinearGradient(0, 0, 320, 320);
  gr.addColorStop(0, `hsl(${h1} 80% 55%)`);
  gr.addColorStop(1, `hsl(${h2} 85% 30%)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 320, 320);
  g.globalAlpha = 0.22;
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.arc(((h >> (i * 3)) % 320), ((h >> (i * 2 + 1)) % 320), 40 + ((h >> i) % 90), 0, Math.PI * 2);
    g.fillStyle = i % 2 ? '#fff' : '#000';
    g.fill();
  }
  const url = c.toDataURL('image/jpeg', 0.8);
  coverCache.set(seed, url);
  return url;
}

// ---------- صدای نمایشی (WAV تولیدشده) ----------
const wavCache = new Map<string, string>();
export function demoWav(id: string, seconds: number): string {
  if (wavCache.has(id)) return wavCache.get(id)!;
  const sr = 8000;
  const n = Math.floor(sr * seconds);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed += id.charCodeAt(i);
  const root = 110 * Math.pow(2, (seed % 7) / 12);
  const scale = [0, 3, 5, 7, 10, 12, 15];
  const step = 0.42;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const k = Math.floor(t / step);
    const tt = t - k * step;
    const note = scale[(k * 3 + (seed % 5)) % scale.length] + (k % 8 === 7 ? 12 : 0);
    const f = root * 2 * Math.pow(2, note / 12);
    const env = Math.exp(-tt * 4.5) * Math.min(1, tt * 200);
    const pad = Math.sin(2 * Math.PI * root * t) * 0.18 + Math.sin(2 * Math.PI * root * 1.5 * t) * 0.1;
    const s = (Math.sin(2 * Math.PI * f * t) * 0.5 + Math.sin(2 * Math.PI * f * 2 * t) * 0.15) * env + pad;
    const fade = Math.min(1, t * 4, (seconds - t) * 4);
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s * 0.55 * fade)) * 32767, true);
  }
  const url = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  wavCache.set(id, url);
  return url;
}
