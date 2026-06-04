import { SLOT_HEIGHT, TOTAL_SLOTS, TIME_COLUMN_WIDTH, GRID_GUTTER_PX } from '../../lib/grid-config.ts';
import { getHourLabels } from '../../lib/time-utils.ts';

const hourLabels = getHourLabels();

export function TimeLabels() {
  const rows: React.ReactNode[] = [];

  for (let i = 0; i < TOTAL_SLOTS; i++) {
    const isHourBoundary = i % 2 === 0;
    rows.push(
      <div
        key={i}
        className="flex items-center justify-end border-b border-transparent pr-3 text-[11px] font-label text-outline"
        style={{ height: SLOT_HEIGHT }}
      >
        {isHourBoundary ? hourLabels[i / 2] : null}
      </div>,
    );
  }

  return (
    <div data-component="TimeLabels" className="shrink-0" style={{ width: TIME_COLUMN_WIDTH }}>
      {rows}
      <div aria-hidden style={{ height: GRID_GUTTER_PX }} />
    </div>
  );
}
