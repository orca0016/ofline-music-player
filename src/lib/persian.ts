// ابزارهای تمیزکاری متن فارسی و حدس زدن اطلاعات از نام فایل/پوشه

const ARABIC_DIGITS = /[٠-٩]/g;
const WATERMARK =
  /(?:https?:\/\/)?(?:www\.)?[a-z0-9][a-z0-9-]*\.(?:com|ir|net|org|info|biz|me|co)(?:\/\S*)?/gi;
const WATERMARK_WORDS = /\b(?:radio\s?javan|mp3fa|nex1music|downloaded from|bia2music|ahang\s?fa)\b/gi;
const DIAC_TATWEEL = /[\u0640]/g;

export function normalizeFa(input: string): string {
  let s = input;
  s = s
    .replace(/ي/g, 'ی')
    .replace(/ى/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ە/g, 'ه')
    .replace(DIAC_TATWEEL, '')
    .replace(ARABIC_DIGITS, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 0x06f0));
  return s;
}

/** اصلاح نیم‌فاصله: «می خواهم» → «می‌خواهم»، «کتاب ها» → «کتاب‌ها» */
export function fixZwnj(s: string): string {
  let r = s;
  r = r.replace(/(^|\s)(ن?می)\s+(?=[آ-ی])/g, '$1$2\u200c');
  r = r.replace(/([آ-ی])\s+(ها|های|تر|ترین|تری)(?=\s|$|[.,،)\]-])/g, '$1\u200c$2');
  r = r.replace(/\u200c{2,}/g, '\u200c').replace(/\u200c\s+/g, ' ').replace(/\s+\u200c/g, ' ');
  r = r.replace(/^\u200c|\u200c$/g, '');
  return r;
}

export function cleanSpaces(s: string): string {
  return s
    .replace(/_/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([)\]،,.!؟:])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .trim();
}

export function stripWatermark(s: string): string {
  return s.replace(WATERMARK, '').replace(WATERMARK_WORDS, '').replace(/[-–—|]\s*$/g, '');
}

/** پاک‌سازی کامل یک نام: ی/ک، رقم، نیم‌فاصله، فاصله‌های اضافه، تبلیغات */
export function cleanName(s: string): string {
  if (!s) return s;
  return cleanSpaces(fixZwnj(normalizeFa(stripWatermark(s))));
}

// ---------- تگ‌های خراب (mojibake) ----------
let cp1252: Map<string, number> | null = null;
function getCp1252() {
  if (cp1252) return cp1252;
  cp1252 = new Map();
  try {
    const d = new TextDecoder('windows-1252');
    for (let b = 0x80; b <= 0xff; b++) cp1252.set(d.decode(Uint8Array.of(b)), b);
  } catch {
    /* ignore */
  }
  return cp1252;
}

function toBytes(s: string): Uint8Array | null {
  const map = getCp1252();
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c < 0x80) out.push(c);
    else if (map.has(ch)) out.push(map.get(ch)!);
    else if (c <= 0xff) out.push(c);
    else return null;
  }
  return Uint8Array.from(out);
}

const arabicLetters = (s: string) => (s.match(/[\u0600-\u06FF]/g) || []).length;
const letters = (s: string) => (s.match(/[\p{L}]/gu) || []).length;

export function looksBroken(s: string): boolean {
  if (!s) return false;
  if (/\uFFFD/.test(s) || /\?{2,}/.test(s)) return true;
  return /[\u00C0-\u00FF]{2,}/.test(s) && arabicLetters(s) === 0;
}

/** تلاش برای بازگردانی تگ‌هایی که با کدگذاری اشتباه خوانده شده‌اند (مثل ÇíäÇ → آینا) */
export function fixMojibake(s: string): string | null {
  if (!s || !/[\u0080-\u00FF\u2018-\u203A\u0152\u0153\u0160\u0161\u017D\u017E\u0178\u0192\u02C6\u02DC]/.test(s)) return null;
  if (arabicLetters(s) > 0) return null;
  const bytes = toBytes(s);
  if (!bytes) return null;
  try {
    const u = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (arabicLetters(u) >= 2 && arabicLetters(u) / Math.max(1, letters(u)) > 0.5) return normalizeFa(u);
  } catch {
    /* not utf8 */
  }
  try {
    const a = new TextDecoder('windows-1256').decode(bytes);
    if (arabicLetters(a) >= 2 && arabicLetters(a) / Math.max(1, letters(a)) > 0.6) return normalizeFa(a);
  } catch {
    /* unsupported */
  }
  return null;
}

// ---------- حدس از نام فایل و پوشه ----------
const GENERIC_FOLDERS = new Set(
  [
    'music', 'musics', 'download', 'downloads', 'telegram', 'telegram audio', 'audio', 'audios', 'documents',
    'bluetooth', 'sounds', 'whatsapp audio', 'media', 'sdcard', 'storage', 'emulated', '0', 'dcim', 'songs',
    'android', 'data', 'files', 'pictures', 'recordings', 'voice recorder', 'آهنگ', 'آهنگ ها', 'موزیک', 'دانلود',
    'تلگرام', 'ahang', 'ahanghaa', 'mp3',
  ].map((x) => x.toLowerCase()),
);

export interface Guess {
  artist?: string;
  title?: string;
  album?: string;
}

export function folderParts(folder: string): string[] {
  return folder
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p && !GENERIC_FOLDERS.has(p.toLowerCase()));
}

export function folderLabel(folder: string): string {
  const parts = folder.split('/').filter(Boolean);
  return parts[parts.length - 1] || 'ریشه';
}

export function guessFromFile(fileName: string, folder: string): Guess {
  let base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
  base = cleanName(base.replace(/[_]+/g, ' '));
  base = base.replace(/^\s*\d{1,3}\s*[-.)_]\s*/, '').replace(/\s*[\[(]\s*\d{2,3}\s*(?:kbps)?\s*[\])]\s*$/i, '').trim();
  const parts = base.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
  const g: Guess = {};
  if (parts.length >= 2) {
    g.artist = parts[0];
    g.title = parts.slice(1).join(' - ');
  } else if (parts.length === 1) {
    g.title = parts[0];
  }
  const fp = folderParts(folder);
  const folderArtist = fp.length >= 2 ? fp[fp.length - 2] : fp[0];
  if (g.artist && g.title && folderArtist && normKey(folderArtist) !== normKey(g.artist) && normKey(folderArtist) === normKey(g.title)) {
    [g.artist, g.title] = [g.title, g.artist]; // «آهنگ - خواننده» وارونه
  }
  if (fp.length >= 2) {
    if (!g.artist) g.artist = fp[fp.length - 2];
    g.album = fp[fp.length - 1];
  } else if (fp.length === 1) {
    if (!g.artist) g.artist = fp[0];
  }
  return g;
}

export const isUnknown = (s: string) =>
  !s || /^<?unknown>?$/i.test(s.trim()) || /^(ناشناس|نامشخص)$/.test(s.trim());

export function normKey(s: string): string {
  return normalizeFa(s)
    .toLowerCase()
    .replace(/[\u200c\s_\-–—.,،()[\]'"!؟?]+/g, '')
    .replace(/[\u064B-\u0652]/g, '');
}
