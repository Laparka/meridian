import { useCallback, useEffect, useRef } from 'react';
import type { Availability, AvailabilityPatch, TimeSlot } from '../types/calendar.ts';
import { DAYS } from '../types/calendar.ts';
import type { DisplaySlot } from '../lib/tz-convert.ts';
import { SNAP_MINUTES } from '../lib/grid-config.ts';
import { clampSlot, dayIndexToDay } from '../lib/position-utils.ts';

interface UseGridKeyboardOptions {
  gridRef: React.RefObject<HTMLDivElement | null>;
  availability: Availability[];
  selectedEntryId: string | null;
  dayOffset: number;
  columnCount: number;
  viewerTimezone: string;
  displaySlotMap?: Map<string, DisplaySlot[]>;
  update: (id: string, patch: AvailabilityPatch) => Promise<void>;
  remove: (id: string) => Promise<void>;
  onRequestDelete?: (id: string) => void;
  onDayOffsetChange?: (offset: number) => void;
  clearSelection: () => void;
}

export function useGridKeyboard({
  gridRef,
  availability,
  selectedEntryId,
  dayOffset,
  columnCount,
  viewerTimezone: tz,
  displaySlotMap,
  update,
  remove,
  onRequestDelete,
  onDayOffsetChange,
  clearSelection,
}: UseGridKeyboardOptions): void {
  const availabilityRef = useRef(availability);
  availabilityRef.current = availability;
  const dayOffsetRef = useRef(dayOffset);
  dayOffsetRef.current = dayOffset;
  const columnCountRef = useRef(columnCount);
  columnCountRef.current = columnCount;
  const onRequestDeleteRef = useRef(onRequestDelete);
  onRequestDeleteRef.current = onRequestDelete;
  const onDayOffsetChangeRef = useRef(onDayOffsetChange);
  onDayOffsetChangeRef.current = onDayOffsetChange;
  const selectedEntryIdRef = useRef(selectedEntryId);
  selectedEntryIdRef.current = selectedEntryId;
  const updateRef = useRef(update);
  updateRef.current = update;
  const displayMapRef = useRef(displaySlotMap);
  displayMapRef.current = displaySlotMap;

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    const selectedId = selectedEntryIdRef.current;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedId && onRequestDeleteRef.current) {
        onRequestDeleteRef.current(selectedId);
      } else if (selectedId) {
        void remove(selectedId);
        clearSelection();
      }
      return;
    }

    if (e.key === 'Escape') {
      clearSelection();
      return;
    }

    if (!selectedId) return;
    const selected = availabilityRef.current.find((a) => a.id === selectedId);
    if (!selected) return;

    const displaySlots = displayMapRef.current?.get(selectedId);
    const ds = displaySlots?.[0];
    const slot: TimeSlot = ds
      ? { day: ds.day, startMinute: ds.startMinute, endMinute: ds.endMinute, timezone: tz }
      : { ...selected.slot, timezone: tz };

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? -SNAP_MINUTES : SNAP_MINUTES;
      const nudged = clampSlot({
        day: slot.day,
        startMinute: slot.startMinute + delta,
        endMinute: slot.endMinute + delta,
        timezone: tz,
      });
      void updateRef.current(selected.id, { slot: nudged });
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const idx = DAYS.indexOf(slot.day);
      const nextIdx = e.key === 'ArrowLeft' ? idx - 1 : idx + 1;
      if (nextIdx < 0 || nextIdx >= DAYS.length) return;
      void updateRef.current(selected.id, { slot: { ...slot, day: dayIndexToDay(nextIdx) } });

      const cb = onDayOffsetChangeRef.current;
      if (cb && columnCountRef.current < DAYS.length) {
        const off = dayOffsetRef.current;
        const cols = columnCountRef.current;
        if (nextIdx < off) cb(nextIdx);
        else if (nextIdx >= off + cols) cb(nextIdx - cols + 1);
      }
    }
  }, [remove, clearSelection, tz]);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    if (!el.getAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.addEventListener('keydown', handleKeyDown);
    return () => el.removeEventListener('keydown', handleKeyDown);
  }, [gridRef, handleKeyDown]);
}
