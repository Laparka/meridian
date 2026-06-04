import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { PreferredSlot, TimeSlot } from '../types/calendar.ts';

const HIGHLIGHT_DURATION_MS = 2800;

export interface DensityInfo {
  percent: number;
  peakRange: string;
}

interface BestSlotsContextValue {
  slots: PreferredSlot[];
  hasAuthorAvailability: boolean;
  density: DensityInfo;
  highlightedSlot: TimeSlot | null;
  highlightKey: number;
  setSlots: (slots: PreferredSlot[], hasAuthorAvailability: boolean) => void;
  setDensity: (info: DensityInfo) => void;
  highlightSlot: (slot: TimeSlot) => void;
}

const BestSlotsContext = createContext<BestSlotsContextValue | null>(null);

export function BestSlotsProvider({ children }: { children: ReactNode }) {
  const [slots, setSlotsState] = useState<PreferredSlot[]>([]);
  const [hasAuthorAvailability, setHasAuthorAvailability] = useState(false);
  const [density, setDensity] = useState<DensityInfo>({ percent: 0, peakRange: '' });
  const [highlightedSlot, setHighlightedSlot] = useState<TimeSlot | null>(null);
  const [highlightKey, setHighlightKey] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const setSlots = useCallback((next: PreferredSlot[], has: boolean) => {
    setSlotsState(next);
    setHasAuthorAvailability(has);
  }, []);

  const highlightSlot = useCallback((slot: TimeSlot) => {
    clearTimeout(timerRef.current);
    setHighlightedSlot(slot);
    setHighlightKey((k) => k + 1);
    timerRef.current = setTimeout(() => setHighlightedSlot(null), HIGHLIGHT_DURATION_MS);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const value = useMemo<BestSlotsContextValue>(
    () => ({
      slots, hasAuthorAvailability, density, highlightedSlot, highlightKey,
      setSlots, setDensity, highlightSlot,
    }),
    [
      slots, hasAuthorAvailability, density, highlightedSlot, highlightKey,
      setSlots, setDensity, highlightSlot,
    ],
  );

  return (
    <BestSlotsContext.Provider value={value}>
      {children}
    </BestSlotsContext.Provider>
  );
}

export function useBestSlotsContext(): BestSlotsContextValue {
  const ctx = useContext(BestSlotsContext);
  if (!ctx) throw new Error('useBestSlotsContext must be used inside BestSlotsProvider');
  return ctx;
}
