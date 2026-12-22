const FA = '۰۱۲۳۴۵۶۷۸۹';
export const toFa = (v: string | number) => String(v).replace(/\d/g, (d) => FA[+d]);
const nf = new Intl.NumberFormat('fa-IR');
export const fmtNum = (n: number) => nf.format(Math.round(n));

export function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return toFa((h > 0 ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0'));
}

export function fmtDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${fmtNum(h)} ساعت${m ? ` و ${fmtNum(m)} دقیقه` : ''}`;
  return `${fmtNum(Math.max(1, m))} دقیقه`;
}

export function fmtSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return toFa((bytes / 1024 ** 3).toFixed(1)).replace('.', '٫') + ' گیگابایت';
  if (bytes >= 1024 ** 2) return toFa((bytes / 1024 ** 2).toFixed(1)).replace('.', '٫') + ' مگابایت';
  return fmtNum(bytes / 1024) + ' کیلوبایت';
}

export function fmtAgo(ts: number): string {
  if (!ts) return 'هرگز';
  const d = Math.floor((Date.now() - ts) / 86400000);
  if (d <= 0) return 'امروز';
  if (d === 1) return 'دیروز';
  if (d < 30) return `${fmtNum(d)} روز پیش`;
  if (d < 365) return `${fmtNum(Math.floor(d / 30))} ماه پیش`;
  return `${fmtNum(Math.floor(d / 365))} سال پیش`;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'شب بخیر';
  if (h < 11) return 'صبح بخیر';
  if (h < 16) return 'ظهر بخیر';
  if (h < 19) return 'عصر بخیر';
  return 'شب بخیر';
}

export const collator = new Intl.Collator('fa', { numeric: true, sensitivity: 'base' });

export function hashHue(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
