import { MarqueeTitle } from '../components/MarqueeTitle';
import { useMemo, useState } from 'react';
import {
  ArrowLeft, BadgeCheck, Copy, Download, FileWarning, ImageOff, Languages, Loader2, RotateCcw, ScanSearch, ShieldCheck, Tag, Trash2, Wand2, Type,
} from 'lucide-react';
import { Btn, Cover, Page, VList, Empty, SectionTitle } from '../components/ui';
import { useLib } from '../store/library';
import { useUI } from '../store/ui';
import { analyze, pickKeeper, type NameFix, type Report } from '../lib/doctor';
import { fmtAgo, fmtNum, fmtSize } from '../lib/format';
import { coverPathOf } from '../store/library';
import { saveText } from './Detail';
import type { Edit, Track } from '../lib/types';

export function useReport(): Report {
  const tracks = useLib((s) => s.tracks);
  const hashes = useLib((s) => s.hashes);
  return useMemo(() => analyze(tracks, hashes), [tracks, hashes]);
}

function Stat({ icon, n, label, tone, onClick }: { icon: React.ReactNode; n: number; label: string; tone: string; onClick: () => void }) {
  const ok = n === 0;
  return (
    <button onClick={onClick} className="card relative overflow-hidden rounded-3xl p-4 text-start active:scale-[0.97] transition">
      <div className="mb-4 grid h-10 w-10 place-items-center rounded-2xl" style={{ background: ok ? 'rgba(45,226,176,.15)' : tone + '26', color: ok ? '#2de2b0' : tone }}>
        {ok ? <BadgeCheck size={21} /> : icon}
      </div>
      <div className="text-[28px] font-black leading-none tabular-nums">{fmtNum(n)}</div>
      <div className="mt-1.5 text-[13px] font-semibold text-white/65">{label}</div>
    </button>
  );
}

export default function Doctor() {
  const r = useReport();
  const hashing = useLib((s) => s.hashing);
  const backups = useLib((s) => s.backups);
  const hashes = useLib((s) => s.hashes);
  const pending = useLib((s) => s.coversPending);
  const ui = useUI.getState();
  const hashed = Object.keys(hashes).length > 0;

  const fixAllSafe = () => {
    const patches: Record<string, Edit> = {};
    const add = (t: Track, p: Edit) => (patches[t.key] = { ...patches[t.key], ...p });
    for (const b of r.broken) if (Object.keys(b.patch).length) add(b.track, b.patch);
    for (const p of r.persian) add(p.track, p.patch);
    for (const g of r.noTags) if (Object.keys(g.guess).length) add(g.track, { ...g.guess, ...(patches[g.track.key] || {}) });
    const n = Object.keys(patches).length;
    if (!n) return ui.toast('مورد امنی برای اصلاح نبود', 'warn');
    useLib.getState().applyBatch(patches, `اصلاح خودکار ${n} آهنگ`);
    ui.toast(`${fmtNum(n)} آهنگ اصلاح شد (بکاپ گرفته شد)`);
  };

  return (
    <div className="h-full overflow-y-auto px-5 pb-44 pt-4">
      <div className="flex items-center gap-2">
        <h1 className="text-[26px] font-black">دکتر کتابخانه</h1>
        <span className="rounded-full bg-mint/15 px-2.5 py-1 text-[11px] font-bold text-mint">آفلاین</span>
      </div>
      <p className="text-xs text-white/45">تشخیص و درمان مشکلات کتابخانه‌ی فارسی؛ بدون اینترنت</p>

      <div className="mt-4 overflow-hidden rounded-[28px] p-5" style={{ background: 'linear-gradient(135deg, rgba(45,226,176,.16), rgba(143,115,255,.2))', border: '1px solid rgba(255,255,255,.09)' }}>
        <div className="flex items-center gap-4">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/12 text-2xl font-black">{fmtNum(r.health)}</div>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-extrabold">{r.health >= 85 ? 'کتابخانه در وضعیت عالی است' : r.health >= 60 ? 'نیاز به کمی رسیدگی دارد' : 'نیاز به درمان جدی دارد'}</div>
            <p className="mt-1.5 text-[13px] leading-7 text-white/70">
              {fmtNum(r.dupFiles)} فایل تکراری، {fmtNum(r.noCover.length)} فایل بدون کاور، {fmtNum(r.persian.length)} نام فارسی ناهماهنگ
            </p>
          </div>
        </div>
        <div className="mt-4 flex gap-2.5">
          <Btn variant="primary" className="flex-1 !py-2.5 text-sm" onClick={fixAllSafe}><Wand2 size={17} /> اصلاح خودکار موارد امن</Btn>
          <Btn className="!px-4 !py-2.5 text-sm" onClick={() => useLib.getState().hashAll()} disabled={!!hashing}>
            {hashing ? <Loader2 size={17} className="animate-spin" /> : <ScanSearch size={17} />}
            {hashing ? `${fmtNum(hashing.done)}/${fmtNum(hashing.total)}` : hashed ? 'اسکن مجدد' : 'اسکن عمیق'}
          </Btn>
        </div>
        {hashing && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-mint transition-all" style={{ width: `${(hashing.done / hashing.total) * 100}%` }} /></div>
        )}
        {!hashed && !hashing && <p className="mt-3 text-[11.5px] leading-6 text-white/55">برای پیدا کردن تکراری‌های واقعی (بر پایه‌ی محتوای فایل، نه اسم)، «اسکن عمیق» را بزنید.</p>}
        {pending > 0 && <p className="mt-2 text-[11.5px] text-amber">در حال استخراج کاورهای داخل فایل‌ها… ({fmtNum(pending)} باقی‌مانده)</p>}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Stat icon={<Copy size={21} />} n={r.dupFiles + r.dupLikely.length} label="فایل تکراری" tone="#ff5c7a" onClick={() => ui.open('doctorCat', { cat: 'dup' })} />
        <Stat icon={<ImageOff size={21} />} n={r.noCover.length} label="بدون کاور" tone="#ffb547" onClick={() => ui.open('doctorCat', { cat: 'cover' })} />
        <Stat icon={<Tag size={21} />} n={r.noTags.length} label="بدون تگ / نام فایل‌گونه" tone="#8f73ff" onClick={() => ui.open('doctorCat', { cat: 'tags' })} />
        <Stat icon={<FileWarning size={21} />} n={r.broken.length} label="تگ خراب" tone="#ff4d9d" onClick={() => ui.open('doctorCat', { cat: 'broken' })} />
        <Stat icon={<Languages size={21} />} n={r.persian.length} label="نام فارسی ناهماهنگ" tone="#22d3ee" onClick={() => ui.open('doctorCat', { cat: 'persian' })} />
        <div className="card flex flex-col justify-between rounded-3xl p-4">
          <ShieldCheck className="text-mint" size={24} />
          <p className="mt-3 text-[11.5px] leading-6 text-white/55">فایل‌های شما هرگز دست‌کاری نمی‌شوند. اصلاحات در پایگاه‌داده‌ی برنامه ذخیره و قبل از هر تغییر بکاپ گرفته می‌شود.</p>
        </div>
      </div>

      <SectionTitle
        action={
          <button onClick={() => void saveText(`nava-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ edits: useLib.getState().edits, playlists: useLib.getState().playlists, smart: useLib.getState().smart, stats: useLib.getState().stats, favs: useLib.getState().favs }, null, 1))} className="flex items-center gap-1.5 rounded-full bg-white/8 px-3 py-1.5 text-xs font-bold">
            <Download size={14} /> خروجی بکاپ
          </button>
        }
      >
        نسخه‌های پشتیبان
      </SectionTitle>
      {backups.length === 0 ? (
        <p className="card rounded-2xl p-4 text-center text-sm text-white/45">هنوز بکاپی نیست؛ با اولین اصلاح خودکار ساخته می‌شود.</p>
      ) : (
        <div className="space-y-2">
          {backups.map((b) => (
            <div key={b.id} className="card flex items-center gap-3 rounded-2xl p-3.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{b.label}</div>
                <div className="text-xs text-white/45">{fmtAgo(b.at)} • {fmtNum(Object.keys(b.edits).length)} ویرایش</div>
              </div>
              <button onClick={() => { useLib.getState().restoreBackup(b.id); ui.toast('بازگردانی شد'); }} className="flex items-center gap-1.5 rounded-full bg-white/9 px-3.5 py-2 text-xs font-bold">
                <RotateCcw size={14} /> بازگردانی
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================== صفحه‌ی جزئیات هر دسته ================== */
export function DoctorCat({ cat }: { cat: 'dup' | 'cover' | 'tags' | 'broken' | 'persian' }) {
  const r = useReport();
  const titles = { dup: 'فایل‌های تکراری', cover: 'بدون کاور', tags: 'بدون تگ', broken: 'تگ‌های خراب', persian: 'نام‌های فارسی ناهماهنگ' };
  return (
    <Page title={titles[cat]}>
      {cat === 'dup' && <DupView r={r} />}
      {cat === 'cover' && <CoverView r={r} />}
      {cat === 'tags' && (
        <FixView
          items={r.noTags.filter((x) => Object.keys(x.guess).length).map((x) => ({ track: x.track, patch: x.guess, before: x.track.title, after: [x.guess.artist, x.guess.title].filter(Boolean).join(' – ') || (x.guess.album ?? '') }))}
          label="حدس از نام فایل/پوشه"
          rest={r.noTags.filter((x) => !Object.keys(x.guess).length).map((x) => x.track)}
        />
      )}
      {cat === 'broken' && (
        <FixView
          items={r.broken.filter((x) => Object.keys(x.patch).length)}
          label="بازیابی کدگذاری"
          rest={r.broken.filter((x) => !Object.keys(x.patch).length).map((x) => x.track)}
        />
      )}
      {cat === 'persian' && <FixView items={r.persian} label="ی/ک، رقم، نیم‌فاصله، فاصله‌ی اضافه" />}
    </Page>
  );
}

function FixView({ items, label, rest }: { items: NameFix[]; label: string; rest?: Track[] }) {
  const ui = useUI.getState();
  const applyAll = () => {
    const p: Record<string, Edit> = {};
    for (const i of items) p[i.track.key] = i.patch;
    useLib.getState().applyBatch(p, `${label} (${items.length})`);
    ui.toast(`${fmtNum(items.length)} مورد اصلاح شد`);
  };
  const header = (
    <div className="pb-3 pt-1">
      <Btn variant="primary" className="w-full" disabled={!items.length} onClick={applyAll}>
        <Wand2 size={18} /> اصلاح همه‌ی {fmtNum(items.length)} مورد
      </Btn>
      <p className="mt-2 text-center text-xs text-white/40">{label} • قبل از اعمال، بکاپ گرفته می‌شود</p>
    </div>
  );
  return (
    <VList
      items={items}
      rowH={92}
      header={header}
      empty={<Empty icon={<BadgeCheck size={34} />} title="همه‌چیز مرتب است" />}
      render={(i) => (
        <div className="card flex h-[84px] items-center gap-3 rounded-2xl px-3">
          <Cover track={i.track} size={46} radius={12} />
          <div className="min-w-0 flex-1 text-sm">
            <div dir="auto" className="truncate text-xs text-red-300/80 line-through decoration-red-300/40 text-start">{i.before || '—'}</div>
            <div dir="auto" className="mt-1 truncate font-bold text-mint text-start">{i.after || '—'}</div>
            <div dir="auto" className="truncate text-[11px] text-white/35 text-start">{i.track.fileName}</div>
          </div>
          <button
            onClick={() => { useLib.getState().applyBatch({ [i.track.key]: i.patch }, 'اصلاح یک آهنگ'); }}
            className="grid h-10 w-10 place-items-center rounded-full bg-mint/15 text-mint" aria-label="اعمال"
          >
            <Type size={18} />
          </button>
        </div>
      )}
      bottomPad={rest?.length ? 20 : 40}
    />
  );
}

function CoverView({ r }: { r: Report }) {
  const ui = useUI.getState();
  const fillable = useMemo(() => {
    const lib = useLib.getState();
    const out: Record<string, string> = {};
    for (const t of r.noCover) {
      const sib = lib.tracks.find((x) => x.id !== t.id && coverPathOf(x) && (t.album ? x.album === t.album && x.artist === t.artist : x.folder === t.folder));
      if (sib) out[t.key] = coverPathOf(sib);
    }
    return out;
  }, [r.noCover]);
  const n = Object.keys(fillable).length;
  const header = (
    <div className="pb-3 pt-1">
      <Btn variant="primary" className="w-full" disabled={!n} onClick={() => {
        const p: Record<string, Edit> = {};
        for (const [k, v] of Object.entries(fillable)) p[k] = { cover: v };
        useLib.getState().applyBatch(p, `کپی کاور هم‌آلبومی (${n})`);
        ui.toast(`کاور ${fmtNum(n)} آهنگ از همسایه‌هایشان کپی شد`);
      }}>
        <Wand2 size={18} /> کپی کاور از آهنگ‌های هم‌آلبوم/هم‌پوشه ({fmtNum(n)})
      </Btn>
      <p className="mt-2 text-center text-xs text-white/40">کاورهای داخل فایل و عکس‌های داخل پوشه خودکار بررسی شده‌اند</p>
    </div>
  );
  return (
    <VList
      items={r.noCover}
      rowH={68}
      header={header}
      empty={<Empty icon={<BadgeCheck size={34} />} title="همه‌ی آهنگ‌ها کاور دارند" />}
      render={(t) => (
        <button onClick={() => ui.open('coverEditor', { id: t.id })} className="flex h-16 w-full items-center gap-3 rounded-2xl px-2 text-start active:bg-white/5">
          <Cover track={t} size={48} />
          <div className="min-w-0 flex-1">
            <MarqueeTitle text={t.title} className="text-[15px] font-semibold" />
            <div dir="auto" className="truncate text-xs text-white/45 text-start">{t.folder}</div>
          </div>
          {fillable[t.key] && <span className="rounded-full bg-mint/15 px-2 py-1 text-[10.5px] font-bold text-mint">کاور هم‌آلبوم موجود</span>}
          <ArrowLeft size={18} className="text-white/30" />
        </button>
      )}
    />
  );
}

function DupView({ r }: { r: Report }) {
  const ui = useUI.getState();
  const stats = useLib((s) => s.stats);
  const hashed = useLib((s) => Object.keys(s.hashes).length > 0);
  const [tab, setTab] = useState<'exact' | 'likely'>('exact');
  const groups = (tab === 'exact' ? r.dupExact : r.dupLikely).slice(0, 150);
  const plays = (t: Track) => stats[t.key]?.plays || 0;
  const extrasAll = r.dupExact.flatMap((g) => g.tracks.filter((t) => t.id !== pickKeeper(g, plays).id).map((t) => t.id));
  return (
    <div className="h-full overflow-y-auto px-4 pb-24">
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-white/6 p-1">
        {([['exact', `دقیقاً یکسان (${fmtNum(r.dupExact.length)})`], ['likely', `احتمالاً یکی (${fmtNum(r.dupLikely.length)})`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-xl py-2 text-[13px] font-bold ${tab === k ? 'bg-white text-black' : 'text-white/60'}`}>{l}</button>
        ))}
      </div>
      {tab === 'exact' && !hashed && <p className="card mb-3 rounded-2xl p-4 text-sm leading-7 text-white/60">برای تشخیص تکراری‌های دقیق، در صفحه‌ی دکتر «اسکن عمیق» را اجرا کنید. این کار محتوای فایل‌های هم‌حجم را مقایسه می‌کند.</p>}
      {tab === 'exact' && extrasAll.length > 0 && (
        <Btn variant="danger" className="mb-3 w-full" onClick={() => ui.open('confirmDelete', { ids: extrasAll })}>
          <Trash2 size={18} /> حذف {fmtNum(extrasAll.length)} نسخه‌ی اضافه (نگه‌داشتن بهترین)
        </Btn>
      )}
      {groups.length === 0 && <Empty icon={<BadgeCheck size={34} />} title="تکراری پیدا نشد" />}
      {groups.map((g) => {
        const keep = pickKeeper(g, plays);
        return (
          <div key={g.id} className="card mb-3 rounded-3xl p-3">
            <MarqueeTitle text={g.tracks[0].title} className="mb-2 px-1 text-sm font-extrabold" />
            {g.tracks.map((t) => (
              <div key={t.id} className="flex items-center gap-3 rounded-2xl p-1.5">
                <Cover track={t} size={42} radius={12} />
                <div className="min-w-0 flex-1">
                  <div dir="auto" className="truncate text-xs text-start text-white/70">{t.folder}{t.fileName}</div>
                  <div className="text-[11px] text-white/40">{fmtSize(t.size)} • {fmtNum(plays(t))} پخش</div>
                </div>
                {t.id === keep.id ? (
                  <span className="rounded-full bg-mint/15 px-2.5 py-1 text-[11px] font-bold text-mint">نگه‌دار</span>
                ) : (
                  <button onClick={() => ui.open('confirmDelete', { ids: [t.id] })} className="grid h-9 w-9 place-items-center rounded-full bg-red-500/15 text-red-400" aria-label="حذف"><Trash2 size={16} /></button>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
