import { useCallback, useEffect, useRef, useState } from 'react';
import type { Availability, AvailabilityPatch, TimeSlot } from '../types/calendar.ts';
import { DAYS } from '../types/calendar.ts';
import type { DisplaySlot } from '../lib/tz-convert.ts';
import { DAY_START_HOUR, DAY_END_MINUTE, SLOT_MINUTES } from '../lib/grid-config.ts';
import { snapToGrid } from '../lib/time-utils.ts';
import { clampSlot, dayIndexToDay } from '../lib/position-utils.ts';
import { pointerToGridCoords } from '../lib/pointer-utils.ts';
import { preventTextSelection, restoreTextSelection } from '../lib/text-selection.ts';
import { useGridKeyboard } from './useGridKeyboard.ts';

type Mode = 'idle' | 'creating' | 'moving' | 'resizing';

interface InteractionState {
  mode: Mode;
  ghostSlot: TimeSlot | null;
  activeEntryId: string | null;
  selectedEntryId: string | null;
}

interface InternalOrigin {
  minute: number;
  dayIndex: number;
  offsetMinute: number;
  originalSlot: TimeSlot | null;
}

const MIN_MINUTE = DAY_START_HOUR * 60;
const MAX_MINUTE = DAY_END_MINUTE;
const LONG_PRESS_MS = 400;
const LONG_PRESS_MOVE_TOLERANCE = 8;

interface UseAvailabilityInteractionsResult {
  state: InteractionState;
  handleGridPointerDown: (e: React.PointerEvent) => void;
  handleGridPointerMove: (e: React.PointerEvent) => void;
  handleGridPointerUp: (e: React.PointerEvent) => void;
  startMove: (entryId: string, e: React.PointerEvent) => void;
  startResize: (entryId: string, e: React.PointerEvent) => void;
  selectEntry: (id: string) => void;
  clearSelection: () => void;
  deleteSelected: () => void;
}

function isTouchPointer(e: React.PointerEvent): boolean {
  return e.pointerType === 'touch';
}

export function useAvailabilityInteractions(
  availability: Availability[],
  gridRef: React.RefObject<HTMLDivElement | null>,
  create: (slot: TimeSlot, label?: string, color?: string) => Promise<void>,
  update: (id: string, patch: AvailabilityPatch) => Promise<void>,
  remove: (id: string) => Promise<void>,
  dayOffset = 0,
  columnCount = 7,
  onSelectionChange?: (id: string | null) => void,
  onRequestDelete?: (id: string) => void,
  onDayOffsetChange?: (offset: number) => void,
  viewerTimezone?: string,
  displaySlotMap?: Map<string, DisplaySlot[]>,
): UseAvailabilityInteractionsResult {
  const tz = viewerTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const displayMapRef = useRef(displaySlotMap);
  displayMapRef.current = displaySlotMap;
  const [state, setState] = useState<InteractionState>({
    mode: 'idle',
    ghostSlot: null,
    activeEntryId: null,
    selectedEntryId: null,
  });

  const originRef = useRef<InternalOrigin>({
    minute: 0,
    dayIndex: 0,
    offsetMinute: 0,
    originalSlot: null,
  });

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pendingPointerRef = useRef<{ x: number; y: number; pointerId: number; target: HTMLElement } | null>(null);

  const prevSelectionRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevSelectionRef.current !== state.selectedEntryId) {
      prevSelectionRef.current = state.selectedEntryId;
      onSelectionChange?.(state.selectedEntryId);
    }
  }, [state.selectedEntryId, onSelectionChange]);

  const getCoords = useCallback(
    (e: { clientX: number; clientY: number }) => {
      if (!gridRef.current) return { dayIndex: 0, minute: 0 };
      const local = pointerToGridCoords(e, gridRef.current, columnCount);
      return { dayIndex: local.dayIndex + dayOffset, minute: local.minute };
    },
    [gridRef, columnCount, dayOffset],
  );

  const enterCreatingMode = useCallback(
    (dayIndex: number, snapped: number, pointerId: number, _target: HTMLElement) => {
      originRef.current = {
        minute: snapped,
        dayIndex,
        offsetMinute: 0,
        originalSlot: null,
      };

      setState({
        mode: 'creating',
        ghostSlot: {
          day: dayIndexToDay(dayIndex),
          startMinute: snapped,
          endMinute: snapped + SLOT_MINUTES,
          timezone: tz,
        },
        activeEntryId: null,
        selectedEntryId: null,
      });

      preventTextSelection();
      gridRef.current?.setPointerCapture(pointerId);
      if (gridRef.current) gridRef.current.style.touchAction = 'none';
    },
    [gridRef, tz],
  );

  const cancelLongPress = useCallback(() => {
    clearTimeout(longPressTimerRef.current);
    pendingPointerRef.current = null;
  }, []);

  const restoreTouchAction = useCallback(() => {
    if (gridRef.current) gridRef.current.style.touchAction = '';
  }, [gridRef]);

  const handleGridPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest('[data-author-entry]')) return;

      if (state.selectedEntryId) {
        setState((prev) => ({ ...prev, selectedEntryId: null }));
        return;
      }

      const { dayIndex, minute } = getCoords(e);
      const snapped = snapToGrid(minute);

      if (isTouchPointer(e)) {
        pendingPointerRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, target };
        longPressTimerRef.current = setTimeout(() => {
          const pending = pendingPointerRef.current;
          if (!pending) return;
          pendingPointerRef.current = null;
          enterCreatingMode(dayIndex, snapped, pending.pointerId, pending.target);
        }, LONG_PRESS_MS);
        return;
      }

      enterCreatingMode(dayIndex, snapped, e.pointerId, target);
    },
    [getCoords, state.selectedEntryId, enterCreatingMode],
  );

  const handleGridPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (pendingPointerRef.current) {
        const dx = e.clientX - pendingPointerRef.current.x;
        const dy = e.clientY - pendingPointerRef.current.y;
        if (Math.sqrt(dx * dx + dy * dy) > LONG_PRESS_MOVE_TOLERANCE) {
          cancelLongPress();
        }
        return;
      }

      const { mode } = state;
      if (mode === 'idle') return;

      const { minute } = getCoords(e);
      const snapped = snapToGrid(minute);
      const origin = originRef.current;

      if (mode === 'creating') {
        const start = Math.min(origin.minute, snapped);
        const end = Math.max(origin.minute, snapped);
        const finalEnd = Math.max(end, start + SLOT_MINUTES);
        const clamped = clampSlot({
          day: dayIndexToDay(origin.dayIndex),
          startMinute: start,
          endMinute: finalEnd,
          timezone: tz,
        });
        setState((prev) => ({ ...prev, ghostSlot: clamped }));
      }

      if (mode === 'moving' && origin.originalSlot) {
        const { dayIndex } = getCoords(e);
        const duration = origin.originalSlot.endMinute - origin.originalSlot.startMinute;
        let newStart = snapped - origin.offsetMinute;
        newStart = Math.max(MIN_MINUTE, Math.min(newStart, MAX_MINUTE - duration));
        const clamped = clampSlot({
          day: dayIndexToDay(dayIndex),
          startMinute: newStart,
          endMinute: newStart + duration,
          timezone: tz,
        });
        setState((prev) => ({ ...prev, ghostSlot: clamped }));
      }

      if (mode === 'resizing' && origin.originalSlot) {
        const newEnd = Math.max(snapped, origin.originalSlot.startMinute + SLOT_MINUTES);
        const clamped = clampSlot({
          day: origin.originalSlot.day,
          startMinute: origin.originalSlot.startMinute,
          endMinute: newEnd,
          timezone: tz,
        });
        setState((prev) => ({ ...prev, ghostSlot: clamped }));
      }
    },
    [state, getCoords, cancelLongPress, tz],
  );

  const handleGridPointerUp = useCallback(
    (_e: React.PointerEvent) => {
      cancelLongPress();
      restoreTouchAction();
      restoreTextSelection();

      const { mode, ghostSlot, activeEntryId } = state;

      if (mode === 'creating' && ghostSlot) {
        create(ghostSlot);
      }

      if ((mode === 'moving' || mode === 'resizing') && activeEntryId && ghostSlot) {
        update(activeEntryId, { slot: ghostSlot });
      }

      setState({
        mode: 'idle',
        ghostSlot: null,
        activeEntryId: null,
        selectedEntryId: state.selectedEntryId,
      });
    },
    [state, create, update, cancelLongPress, restoreTouchAction],
  );

  const startMove = useCallback(
    (entryId: string, e: React.PointerEvent) => {
      e.stopPropagation();
      const entry = availability.find((a) => a.id === entryId);
      if (!entry) return;

      const { minute, dayIndex: clickDayIndex } = getCoords(e);
      const snapped = snapToGrid(minute);

      const displaySlots = displayMapRef.current?.get(entryId);
      const clickDay = dayIndexToDay(clickDayIndex);
      const ds = displaySlots?.find((d) => d.day === clickDay) ?? displaySlots?.[0];
      const effectiveSlot: TimeSlot = ds
        ? { day: ds.day, startMinute: ds.startMinute, endMinute: ds.endMinute, timezone: tz }
        : { ...entry.slot, timezone: tz };

      const dayIndex = DAYS.indexOf(effectiveSlot.day);

      originRef.current = {
        minute: snapped,
        dayIndex,
        offsetMinute: snapped - effectiveSlot.startMinute,
        originalSlot: effectiveSlot,
      };

      setState({
        mode: 'moving',
        ghostSlot: effectiveSlot,
        activeEntryId: entryId,
        selectedEntryId: entryId,
      });

      preventTextSelection();
      gridRef.current?.setPointerCapture(e.pointerId);
      if (gridRef.current) gridRef.current.style.touchAction = 'none';
    },
    [availability, getCoords, gridRef, tz],
  );

  const startResize = useCallback(
    (entryId: string, e: React.PointerEvent) => {
      e.stopPropagation();
      const entry = availability.find((a) => a.id === entryId);
      if (!entry) return;

      const displaySlots = displayMapRef.current?.get(entryId);
      const ds = displaySlots?.[0];
      const effectiveSlot: TimeSlot = ds
        ? { day: ds.day, startMinute: ds.startMinute, endMinute: ds.endMinute, timezone: tz }
        : { ...entry.slot, timezone: tz };

      const dayIndex = DAYS.indexOf(effectiveSlot.day);

      originRef.current = {
        minute: effectiveSlot.endMinute,
        dayIndex,
        offsetMinute: 0,
        originalSlot: effectiveSlot,
      };

      setState({
        mode: 'resizing',
        ghostSlot: effectiveSlot,
        activeEntryId: entryId,
        selectedEntryId: entryId,
      });

      preventTextSelection();
      gridRef.current?.setPointerCapture(e.pointerId);
      if (gridRef.current) gridRef.current.style.touchAction = 'none';
    },
    [availability, gridRef, tz],
  );

  useEffect(() => {
    const el = gridRef.current;
    if (!el || state.mode === 'idle') return;

    const prevent = (e: TouchEvent) => e.preventDefault();
    el.addEventListener('touchmove', prevent, { passive: false });
    return () => el.removeEventListener('touchmove', prevent);
  }, [gridRef, state.mode]);

  const selectEntry = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      selectedEntryId: prev.selectedEntryId === id ? null : id,
    }));
  }, []);

  const clearSelection = useCallback(() => {
    setState((prev) => ({ ...prev, selectedEntryId: null }));
  }, []);

  const deleteSelected = useCallback(() => {
    if (state.selectedEntryId) {
      remove(state.selectedEntryId);
      setState((prev) => ({ ...prev, selectedEntryId: null }));
    }
  }, [state.selectedEntryId, remove]);

  useGridKeyboard({
    gridRef,
    availability,
    selectedEntryId: state.selectedEntryId,
    dayOffset,
    columnCount,
    viewerTimezone: tz,
    displaySlotMap,
    update,
    remove,
    onRequestDelete,
    onDayOffsetChange,
    clearSelection,
  });

  return {
    state,
    handleGridPointerDown,
    handleGridPointerMove,
    handleGridPointerUp,
    startMove,
    startResize,
    selectEntry,
    clearSelection,
    deleteSelected,
  };
}
