import { useMemo } from 'react';
import type { Availability, Day, UnavailableSlot } from '../../types/calendar.ts';
import { calculateSlotPosition } from '../../lib/position-utils.ts';
import { minutesToTime, isoDateToDay } from '../../lib/time-utils.ts';
import { SLOT_HEIGHT } from '../../lib/grid-config.ts';
import { cn } from '../../lib/utils.ts';

interface UnavailableOverlayProps {
  unavailableSlots: UnavailableSlot[];
  authorAvailability: Availability[];
  visibleDays: Day[];
  dayOffset: number;
  columnCount: number;
  onDelete?: (slot: UnavailableSlot) => void;
  onSelect?: (slot: UnavailableSlot) => void;
}

export function UnavailableOverlay({
  unavailableSlots,
  authorAvailability: _authorAvailability,
  visibleDays,
  dayOffset,
  columnCount,
  onDelete,
  onSelect,
}: UnavailableOverlayProps) {
  const visibleSet = useMemo(() => new Set(visibleDays), [visibleDays]);

  const blocks = useMemo(() => {
    if (unavailableSlots.length === 0) return [];

    const result: Array<{ key: string; day: Day; slot: UnavailableSlot }> = [];

    for (const slot of unavailableSlots) {
      if (slot.slotType !== 'meeting') continue;

      const day = isoDateToDay(slot.date);
      if (!visibleSet.has(day)) continue;

      result.push({
        key: `${slot.date}-${slot.startMinute}`,
        day,
        slot,
      });
    }

    return result;
  }, [unavailableSlots, visibleSet]);

  if (blocks.length === 0) return null;

  return (
    <div data-component="UnavailableOverlay" className="pointer-events-none absolute inset-0 z-[var(--z-meeting)]">
      {blocks.map((block) => {
        const pos = calculateSlotPosition({ day: block.day, startMinute: block.slot.startMinute, endMinute: block.slot.endMinute, timezone: '' });
        const relIndex = pos.dayIndex - dayOffset;
        if (relIndex < 0 || relIndex >= columnCount) return null;

        const title = block.slot.title || 'Meeting';
        const isTall = pos.height > SLOT_HEIGHT * 1.5;

        return (
          <div
            key={block.key}
            className={cn('group pointer-events-auto absolute flex flex-col justify-between rounded-md border-2 overflow-hidden', onSelect && 'cursor-pointer')}
            onClick={onSelect ? () => onSelect(block.slot) : undefined}
            style={{
              top: pos.top,
              height: pos.height,
              left: `calc(${relIndex} * 100% / ${columnCount} + 1px)`,
              width: `calc(100% / ${columnCount} - 3px)`,
              backgroundColor: 'var(--color-meeting-container)',
              borderColor: 'var(--color-meeting-border)',
            }}
          >
            <div className="flex items-start justify-between px-1.5 pt-1 gap-0.5">
              <div className="min-w-0 flex-1">
                <span className="block text-[10px] font-extrabold leading-tight" style={{ color: 'var(--color-on-meeting)' }}>
                  {title}
                </span>
                {block.slot.participantCount != null && (
                  <span className="block text-[9px] font-semibold" style={{ color: 'var(--color-on-meeting-variant)' }}>
                    {block.slot.acceptedCount ?? 0}/{block.slot.participantCount} accepted
                  </span>
                )}
              </div>

              {onDelete && (
                <button
                  type="button"
                  aria-label="Cancel meeting"
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full cursor-pointer',
                    'transition-all hover:bg-red-100 hover:text-red-600',
                    'hidden group-hover:flex',
                  )}
                  style={{ color: 'var(--color-on-meeting-variant)' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(block.slot);
                  }}
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              )}
            </div>

            {isTall && (
              <span className="px-1.5 pb-1 text-[8px] font-bold self-end" style={{ color: 'var(--color-on-meeting-variant)' }}>
                {minutesToTime(block.slot.startMinute)} – {minutesToTime(block.slot.endMinute)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
