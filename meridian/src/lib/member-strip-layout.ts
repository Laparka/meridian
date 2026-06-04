import type { Day } from '../types/calendar.ts';
import type { ConvertedAvailability } from './tz-convert.ts';

const PREFERRED_STRIP_WIDTH = 3;
const MIN_STRIP_WIDTH = 0.5;
const MIN_GAP = 0;
const STRIP_PADDING = 1;

export interface PerDayIndices {
  indexByDay: Map<Day, Map<string, number>>;
  maxPerDay: number;
}

export function buildPerDayIndices(
  strips: Map<string, ConvertedAvailability[]>,
  selectedIds: Set<string>,
  visibleDays: Day[],
): PerDayIndices {
  const indexByDay = new Map<Day, Map<string, number>>();
  let maxPerDay = 0;

  for (const day of visibleDays) {
    const membersInDay = new Map<string, number>();
    let seq = 0;
    for (const memberId of selectedIds) {
      const entries = strips.get(memberId);
      if (entries?.some((e) => e.displaySlot.day === day)) {
        membersInDay.set(memberId, seq++);
      }
    }
    indexByDay.set(day, membersInDay);
    if (seq > maxPerDay) maxPerDay = seq;
  }

  return { indexByDay, maxPerDay };
}

export interface StripLayout {
  width: number;
  gap: number;
  useDensity: boolean;
}

export function computeStripLayout(columnWidth: number, maxPerDay: number): StripLayout {
  if (maxPerDay <= 0) return { width: PREFERRED_STRIP_WIDTH, gap: 1, useDensity: false };

  const usable = columnWidth - STRIP_PADDING * 2;

  const idealTotal = maxPerDay * PREFERRED_STRIP_WIDTH + (maxPerDay - 1);
  if (idealTotal <= usable) {
    return { width: PREFERRED_STRIP_WIDTH, gap: 1, useDensity: false };
  }

  const minTotal = maxPerDay * MIN_STRIP_WIDTH + (maxPerDay - 1) * MIN_GAP;
  if (minTotal > usable) {
    return { width: MIN_STRIP_WIDTH, gap: MIN_GAP, useDensity: true };
  }

  const w = usable / maxPerDay;
  if (w >= 1.5) {
    const gap = Math.max(MIN_GAP, Math.min(0.5, w * 0.15));
    const stripW = (usable - gap * (maxPerDay - 1)) / maxPerDay;
    return { width: stripW, gap, useDensity: false };
  }

  return { width: usable / maxPerDay, gap: MIN_GAP, useDensity: false };
}

export { PREFERRED_STRIP_WIDTH, MIN_STRIP_WIDTH, STRIP_PADDING };
