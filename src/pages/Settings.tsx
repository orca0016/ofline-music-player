import { useEffect, useMemo, useState } from 'react';
import { useResolvedTheme } from '../lib/appearance';
import { BatteryCharging, Database, Download, FolderSearch, HardDrive, ListMusic, Loader2, RefreshCcw, Speaker, Timer, Trash2, FolderCog, Radar, Info } from 'lucide-react';
import { Row, SectionTitle, Sheet, Switch, Chip } from '../components/ui';
import { useLib } from '../store/library';
import { useUI } from '../store/ui';
import { Native, isNative } from '../lib/plugin';
import { engine } from '../lib/engine';
import { fmtNum } from '../lib/format';
import { exportM3U } from './Detail';

export function FoldersSheet() {
  const raw = useLib((s) => s.raw);
  const excluded = useLib((s) => s.settings.excluded);
  const folders = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of raw) m.set(r.folder, (m.get(r.folder) || 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [raw]);
  const isEx = (f: string) => excluded.some((e) => f.startsWith(e));
  const toggle = (f: string, on: boolean) => {
    const next = on ? excluded.filter((e) => e !== f && !f.startsWith(e)) : [...excluded, f];
    useLib.getState().updateSettings({ excluded: next });
  };
  return (
    <Sheet title="پوشه‌های موسیقی" tall>
      <p className="mb-3 text-xs leading-6 text-white/45">پوشه‌هایی که خاموش باشند (مثل ضبط‌های واتس‌اپ یا زنگ‌ها) در کتابخانه نمایش داده نمی‌شوند.</p>
      {folders.map(([f, n]) => (
        <div key={f} className="flex items-center gap-3 rounded-2xl px-2 py-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/7"><FolderSearch size={18} /></span>
          <div className="min-w-0 flex-1">
            <div dir="auto" className="truncate text-sm font-semibold text-start">{f || '/'}</div>
            <div className="text-xs text-white/40">{fmtNum(n)} فایل</div>
          </div>
          <Switch on={!isEx(f)} onChange={(v) => toggle(f, v)} />
        </div>
      ))}
    </Sheet>
  );
}

export default function Settings() {
  const settings = useLib((s) => s.settings);
  const resolvedTheme = useResolvedTheme();
  const scanning = useLib((s) => s.scanning);
  const total = useLib((s) => s.raw.length);
  const demo = useLib((s) => s.demoMode);
  const [battery, setBattery] = useState<boolean | null>(null);
  const ui = useUI.getState();

  useEffect(() => {
    if (!isNative) return;
    const load = () => Native.batteryStatus().then((b) => setBattery(b.ignoring)).catch(() => {});
    load();
    const f = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  return (
    <div className="h-full overflow-y-auto px-5 pb-44 pt-4">
      <h1 className="text-[26px] font-black">تنظیمات</h1>
      <p className="text-xs text-white/45">همه‌چیز آفلاین، بدون حساب کاربری و بدون ردیابی</p>

      <SectionTitle>ظاهر</SectionTitle>
      <div className="card rounded-3xl p-4">
        <div className="mb-3 text-sm font-bold">تم برنامه</div>
        <div className="flex gap-2">
          {([['dark', 'تیره'], ['light', 'روشن'], ['system', 'سیستم']] as const).map(([key, label]) => (
            <Chip key={key} active={(settings.theme || 'dark') === key} onClick={() => useLib.getState().updateSettings({ theme: key })}>{label}</Chip>
          ))}
        </div>
        <p className="mt-2 text-xs text-white/50">تم فعلی {resolvedTheme === 'light' ? 'روشن' : 'تیره'} است</p>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
          <div><div className="text-sm font-bold">نور هماهنگ با موسیقی</div>
            <p className="text-xs text-white/50">نمایش ستون‌های نور در پلیر</p></div>
          <Switch on={settings.soundLights !== false} onChange={v => useLib.getState().updateSettings({ soundLights: v })} />
        </div>
      </div>
      <SectionTitle>پخش</SectionTitle>
      <div className="card rounded-3xl p-1.5">
        <Row icon={<Speaker size={20} />} title="خروجی صدا" desc="بلندگو، هدفون، بلوتوث، USB…" onClick={() => ui.open('output')} />
        <Row icon={<Timer size={20} />} title="تایمر خواب" desc="توقف خودکار با کاهش نرم صدا" onClick={() => ui.open('sleep')} />
      </div>

      <SectionTitle>پخش در پس‌زمینه و صفحه‌ی خاموش</SectionTitle>
      <div className="card rounded-3xl p-1.5">
        <Row
          icon={<BatteryCharging size={20} />}
          title="استثنا از بهینه‌سازی باتری"
          desc={isNative ? (battery ? 'فعال است؛ پخش با خاموش شدن صفحه قطع نمی‌شود ✅' : 'برای پخش بی‌وقفه در بعضی گوشی‌ها (شیائومی، سامسونگ، آنر) این گزینه را روشن کنید') : 'فقط در نسخه‌ی اندروید'}
          onClick={isNative ? () => void Native.openBatterySettings() : undefined}
          right={isNative ? <span className={`rounded-full px-3 py-1 text-xs font-bold ${battery ? 'bg-mint/15 text-mint' : 'bg-amber/15 text-amber'}`}>{battery ? 'فعال' : 'تنظیم'}</span> : undefined}
        />
        <p className="px-4 pb-3 pt-1 text-[11.5px] leading-6 text-white/40">پخش با یک سرویس پیش‌زمینه‌ی رسمی (Media3) انجام می‌شود: اعلان کنترل، قفل‌صفحه، هدست بلوتوثی و ویجت صفحه‌ی اصلی.</p>
      </div>

      <SectionTitle>کتابخانه</SectionTitle>
      <div className="card rounded-3xl p-1.5">
        <Row
          icon={scanning ? <Loader2 size={20} className="animate-spin" /> : <RefreshCcw size={20} />}
          title="اسکن دوباره"
          desc={`${fmtNum(total)} فایل در کتابخانه • هر بار که برنامه باز می‌شود خودکار اسکن می‌شود`}
          onClick={() => (isNative ? void useLib.getState().scan() : ui.toast('در نسخه‌ی مرورگر از «افزودن آهنگ» استفاده کنید', 'warn'))}
        />
        <Row
          icon={<Radar size={20} />}
          title="اسکن عمیق حافظه"
          desc="فایل‌های جدیدی که هنوز در گالری سیستم ثبت نشده‌اند را هم پیدا می‌کند"
          onClick={() => (isNative ? void useLib.getState().scan({ deep: true }) : undefined)}
        />
        <Row icon={<FolderCog size={20} />} title="پوشه‌های موسیقی" desc="انتخاب پوشه‌هایی که نمایش داده شوند" onClick={() => ui.open('folders')} />
        <div className="px-3 pb-3 pt-2">
          <div className="mb-2 text-[15px] font-semibold">نادیده گرفتن فایل‌های کوتاه‌تر از</div>
          <div className="flex gap-2 overflow-x-auto">
            {[0, 15, 30, 60, 120].map((s) => (
              <Chip key={s} active={settings.minDuration === s} onClick={() => useLib.getState().updateSettings({ minDuration: s })}>
                {s === 0 ? 'همه' : `${fmtNum(s)} ثانیه`}
              </Chip>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] text-white/40">برای حذف پیام‌های صوتی و صداهای کوتاه از کتابخانه</p>
        </div>
      </div>

      <SectionTitle>داده‌ها</SectionTitle>
      <div className="card rounded-3xl p-1.5">
        <Row icon={<ListMusic size={20} />} title="خروجی M3U از کل کتابخانه" desc="مسیرهای نسبی؛ برای جابه‌جایی کتابخانه" onClick={() => void exportM3U('نوا - کل کتابخانه', useLib.getState().tracks.map((t) => t.key))} />
        <Row icon={<Download size={20} />} title="خروجی پلی‌لیست‌ها و ویرایش‌ها" desc="فایل JSON قابل نگهداری" onClick={() => { const s = useLib.getState(); void import('./Detail').then((m) => m.saveText('nava-data.json', JSON.stringify({ playlists: s.playlists, smart: s.smart, edits: s.edits, stats: s.stats, favs: s.favs }, null, 1))); }} />
        <Row danger icon={<Trash2 size={20} />} title="ریست آمار پخش" desc="تعداد دفعات پخش همه‌ی آهنگ‌ها صفر می‌شود" onClick={() => { useLib.getState().resetStats(); ui.toast('آمار صفر شد'); }} />
      </div>

      <SectionTitle>درباره</SectionTitle>
      <div className="card rounded-3xl p-1.5">
        <Row icon={<Database size={20} />} title="نوا — پخش‌کننده‌ی آفلاین فارسی" desc={`نسخه ۱٫۰ • ${engine.kind === 'native' ? 'موتور پخش بومی Media3/ExoPlayer' : 'نسخه‌ی مرورگر'}${demo ? ' • داده‌ی نمایشی' : ''}`} />
        <Row icon={<HardDrive size={20} />} title="حریم خصوصی" desc="هیچ داده‌ای از گوشی خارج نمی‌شود. برنامه هیچ ارتباط شبکه‌ای ندارد و حسابی نمی‌خواهد." />
        <Row icon={<Info size={20} />} title="نکته‌ی ویرایش" desc="تغییر نام و کاور در پایگاه‌داده‌ی برنامه ذخیره می‌شود و فایل‌های اصلی دست‌نخورده می‌مانند." />
      </div>
    </div>
  );
}
