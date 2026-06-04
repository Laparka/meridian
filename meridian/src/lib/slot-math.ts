import type { Day, TimeSlot } from '../types/calendar.ts';
import { DAY_END_MINUTE } from './grid-config.ts';

export function slotsOverlap(a: { day: Day; startMinute: number; endMinute: number }, b: { day: Day; startMinute: number; endMinute: number }): boolean {
  return a.day === b.day && a.startMinute < b.endMinute && a.endMinute > b.startMinute;
}

export function minuteRangesOverlap(
  aStart: number, aEnd: number,
  bStart: number, bEnd: number,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

export function validateSlot(slot: TimeSlot): void {
  if (
    typeof slot.startMinute !== 'number'
    || typeof slot.endMinute !== 'number'
    || slot.startMinute < 0
    || slot.endMinute > DAY_END_MINUTE
    || slot.startMinute >= slot.endMinute
  ) {
    throw new Error(
      `Invalid slot: startMinute=${slot.startMinute}, endMinute=${slot.endMinute} (valid: 0 <= start < end <= ${DAY_END_MINUTE})`,
    );
  }
}
