import { useEffect, useRef, useState } from 'react';
import type { Availability, HeatCell, PreferredSlot, TimeSlot } from '../types/calendar.ts';
import { computeBestSlots, computeHottestSlots } from '../lib/overlap-utils.ts';

const DEBOUNCE_MS = 100;
const GHOST_ENTRY_ID = '__ghost__';

const EMPTY_RESULT: UseBestSlotsResult = { slots: [], hasAuthorAvailability: false };

interface UseBestSlotsResult {
  slots: PreferredSlot[];
  hasAuthorAvailability: boolean;
}

function compute(
  authorAvailability: Availability[],
  ghostSlot: TimeSlot | null,
  heatCells: HeatCell[],
  selectedIds: Set<string>,
): UseBestSlotsResult {
  const effective = [...authorAvailability];
  if (ghostSlot) {
    effective.push({
      id: GHOST_ENTRY_ID,
      workspaceId: '',
      ownerId: '',
      type: 'author',
      recurrence: 'weekly',
      slot: ghostSlot,
      createdAtUtc: '',
      updatedAtUtc: '',
    });
  }

  const hasAuthorAvailability = effective.length > 0;
  const slots = hasAuthorAvailability
    ? computeBestSlots(effective, heatCells, selectedIds)
    : computeHottestSlots(heatCells, selectedIds);

  return { slots, hasAuthorAvailability };
}

/**
 * Debounced best-slot computation. Stores the expensive result in a ref
 * and uses a lightweight revision counter to trigger re-renders only when
 * the debounced computation completes — avoiding the anti-pattern of
 * storing derived data directly in useState.
 */
export function useBestSlots(
  authorAvailability: Availability[],
  ghostSlot: TimeSlot | null,
  heatCells: HeatCell[],
  selectedIds: Set<string>,
): UseBestSlotsResult {
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const resultRef = useRef<UseBestSlotsResult>(EMPTY_RESULT);
  const [, bump] = useState(0);

  useEffect(() => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      resultRef.current = compute(authorAvailability, ghostSlot, heatCells, selectedIds);
      bump((n) => n + 1);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timerRef.current);
  }, [authorAvailability, ghostSlot, heatCells, selectedIds]);

  return resultRef.current;
}
