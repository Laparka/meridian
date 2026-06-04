import { SLOT_HEIGHT, DAY_START_HOUR, SNAP_MINUTES } from './grid-config.ts';

interface GridCoords {
  dayIndex: number;
  minute: number;
}

/**
 * Convert a pointer event's page coordinates to grid-relative
 * day column index and snapped minute value.
 * `gridEl` must be the element wrapping the visible day columns (excluding time labels).
 * `columnCount` is the number of visible columns (defaults to 7 for full-week view).
 */
export function pointerToGridCoords(
  e: { clientX: number; clientY: number },
  gridEl: HTMLElement,
  columnCount = 7,
): GridCoords {
  const rect = gridEl.getBoundingClientRect();
  const x = e.clientX - rect.left + gridEl.scrollLeft;
  const y = e.clientY - rect.top + gridEl.scrollTop;

  const colWidth = rect.width / columnCount;
  const dayIndex = Math.max(0, Math.min(columnCount - 1, Math.floor(x / colWidth)));

  const rawMinute = DAY_START_HOUR * 60 + (y / SLOT_HEIGHT) * 30;
  const minute = Math.round(rawMinute / SNAP_MINUTES) * SNAP_MINUTES;

  return { dayIndex, minute };
}
