import { memo } from 'react';
import { SLOT_HEIGHT, GRID_GUTTER_PX } from '../../lib/grid-config.ts';
import { getSlotRanges } from '../../lib/time-utils.ts';

const slotRanges = getSlotRanges();

export const DayColumn = memo(function DayColumn() {
  return (
    <div data-component="DayColumn" className="flex flex-col border-r border-outline-variant/40 last:border-r-0">
      {slotRanges.map((range) => (
        <div
          key={range.start}
          className="relative border-b border-outline-variant/20 bg-surface-container-lowest"
          style={{ height: SLOT_HEIGHT }}
        />
      ))}
      <div aria-hidden style={{ height: GRID_GUTTER_PX }} />
    </div>
  );
});
