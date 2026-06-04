import { memo } from 'react';
import type { PreferredSlot } from '../../types/calendar.ts';
import { DAYS } from '../../types/calendar.ts';
import { minutesToTime } from '../../lib/time-utils.ts';
import { useBestSlotsContext } from '../../context/BestSlotsContext.tsx';
import { DAY_LABELS } from '../../lib/grid-config.ts';

interface BestSlotChipProps {
  slot: PreferredSlot;
}

export const BestSlotChip = memo(function BestSlotChip({ slot }: BestSlotChipProps) {
  const { highlightSlot } = useBestSlotsContext();

  const dayLabel = DAY_LABELS[DAYS.indexOf(slot.slot.day)] ?? slot.slot.day.toUpperCase();
  const timeRange = `${dayLabel} ${minutesToTime(slot.slot.startMinute)} – ${minutesToTime(slot.slot.endMinute)}`;

  return (
    <button
      data-component="BestSlotChip"
      type="button"
      onClick={() => highlightSlot(slot.slot)}
      className="flex cursor-pointer items-center gap-2 rounded-full border border-secondary/20 bg-secondary-container/30 px-4 py-2 transition-all hover:scale-[1.02] hover:bg-secondary-container/50 active:scale-95"
    >
      <span className="material-symbols-outlined scale-75 text-secondary">
        stars
      </span>
      <span className="text-sm font-bold text-on-surface">
        {timeRange}
      </span>
      <span className="ml-1 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-black text-on-secondary">
        {slot.matchPercent}% MATCH
      </span>
    </button>
  );
});
