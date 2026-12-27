import { useRef, useState } from 'react';
import { ExternalLink, FileAudio, Mic, Music2, Settings2, Trash2 } from 'lucide-react';
import { Btn, Page } from '../components/ui';
import { MarqueeTitle } from '../components/MarqueeTitle';
import {
  enrichLinks, identifySample, isDirectLink, loadConfig, loadProviderConfig, loadHistory, openMusicLink, pickSample,
  recordSample, saveConfig, saveHistory, type AudioSample, type FinderConfig, type SongMatch,
} from '../lib/musicFinder';
import { isNative } from '../lib/plugin';

export default function MusicFinder() {
  const [config, setConfig] = useState<FinderConfig>(loadConfig);
  const [settings, setSettings] = useState(false);
  const [history, setHistory] = useState<SongMatch[]>(loadHistory);
  const [matches, setMatches] = useState<SongMatch[]>([]);
  const [busy, setBusy] = useState<'record' | 'file' | 'identify' | null>(null);
  const [message, setMessage] = useState('');
  const [offset, setOffset] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lastSample = useRef<AudioSample | null>(null);

  const update = (patch: Partial<FinderConfig>) => setConfig((c) => ({ ...c, ...patch }));
  const describeError = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message || e);
    if (msg.includes('network_timeout')) return 'زمان انتظار اتصال به سرویس تمام شد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.';
    if (msg.includes('network_reset')) return 'اتصال به سرویس قطع شد. اینترنت، VPN یا محدودیت شبکه را بررسی کنید و دوباره تلاش کنید.';
    if (msg.includes('network_dns')) return 'نشانی سرویس پیدا نشد. DNS و اینترنت را بررسی کنید.';
    if (msg.includes('network_tls')) return 'اتصال امن به سرویس برقرار نشد. ساعت گوشی و شبکه را بررسی کنید.';
    if (msg.includes('network_connect')) return 'اتصال به سرویس برقرار نشد. اینترنت را بررسی کنید.';
    if (msg.includes('cancel')) return 'انتخاب لغو شد.';
    if (msg.includes('permission')) return 'دسترسی میکروفون را در تنظیمات گوشی فعال کنید.';
    return 'خطا در تشخیص · ' + msg;
  };
  const processSample = async (sample: AudioSample) => {
    setBusy('identify');
    setMessage('');
    try {
      const identified = await identifySample(config, sample);
      const found = await enrichLinks(identified, config);
      setMatches(found);
      lastSample.current = null;
      if (!found.length) setMessage('آهنگی شناسایی نشد. بخش دیگری از آهنگ یا صدای واضح‌تری را امتحان کنید.');
      else {
        const merged = [...found, ...history].filter((x, i, all) =>
          all.findIndex((y) => y.title === x.title && y.artist === x.artist) === i).slice(0, 50);
        setHistory(merged); saveHistory(merged);
      }
    } catch (e) { setMessage(describeError(e)); }
  };
  const run = async (mode: 'record' | 'file', file?: File) => {
    if (busy) return;
    if (config.provider === 'acrcloud' && (!config.token.trim() || !config.secret.trim() || !config.host.trim())) {
      setSettings(true); setMessage('ابتدا اطلاعات ACRCloud را وارد کنید.'); return;
    }
    lastSample.current = null;
    setMessage(''); setMatches([]); setBusy(mode);
    try {
      const sample = mode === 'record' ? await recordSample() : await pickSample(offset, file);
      lastSample.current = sample;
      await processSample(sample);
    } catch (e) {
      setMessage(describeError(e));
    } finally { setBusy(null); }
  };
  const showFile = () => { if (isNative) void run('file'); else input.current?.click(); };
  const renderMatch = (m: SongMatch, i: number) => (
    <div key={m.artist + m.title + i} className="card mb-3 rounded-3xl p-4">
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/20 text-accent"><Music2 size={22} /></span>
        <div className="min-w-0 flex-1">
          <MarqueeTitle text={m.title} className="text-base font-bold" />
          <div className="truncate text-sm text-white/60">{m.artist || 'خواننده نامشخص'}</div>
          {m.album && <div className="truncate text-xs text-white/40">{m.album}</div>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(m.links).map(([name, url]) => (
          <button key={name} onClick={() => void openMusicLink(url)} className="flex items-center justify-between gap-2 rounded-xl bg-white/7 px-3 py-2 text-start">
            <span><span className="block text-sm font-bold">{name}</span><span className="text-[11px] text-white/45">{isDirectLink(name, url) ? 'لینک نتیجه' : 'جست‌وجو'}</span></span>
            <ExternalLink size={15} className="shrink-0 text-white/45" />
          </button>
        ))}
      </div>
      {Object.entries(m.alternatives || {}).map(([platform, links]) => links.length > 0 && (
        <div key={platform} className="mt-3 border-t border-white/10 pt-2">
          <div className="mb-1 text-xs font-bold text-white/60">{platform} · نتایج نزدیک</div>
          {links.map((link) => <button key={link.url} onClick={() => void openMusicLink(link.url)}
            className="flex w-full items-center gap-2 py-1.5 text-start text-sm text-accent">
            <ExternalLink size={14} className="shrink-0" /><span className="truncate">{link.title}</span>
          </button>)}
        </div>
      ))}
    </div>
  );

  return (
    <Page title="تشخیص آهنگ" subtitle="شناسایی موسیقی محیط و فایل">
      <div className="h-full overflow-y-auto px-5 pb-10 pt-2">
        <div className="google-frame"><div className="google-frame-inner p-4">
          <p className="mb-4 text-sm leading-7 text-white/65">۱۲ ثانیه از آهنگی که در محیط پخش می‌شود ضبط می‌شود و برای شناسایی به سرویس انتخابی ارسال می‌شود.</p>
          <div className="grid grid-cols-2 gap-3">
            <Btn variant="primary" disabled={!!busy} onClick={() => void run('record')}><Mic size={19} /> ضبط محیط</Btn>
            <Btn disabled={!!busy} onClick={showFile}><FileAudio size={19} /> انتخاب فایل</Btn>
          </div>
          <label className="mt-4 flex items-center justify-between gap-3 text-xs text-white/60">
            شروع نمونه از ثانیه
            <input type="number" min={0} max={86400} value={offset} onChange={(e) => setOffset(Math.max(0, Math.min(86400, Math.floor(Number(e.target.value) || 0))))}
              className="w-24 rounded-xl bg-white/8 px-3 py-2 text-center" />
          </label>
          <input ref={input} hidden type="file" accept="audio/*,video/*" onChange={(e) => {
            const file = e.target.files?.[0]; e.target.value = ''; if (file) void run('file', file);
          }} />
          {busy && <p className="mt-3 animate-pulse text-sm text-accent">{busy === 'record' ? 'در حال ضبط محیط…' : busy === 'file' ? 'در حال استخراج صدا…' : 'در حال شناسایی…'}</p>}
          {message && <p role="status" className="mt-3 text-sm text-amber">{message}</p>}
          {message && lastSample.current && !busy && <Btn className="mt-3" onClick={() => {
            const sample = lastSample.current;
            if (sample) void processSample(sample).finally(() => setBusy(null));
          }}>تلاش دوباره با همین نمونه</Btn>}
        </div></div>

        <button onClick={() => setSettings(!settings)} className="my-4 flex w-full items-center gap-2 rounded-2xl bg-white/6 px-4 py-3 text-sm font-bold">
          <Settings2 size={18} /> تنظیمات سرویس تشخیص
        </button>
        {settings && <div className="card mb-4 space-y-3 rounded-3xl p-4 text-sm">
          <label className="block">سرویس
            <select value={config.provider} onChange={(e) => {
              const provider = e.target.value as FinderConfig['provider'];
              try { saveConfig(config); } catch { /* storage unavailable */ }
              setConfig({ ...loadProviderConfig(provider), youtubeKey: config.youtubeKey, soundcloudToken: config.soundcloudToken });
            }}
              className="mt-1 block w-full rounded-xl bg-[#222230] p-3">
              <option value="audd">AudD</option><option value="acrcloud">ACRCloud</option>
            </select>
          </label>
          <label className="block">{config.provider === 'audd' ? 'API token' : 'Access key'}
            <input type="password" autoComplete="off" value={config.token} onChange={(e) => update({ token: e.target.value })}
              className="mt-1 block w-full rounded-xl bg-white/8 p-3" dir="ltr" />
          </label>
          {config.provider === 'acrcloud' && <>
            <label className="block">Access secret
              <input type="password" autoComplete="off" value={config.secret} onChange={(e) => update({ secret: e.target.value })}
                className="mt-1 block w-full rounded-xl bg-white/8 p-3" dir="ltr" />
            </label>
            <label className="block">Identification host
              <input value={config.host} placeholder="identify-eu-west-1.acrcloud.com" onChange={(e) => update({ host: e.target.value })}
                className="mt-1 block w-full rounded-xl bg-white/8 p-3" dir="ltr" />
            </label>
          </>}
          <details className="rounded-xl bg-white/5 p-3">
            <summary className="cursor-pointer font-bold">جست‌وجوی اختیاری پلتفرم‌ها</summary>
            <label className="mt-3 block">کلید YouTube Data API
              <input type="password" value={config.youtubeKey || ''} onChange={(e) => update({ youtubeKey: e.target.value })}
                className="mt-1 block w-full rounded-xl bg-white/8 p-3" dir="ltr" />
            </label>
            <label className="mt-3 block">توکن SoundCloud
              <input type="password" value={config.soundcloudToken || ''} onChange={(e) => update({ soundcloudToken: e.target.value })}
                className="mt-1 block w-full rounded-xl bg-white/8 p-3" dir="ltr" />
            </label>
            <p className="mt-2 text-xs leading-6 text-white/50">در صورت وارد کردن کلیدها، نتایج نزدیک هر پلتفرم هم جست‌وجو می‌شوند. توکن ساندکلاود ممکن است منقضی شود.</p>
          </details>
          <p className="text-xs leading-6 text-white/55">کلید روی همین دستگاه ذخیره می‌شود. بدون کلید AudD از سهمیه آزمایشی عمومی استفاده می‌شود که محدود و قابل تغییر است.</p>
          <button onClick={() => void openMusicLink(config.provider === 'audd' ? 'https://dashboard.audd.io/' : 'https://console.acrcloud.com/')}
            className="text-accent">دریافت کلید سرویس <ExternalLink size={13} className="inline" /></button>
          <Btn onClick={() => {
            try { saveConfig(config); setMessage('تنظیمات ذخیره شد.'); setSettings(false); }
            catch { setMessage('ذخیره تنظیمات انجام نشد.'); }
          }}>ذخیره تنظیمات</Btn>
        </div>}

        {!!matches.length && <><h2 className="mb-3 text-lg font-bold">نتیجه شناسایی</h2>{matches.map(renderMatch)}</>}
        {!!history.length && <>
          <div className="mb-3 mt-5 flex items-center justify-between">
            <h2 className="text-lg font-bold">تاریخچه</h2>
            <button onClick={() => { setHistory([]); saveHistory([]); }} className="flex items-center gap-1 text-xs text-white/50"><Trash2 size={15} /> پاک کردن</button>
          </div>
          {history.map(renderMatch)}
        </>}
      </div>
    </Page>
  );
}
