import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence } from 'framer-motion';
import type { Availability, AvailabilityPatch, Day, Recurrence, TimeSlot, UnavailableSlot } from '../../types/calendar.ts';
import { DAYS_MUTABLE } from '../../types/calendar.ts';
import { DAY_END_MINUTE } from '../../lib/grid-config.ts';
import { calculateSlotPosition } from '../../lib/position-utils.ts';
import { dayToISODate, isoDateToDay } from '../../lib/time-utils.ts';
import { convertAvailabilityList, type DisplaySlot } from '../../lib/tz-convert.ts';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { useSlotDefaults } from '../../hooks/useSlotDefaults.ts';
import { useAvailabilityInteractions } from '../../hooks/useAvailabilityInteractions.ts';
import { AuthorEntry } from './blocks/AuthorEntry.tsx';
import { GhostEntry } from './blocks/GhostEntry.tsx';

export interface AuthorOverlayActions {
  create: (slot: TimeSlot, label?: string, color?: string, recurrence?: Recurrence, date?: string) => Promise<void>;
  update: (id: string, patch: AvailabilityPatch) => Promise<void>;
  remove: (id: string) => Promise<void>;
  onRequestDelete?: (id: string) => void;
  onGhostSlotChange?: (slot: TimeSlot | null) => void;
  onSelectionChange?: (id: string | null) => void;
  onEdit?: (id: string) => void;
}

export interface GridLayout {
  visibleDays: Day[];
  dayOffset: number;
  columnCount: number;
  onDayOffsetChange?: (offset: number) => void;
}

interface AuthorOverlayProps {
  availability: Availability[];
  actions: AuthorOverlayActions;
  layout?: GridLayout;
  weekDates?: Map<Day, Date>;
  unavailableSlots?: UnavailableSlot[];
  viewerTimezone?: string;
  hasTeamData?: boolean;
}

const DEFAULT_LAYOUT: GridLayout = {
  visibleDays: DAYS_MUTABLE,
  dayOffset: 0,
  columnCount: 7,
};

export function AuthorOverlay({
  availability,
  actions,
  layout: layoutProp,
  weekDates,
  unavailableSlots = [],
  viewerTimezone,
  hasTeamData = true,
}: AuthorOverlayProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';
  const viewerTz = viewerTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { defaults } = useSlotDefaults();
  const { create, update, remove, onRequestDelete, onGhostSlotChange, onSelectionChange, onEdit } = actions;
  const { visibleDays, dayOffset, columnCount, onDayOffsetChange } = layoutProp ?? DEFAULT_LAYOUT;

  const displayMap = useMemo<Map<string, DisplaySlot[]>>(() => {
    if (!weekDates) return new Map();
    const converted = convertAvailabilityList(availability, viewerTz, weekDates);
    const map = new Map<string, DisplaySlot[]>();
    for (const c of converted) {
      const arr = map.get(c.id) ?? [];
      arr.push(c.displaySlot);
      map.set(c.id, arr);
    }
    return map;
  }, [availability, viewerTz, weekDates]);

  const wrappedCreate = useCallback(
    (slot: TimeSlot) => {
      const date = defaults.recurrence === 'once' && weekDates
        ? dayToISODate(slot.day, weekDates)
        : undefined;
      return create(slot, defaults.label, defaults.color, defaults.recurrence, date);
    },
    [create, defaults.label, defaults.color, defaults.recurrence, weekDates],
  );

  const {
    state,
    handleGridPointerDown,
    handleGridPointerMove,
    handleGridPointerUp,
    startMove,
    startResize,
    selectEntry,
  } = useAvailabilityInteractions(
    availability, gridRef, wrappedCreate, update, remove,
    dayOffset, columnCount, onSelectionChange,
    onRequestDelete, onDayOffsetChange,
    viewerTz,
    displayMap,
  );

  const prevGhostRef = useRef<TimeSlot | null>(null);
  useEffect(() => {
    if (prevGhostRef.current !== state.ghostSlot) {
      prevGhostRef.current = state.ghostSlot;
      onGhostSlotChange?.(state.ghostSlot);
    }
  }, [state.ghostSlot, onGhostSlotChange]);

  const visibleSet = useMemo(() => new Set(visibleDays), [visibleDays]);

  const handleEdit = useCallback((id: string) => {
    onEdit?.(id);
  }, [onEdit]);

  return (
    <div
      data-component="AuthorOverlay"
      ref={gridRef}
      className="absolute inset-0 z-10 select-none"
      onPointerDown={handleGridPointerDown}
      onPointerMove={handleGridPointerMove}
      onPointerUp={handleGridPointerUp}
    >
      {(availability.length === 0 || !hasTeamData) && state.mode === 'idle' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-6">
          {availability.length === 0 && (
            <div className="flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-4xl text-outline/40">back_hand</span>
              <span className="text-sm text-on-surface-variant/60 text-center px-4">
                {isMobile ? 'Long-press and drag to set your availability' : 'Drag on the grid to set your availability'}
              </span>
            </div>
          )}
          {!hasTeamData && (
            <div className="flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-4xl text-outline/40">event_available</span>
              <span className="text-sm text-on-surface-variant/60 text-center px-4">No team data available yet</span>
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {availability.flatMap((entry) => {
            const isBeingDragged =
              (state.mode === 'moving' || state.mode === 'resizing') &&
              state.activeEntryId === entry.id;

            const displaySlots = displayMap.get(entry.id) ?? [{ day: entry.slot.day, startMinute: Math.max(0, entry.slot.startMinute), endMinute: Math.min(DAY_END_MINUTE, entry.slot.endMinute) }];
            return displaySlots
              .filter((ds) => visibleSet.has(ds.day))
              .map((ds, dsIdx) => {
                const fakeSlot: TimeSlot = { day: ds.day, startMinute: ds.startMinute, endMinute: ds.endMinute, timezone: entry.slot.timezone };
                const position = calculateSlotPosition(fakeSlot);
                const relPosition = { ...position, dayIndex: position.dayIndex - dayOffset };

                const dayUnavailable = unavailableSlots.filter(
                  (u) => isoDateToDay(u.date) === ds.day,
                );

                return (
                  <AuthorEntry
                    key={displaySlots.length > 1 ? `${entry.id}-${dsIdx}` : entry.id}
                    entry={entry}
                    position={relPosition}
                    columnCount={columnCount}
                    isSelected={state.selectedEntryId === entry.id}
                    isBeingDragged={isBeingDragged}
                    isMobile={isMobile}
                    unavailableSlots={dayUnavailable}
                    displayStartMinute={ds.startMinute}
                    displayEndMinute={ds.endMinute}
                    onSelect={selectEntry}
                    onEdit={handleEdit}
                    onPointerDownMove={startMove}
                    onPointerDownResize={startResize}
                    onDelete={onRequestDelete ?? remove}
                  />
                );
              });
          })}
      </AnimatePresence>

      {state.ghostSlot && (() => {
        const activeEntry = state.activeEntryId
          ? availability.find((a) => a.id === state.activeEntryId)
          : null;
        return (
          <GhostEntry
            slot={state.ghostSlot}
            dayOffset={dayOffset}
            columnCount={columnCount}
            label={activeEntry?.label ?? defaults.label}
            color={activeEntry?.color ?? defaults.color}
          />
        );
      })()}
    </div>
  );
}
