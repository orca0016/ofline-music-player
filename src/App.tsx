import { useEffect, useRef, useState } from 'react';
import { useAppearance } from './lib/appearance';
import { BellRing, Home as HomeIcon, Library as LibIcon, ListMusic, Settings as SettingsIcon, ShieldCheck, Stethoscope, Music4 } from 'lucide-react';
import Home from './pages/Home';
import Library from './pages/Library';
import Lists from './pages/Lists';
import Doctor from './pages/Doctor';
import Settings from './pages/Settings';
import { MiniPlayer } from './components/Player';
import { LayerHost } from './components/LayerHost';
import { Btn } from './components/ui';
import { useLib } from './store/library';
import { usePlayer, startPlayerSync } from './store/player';
import { initHistory, useUI, type Tab } from './store/ui';
import { engine } from './lib/engine';
import { Native, isNative } from './lib/plugin';

const TABS: { id: Tab; label: string; Icon: typeof HomeIcon }[] = [
  { id: 'home', label: 'خانه', Icon: HomeIcon },
  { id: 'library', label: 'کتابخانه', Icon: LibIcon },
  { id: 'lists', label: 'لیست‌ها', Icon: ListMusic },
  { id: 'doctor', label: 'دکتر', Icon: Stethoscope },
  { id: 'settings', label: 'تنظیمات', Icon: SettingsIcon },
];

function Toasts() {
  const toasts = useUI((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-4 top-3 z-[70] flex flex-col items-center gap-2">
      {toasts.map((t) => (
        <div key={t.id} className={`anim-toast glass rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-xl ${t.kind === 'err' ? 'text-red-300' : t.kind === 'warn' ? 'text-amber' : ''}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

function PermissionGate() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="relative flex h-full flex-col items-center justify-center px-8 text-center">
      <div className="aurora" />
      <div className="relative mb-7 grid h-28 w-28 place-items-center rounded-[34px] btn-primary text-white">
        <Music4 size={52} />
      </div>
      <h1 className="relative text-[28px] font-black">به نوا خوش آمدید</h1>
      <p className="relative mt-3 max-w-sm text-[15px] leading-8 text-white/60">
        برای پیدا کردن آهنگ‌های گوشی و نمایش کنترل پخش در اعلان و قفل‌صفحه، به دسترسی به فایل‌های صوتی و اعلان‌ها نیاز داریم. هیچ چیزی از گوشی شما خارج نمی‌شود.
      </p>
      <div className="relative mt-6 flex flex-col gap-2.5 text-start text-sm text-white/70">
        <span className="flex items-center gap-2"><ShieldCheck size={18} className="text-mint" /> کاملاً آفلاین؛ بدون حساب کاربری و ردیابی</span>
        <span className="flex items-center gap-2"><BellRing size={18} className="text-amber" /> کنترل پخش در اعلان، قفل‌صفحه و ویجت</span>
      </div>
      <Btn
        variant="primary"
        className="relative mt-9 w-full max-w-xs !py-4 text-base"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await Native.ensurePermissions();
            if (r.audio) await initializePlayer();
            else useUI.getState().toast('بدون دسترسی نمی‌توان آهنگ‌ها را پیدا کرد؛ از تنظیمات اندروید مجوز بدهید', 'warn');
          } catch (e) {
            console.error('permission request failed', e);
            useUI.getState().toast('درخواست مجوز انجام نشد؛ دوباره تلاش کنید', 'err');
          } finally {
            setBusy(false);
          }
        }}
      >
        اجازه‌ی دسترسی و شروع
      </Btn>
      <Toasts />
    </div>
  );
}

async function initializePlayer() {
  await useLib.getState().init();
  if (useLib.getState().status === 'ready') {
    await usePlayer.getState().restore();
    void engine.setNoisy(useLib.getState().settings.pauseOnNoisy).catch((e) => console.warn('audio settings failed', e));
  }
}

function StartupError() {
  const [busy, setBusy] = useState(false);
  return (
    <div dir="rtl" className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
      <p className="text-white/70">شروع برنامه انجام نشد. دوباره تلاش کنید.</p>
      <Btn variant="primary" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await initializePlayer(); } finally { setBusy(false); }
      }}>تلاش دوباره</Btn>
    </div>
  );
}

export default function App() {
  useAppearance();
  const status = useLib((s) => s.status);
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const hasMini = usePlayer((s) => !!s.currentId);
  const visited = useRef(new Set<Tab>(['home']));
  visited.current.add(tab);

  useEffect(() => {
    initHistory();
    startPlayerSync();
    let active = true;
    void (async () => {
      await useLib.getState().init();
      if (active && useLib.getState().status === 'ready') {
        await usePlayer.getState().restore();
        void engine.setNoisy(useLib.getState().settings.pauseOnNoisy).catch((e) => console.warn('audio settings failed', e));
      }
    })().catch((e) => console.error('player startup failed', e));
    const onVis = () => {
      if (document.visibilityState === 'visible' && isNative && useLib.getState().status === 'ready') void useLib.getState().scan({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  if (status === 'error') return <StartupError />;
  if (status === 'needPerm') return <PermissionGate />;
  if (status === 'init')
    return (
      <div className="grid h-full place-items-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-white/10 border-t-accent" />
      </div>
    );

  return (
    <div dir="rtl" className="fixed inset-0 flex flex-col overflow-hidden">
      <div className="aurora" />
      <main className="relative min-h-0 flex-1">
        {(['home', 'library', 'lists', 'doctor', 'settings'] as Tab[]).map(
          (t) =>
            visited.current.has(t) && (
              <section key={t} className="absolute inset-0" hidden={tab !== t}>
                {t === 'home' && <Home />}
                {t === 'library' && <Library />}
                {t === 'lists' && <Lists />}
                {t === 'doctor' && <Doctor />}
                {t === 'settings' && <Settings />}
              </section>
            ),
        )}
      </main>

      <div className="absolute inset-x-0 bottom-0 z-30 pt-3" style={{ background: 'var(--nav-fade)' }}>
        {hasMini && <MiniPlayer />}
        <nav className="glass mx-3 mb-3 grid grid-cols-5 rounded-[24px] p-1.5">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-1 rounded-[18px] py-2 text-[11px] font-bold transition ${tab === id ? 'bg-white/12 text-white' : 'text-white/45'}`}
            >
              <Icon size={21} strokeWidth={tab === id ? 2.4 : 1.9} className={tab === id ? 'text-accent' : ''} />
              {label}
            </button>
          ))}
        </nav>
      </div>

      <LayerHost />
      <Toasts />
    </div>
  );
}
