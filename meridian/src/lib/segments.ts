import type { MinuteRange } from '../types/calendar.ts';

interface Segment {
  startMinute: number;
  endMinute: number;
}

/**
 * Splits the time range [startMinute, endMinute] by subtracting all
 * unavailable ranges, returning the visible free segments.
 *
 * Callers must pre-filter ranges to the same calendar day as the entry;
 * this function operates on minute ranges only and does not check dates.
 */
export function computeSegments(
  startMinute: number,
  endMinute: number,
  unavailable: MinuteRange[],
): Segment[] {
  let fragments: Segment[] = [{ startMinute, endMinute }];
  for (const u of unavailable) {
    const next: Segment[] = [];
    for (const f of fragments) {
      if (u.endMinute <= f.startMinute || u.startMinute >= f.endMinute) {
        next.push(f);
        continue;
      }
      if (u.startMinute > f.startMinute) {
        next.push({ startMinute: f.startMinute, endMinute: u.startMinute });
      }
      if (u.endMinute < f.endMinute) {
        next.push({ startMinute: u.endMinute, endMinute: f.endMinute });
      }
    }
    fragments = next;
  }
  return fragments;
}
