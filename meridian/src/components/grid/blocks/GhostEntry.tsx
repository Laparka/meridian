import type { TimeSlot } from '../../../types/calendar.ts';
import { calculateSlotPosition } from '../../../lib/position-utils.ts';
import { minutesToTime } from '../../../lib/time-utils.ts';
import { resolveBlockColor } from '../../../lib/grid-config.ts';

interface GhostEntryProps {
  slot: TimeSlot;
  dayOffset?: number;
  columnCount?: number;
  label?: string;
  color?: string;
}

export function GhostEntry({ slot, dayOffset = 0, columnCount = 7, label, color: rawColor }: GhostEntryProps) {
  const pos = calculateSlotPosition(slot);
  const relIndex = pos.dayIndex - dayOffset;
  const timeLabel = `${minutesToTime(slot.startMinute)} – ${minutesToTime(slot.endMinute)}`;

  if (relIndex < 0 || relIndex >= columnCount) return null;

  const color = resolveBlockColor(rawColor);
  const borderColor = color ? `${color}66` : undefined;
  const bgColor = color ? `${color}14` : undefined;

  return (
    <div
      data-component="GhostEntry"
      className="pointer-events-none absolute z-[var(--z-ghost)] flex flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-dashed shadow-lg"
      style={{
        top: pos.top,
        height: pos.height,
        left: `calc(${relIndex} * 100% / ${columnCount})`,
        width: `calc(100% / ${columnCount} - 2px)`,
        borderColor: borderColor ?? 'var(--color-ghost-border)',
        backgroundColor: bgColor ?? 'var(--color-ghost-bg)',
      }}
    >
      {label && (
        <span
          className="truncate text-[9px] font-bold px-1"
          style={color ? { color } : undefined}
        >
          {label}
        </span>
      )}
      <span
        className="text-xs font-semibold"
        style={color ? { color } : undefined}
      >
        {timeLabel}
      </span>
    </div>
  );
}
