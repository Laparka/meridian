import { useCallback, useSyncExternalStore } from 'react';

interface Toast {
  id: number;
  variant: 'success' | 'error';
  message: string;
}

type Listener = () => void;

const AUTO_DISMISS_MS = 4000;

interface ToastStore {
  subscribe: (listener: Listener) => () => void;
  getSnapshot: () => Toast[];
  addToast: (variant: Toast['variant'], message: string) => void;
  dismiss: (id: number) => void;
}

function createToastStore(): ToastStore {
  let nextId = 1;
  let toasts: Toast[] = [];
  const listeners = new Set<Listener>();

  function notify() {
    for (const l of listeners) l();
  }

  function addToast(variant: Toast['variant'], message: string) {
    const id = nextId++;
    toasts = [...toasts, { id, variant, message }];
    notify();
    setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
  }

  function dismiss(id: number) {
    toasts = toasts.filter((t) => t.id !== id);
    notify();
  }

  return {
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot() { return toasts; },
    addToast,
    dismiss,
  };
}

export const defaultStore = createToastStore();

export function useToast() {
  const items = useSyncExternalStore(defaultStore.subscribe, defaultStore.getSnapshot);

  const success = useCallback((message: string) => defaultStore.addToast('success', message), []);
  const error = useCallback((message: string) => defaultStore.addToast('error', message), []);

  return { toasts: items, success, error, dismiss: defaultStore.dismiss };
}
