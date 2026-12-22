import { create } from 'zustand';

export interface Layer {
  kind: string;
  props?: any;
}
export type Tab = 'home' | 'library' | 'lists' | 'doctor' | 'settings';

interface Toast {
  id: number;
  msg: string;
  kind: 'ok' | 'warn' | 'err';
}

interface UI {
  tab: Tab;
  layers: Layer[];
  toasts: Toast[];
  setTab: (t: Tab) => void;
  open: (kind: string, props?: any) => void;
  replace: (kind: string, props?: any) => void;
  close: (n?: number) => void;
  toast: (msg: string, kind?: Toast['kind']) => void;
}

let tid = 1;

export const useUI = create<UI>((set, get) => ({
  tab: 'home',
  layers: [],
  toasts: [],
  setTab: (tab) => {
    // برگشت به ریشه هنگام تغییر تب
    const n = get().layers.length;
    if (n) history.go(-n);
    set({ tab });
  },
  open: (kind, props) => {
    const layers = [...get().layers, { kind, props }];
    history.pushState({ depth: layers.length }, '');
    set({ layers });
  },
  replace: (kind, props) => {
    const layers = get().layers.slice(0, -1);
    set({ layers: [...layers, { kind, props }] });
  },
  close: (n = 1) => {
    const len = get().layers.length;
    const k = Math.min(n, len);
    if (k > 0) history.go(-k);
  },
  toast: (msg, kind = 'ok') => {
    const id = tid++;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, msg, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200);
  },
}));

export function initHistory() {
  history.replaceState({ depth: 0 }, '');
  window.addEventListener('popstate', (e) => {
    const depth = (e.state && typeof e.state.depth === 'number' ? e.state.depth : 0) as number;
    useUI.setState((s) => (s.layers.length > depth ? { layers: s.layers.slice(0, depth) } : s));
  });
}
