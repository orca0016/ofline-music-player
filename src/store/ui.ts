import { create } from 'zustand';

export interface Layer {
  id: number;
  replacing?: boolean;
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
let layerId = 1;
let pendingTab: Tab | null = null;
let historyStarted = false;

function pushLocation(tab: Tab, depth: number) {
  history.pushState({ nava: true, tab, depth }, '');
}

export const useUI = create<UI>((set, get) => ({
  tab: 'home',
  layers: [],
  toasts: [],
  setTab: (tab) => {
    const s = get();
    if (s.tab === tab && !s.layers.length) return;
    if (s.layers.length) {
      pendingTab = tab;
      history.go(-s.layers.length);
      return;
    }
    pushLocation(tab, 0);
    set({ tab });
  },
  open: (kind, props) => {
    const s = get();
    const layers = [...s.layers, { id: layerId++, kind, props }];
    pushLocation(s.tab, layers.length);
    set({ layers });
  },
  replace: (kind, props) => {
    const current = get().layers;
    const top = current[current.length - 1];
    if (!top) return;
    set({ layers: [...current.slice(0, -1), { id: top.id, kind, props, replacing: true }] });
  },
  close: (n = 1) => {
    const k = Math.min(n, get().layers.length);
    if (k > 0) history.go(-k);
  },
  toast: (msg, kind = 'ok') => {
    const id = tid++;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, msg, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200);
  },
}));

export function initHistory() {
  if (historyStarted) return;
  historyStarted = true;
  history.replaceState({ nava: true, tab: 'home', depth: 0 }, '');
  window.addEventListener('popstate', (e) => {
    const state = e.state;
    const tab: Tab = state?.nava ? state.tab : 'home';
    const depth = state?.nava && typeof state.depth === 'number' ? state.depth : 0;
    useUI.setState((s) => ({ tab, layers: s.layers.slice(0, depth) }));
    if (pendingTab && depth === 0) {
      const next = pendingTab;
      pendingTab = null;
      if (next !== tab) {
        pushLocation(next, 0);
        useUI.setState({ tab: next });
      }
    }
  });
  window.addEventListener('nava-system-back', (e) => {
    const s = useUI.getState();
    if (s.layers.length || s.tab !== 'home') {
      e.preventDefault();
      history.back();
    }
  });
}
