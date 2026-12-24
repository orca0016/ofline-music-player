import { useLayoutEffect, useSyncExternalStore } from 'react';
import { useLib } from '../store/library';
import { isNative, Native } from './plugin';

export type Theme = 'dark' | 'light' | 'system';
const query = '(prefers-color-scheme: light)';
const subscribe = (fn: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener('change', fn);
  return () => media.removeEventListener('change', fn);
};
const snapshot = () => window.matchMedia(query).matches;

export function useResolvedTheme() {
  const theme = useLib(s => s.settings.theme || 'dark');
  const systemLight = useSyncExternalStore(subscribe, snapshot);
  return theme === 'system' ? (systemLight ? 'light' : 'dark') : theme;
}

export function setSystemBars(light: boolean, coverColor?: string) {
  if (isNative) void Native.setSystemAppearance({ light, coverColor: /^#[0-9a-f]{6}$/i.test(coverColor || '') ? coverColor : undefined }).catch(() => {});
}

export function useAppearance() {
  const theme = useResolvedTheme();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f5f3fa' : '#07070d');
    setSystemBars(theme === 'light');
  }, [theme]);
}
