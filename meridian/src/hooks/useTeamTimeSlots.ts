import { useEffect, useRef, useState } from 'react';
import type { Availability, HeatCell, TeamTimeSlot, UnavailableSlot } from '../types/calendar.ts';
import { computeTeamTimeSlots } from '../lib/overlap-utils.ts';

const DEBOUNCE_MS = 100;

export function useTeamTimeSlots(
  heatCells: HeatCell[],
  selectedMemberIds: Set<string>,
  duration: number,
  enabled: boolean,
  authorAvailability: Availability[],
  unavailableSlots: UnavailableSlot[] = [],
  viewerTz?: string,
): TeamTimeSlot[] {
  const [result, setResult] = useState<TeamTimeSlot[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timerRef.current);

    if (!enabled || selectedMemberIds.size === 0) {
      setResult([]);
      return;
    }

    timerRef.current = setTimeout(() => {
      setResult(computeTeamTimeSlots(heatCells, selectedMemberIds, duration, authorAvailability, unavailableSlots, viewerTz));
    }, DEBOUNCE_MS);

    return () => clearTimeout(timerRef.current);
  }, [heatCells, selectedMemberIds, duration, enabled, authorAvailability, unavailableSlots, viewerTz]);

  return result;
}
