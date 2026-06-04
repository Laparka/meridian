import { useCallback, useSyncExternalStore } from 'react';
import type { Recurrence } from '../types/calendar.ts';
import { STORAGE_KEYS } from '../lib/storage-keys.ts';
import { ALLOWED_BLOCK_COLORS } from '../lib/grid-config.ts';

const STORAGE_KEY = STORAGE_KEYS.SLOT_DEFAULTS;

export const BLOCK_COLOR_PALETTE = [...ALLOWED_BLOCK_COLORS] as const;

export interface SlotDefaults {
  label: string;
  color: string;
  recurrence: Recurrence;
}

const VALID_RECURRENCES: ReadonlySet<Recurrence> = new Set<Recurrence>(['weekly', 'once']);

function isRecurrence(v: unknown): v is Recurrence {
  return typeof v === 'string' && VALID_RECURRENCES.has(v as Recurrence);
}

const INITIAL_DEFAULTS: SlotDefaults = {
  label: 'Available',
  color: BLOCK_COLOR_PALETTE[0],
  recurrence: 'weekly',
};

interface SlotDefaultsStore {
  subscribe: (cb: () => void) => () => void;
  getSnapshot: () => SlotDefaults;
  setDefaults: (next: SlotDefaults) => void;
}

function createSlotDefaultsStore(storageKey = STORAGE_KEY): SlotDefaultsStore {
  let listeners: Array<() => void> = [];

  function readFromStorage(): SlotDefaults {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return INITIAL_DEFAULTS;
      const parsed = JSON.parse(raw) as Partial<SlotDefaults>;
      return {
        label: parsed.label ?? INITIAL_DEFAULTS.label,
        color: parsed.color ?? INITIAL_DEFAULTS.color,
        recurrence: isRecurrence(parsed.recurrence)
          ? parsed.recurrence
          : INITIAL_DEFAULTS.recurrence,
      };
    } catch {
      return INITIAL_DEFAULTS;
    }
  }

  let cached: SlotDefaults = readFromStorage();

  return {
    subscribe(cb: () => void) {
      listeners = [...listeners, cb];
      return () => { listeners = listeners.filter((l) => l !== cb); };
    },
    getSnapshot() { return cached; },
    setDefaults(next: SlotDefaults) {
      cached = next;
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch { /* quota exceeded */ }
      for (const l of listeners) l();
    },
  };
}

const defaultStore = createSlotDefaultsStore();

export function useSlotDefaults() {
  const defaults = useSyncExternalStore(defaultStore.subscribe, defaultStore.getSnapshot, defaultStore.getSnapshot);

  const setDefaults = useCallback((next: SlotDefaults) => {
    defaultStore.setDefaults(next);
  }, []);

  return { defaults, setDefaults } as const;
}
