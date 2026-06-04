import { useCallback, useEffect, useRef, useState } from 'react';
import type { UnavailableSlot } from '../types/calendar.ts';
import { useCalendarApi } from './useCalendarApi.ts';
import { useOptimisticList } from './useOptimisticList.ts';

interface UseUnavailabilityResult {
  slots: UnavailableSlot[];
  isLoading: boolean;
  createSlot: (slot: UnavailableSlot) => Promise<void>;
  deleteSlot: (slot: UnavailableSlot) => Promise<void>;
}

export function useUnavailability(
  weekStart: string,
  onError?: (err: Error) => void,
): UseUnavailabilityResult {
  const calendarApi = useCalendarApi();
  const [slots, setSlots] = useState<UnavailableSlot[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const weekRef = useRef(weekStart);
  weekRef.current = weekStart;

  const { withOptimistic } = useOptimisticList(slots, setSlots);

  const fetchSlots = useCallback((ws: string) => {
    if (!ws) return;
    let cancelled = false;
    setIsLoading(true);

    calendarApi.getUnavailability(ws).then((data) => {
      if (!cancelled) setSlots(data);
    }).finally(() => {
      if (!cancelled) setIsLoading(false);
    });

    return () => { cancelled = true; };
  }, [calendarApi]);

  useEffect(() => fetchSlots(weekStart), [fetchSlots, weekStart]);

  const createSlot = useCallback(async (slot: UnavailableSlot) => {
    await withOptimistic(
      (prev) => [...prev, slot],
      () => calendarApi.createUnavailability(slot).then(() => undefined),
      (err) => { fetchSlots(weekRef.current); onError?.(err); },
    );
  }, [calendarApi, fetchSlots, onError, withOptimistic]);

  const deleteSlot = useCallback(async (slot: UnavailableSlot) => {
    await withOptimistic(
      (prev) => prev.filter(
        (x) => !(x.slotType === slot.slotType && x.date === slot.date && x.startMinute === slot.startMinute && x.endMinute === slot.endMinute),
      ),
      () => calendarApi.deleteUnavailability(slot),
      (err) => { fetchSlots(weekRef.current); onError?.(err); },
    );
  }, [calendarApi, fetchSlots, onError, withOptimistic]);

  return { slots, isLoading, createSlot, deleteSlot };
}
