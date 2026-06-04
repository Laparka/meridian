import type { TimeSlot } from '../../types/calendar.ts';
import { calculateSlotPosition } from '../../lib/position-utils.ts';

interface SlotHighlightOverlayProps {
  slot: TimeSlot;
  dayOffset: number;
  columnCount: number;
}

export function SlotHighlightOverlay({ slot, dayOffset, columnCount }: SlotHighlightOverlayProps) {
  const pos = calculateSlotPosition(slot);
  const relIndex = pos.dayIndex - dayOffset;

  if (relIndex < 0 || relIndex >= columnCount) return null;

  return (
    <div
      className="slot-highlight-overlay pointer-events-none absolute z-[var(--z-highlight)] rounded-xl border-2 border-secondary shadow-lg"
      style={{
        top: pos.top,
        height: pos.height,
        left: `calc(${relIndex} * 100% / ${columnCount})`,
        width: `calc(100% / ${columnCount})`,
        transformOrigin: 'center center',
      }}
    />
  );
}
