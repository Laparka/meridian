import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Availability, AvailabilityPatch, Day, HeatCell, Recurrence, TimeSlot } from '../types/calendar.ts';
import { useCalendarApi } from './useCalendarApi.ts';
import { useToast } from './useToast.ts';
import { useOptimisticList } from './useOptimisticList.ts';
import { buildHeatMap } from '../services/api/calendar/utils.ts';

const OPTIMISTIC_ID_PREFIX = 'temp-';

interface UseWorkspaceAvailabilityResult {
  authorAvailability: Availability[];
  allAvailability: Availability[];
  heatCells: HeatCell[];
  getMemberEntries: (memberId: string) => Availability[];
  isLoading: boolean;
  create: (slot: TimeSlot, label?: string, color?: string, recurrence?: Recurrence, date?: string) => Promise<void>;
  update: (id: string, patch: AvailabilityPatch) => Promise<void>;
  remove: (id: string) => Promise<void>;
  removeOccurrence: (id: string, date: string) => Promise<void>;
}

export function useWorkspaceAvailability(
  weekStart: string,
  viewerTz?: string,
  weekDates?: Map<Day, Date>,
): UseWorkspaceAvailabilityResult {
  const calendarApi = useCalendarApi();
  const toast = useToast();
  const [allAvailability, setAllAvailability] = useState<Availability[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { withOptimistic } = useOptimisticList(allAvailability, setAllAvailability);

  useEffect(() => {
    if (!weekStart) return;
    let cancelled = false;
    setIsLoading(true);
    calendarApi.getWorkspaceAvailability(weekStart).then((data) => {
      if (!cancelled) {
        setAllAvailability(data);
        setIsLoading(false);
      }
    });

    const unsub = calendarApi.onAvailabilityChanged((updated) => {
      if (!cancelled) setAllAvailability(updated);
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [calendarApi, weekStart]);

  const authorAvailability = useMemo(
    () => allAvailability.filter((a) => a.type === 'author'),
    [allAvailability],
  );

  const heatCells = useMemo(
    () => buildHeatMap(allAvailability, viewerTz, weekDates),
    [allAvailability, viewerTz, weekDates],
  );

  const getMemberEntries = useCallback(
    (memberId: string) => allAvailability.filter((a) => a.ownerId === memberId && a.type !== 'author'),
    [allAvailability],
  );

  const create = useCallback(
    async (slot: TimeSlot, label?: string, color?: string, recurrence?: Recurrence, date?: string) => {
      const tempId = `${OPTIMISTIC_ID_PREFIX}${Date.now()}`;
      const optimistic: Availability = {
        id: tempId,
        workspaceId: '',
        ownerId: '',
        type: 'author',
        recurrence: recurrence ?? 'weekly',
        date,
        slot,
        label,
        color,
        createdAtUtc: new Date().toISOString(),
        updatedAtUtc: new Date().toISOString(),
      };
      await withOptimistic(
        (prev) => [...prev, optimistic],
        () => calendarApi.createAvailability({ slot, label, color, recurrence, date }).then(() => undefined),
        () => toast.error('Failed to create availability. Please try again.'),
      );
    },
    [calendarApi, withOptimistic, toast],
  );

  const update = useCallback(
    async (id: string, patch: AvailabilityPatch) => {
      await withOptimistic(
        (prev) =>
          prev.map((e) =>
            e.id === id
              ? {
                  ...e,
                  slot: patch.slot ?? e.slot,
                  label: patch.label !== undefined ? patch.label : e.label,
                  color: patch.color !== undefined ? patch.color : e.color,
                  recurrence: patch.recurrence !== undefined ? patch.recurrence : e.recurrence,
                  date: patch.recurrence === 'weekly' ? undefined : (patch.date !== undefined ? patch.date : e.date),
                  updatedAtUtc: new Date().toISOString(),
                }
              : e,
          ),
        () => calendarApi.updateAvailability({ id, ...patch }).then(() => undefined),
        () => toast.error('Failed to update availability. Please try again.'),
      );
    },
    [calendarApi, withOptimistic, toast],
  );

  const remove = useCallback(
    async (id: string) => {
      await withOptimistic(
        (prev) => prev.filter((e) => e.id !== id),
        () => calendarApi.deleteAvailability(id),
        () => toast.error('Failed to delete availability. Please try again.'),
      );
    },
    [calendarApi, withOptimistic, toast],
  );

  const removeOccurrence = useCallback(
    async (id: string, date: string) => {
      const entry = allAvailability.find((e) => e.id === id);
      if (!entry) return;

      try {
        await calendarApi.createUnavailability({
          slotType: 'deleted-occurrence',
          date,
          startMinute: entry.slot.startMinute,
          endMinute: entry.slot.endMinute,
        });
      } catch {
        toast.error('Failed to remove occurrence. Please try again.');
      }
    },
    [calendarApi, allAvailability, toast],
  );

  return {
    authorAvailability,
    allAvailability,
    heatCells,
    getMemberEntries,
    isLoading,
    create,
    update,
    remove,
    removeOccurrence,
  };
}
