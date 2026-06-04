import type { Day, TimeSlot } from '../types/calendar.ts';
import { DAYS } from '../types/calendar.ts';
import { minutesToPx } from './time-utils.ts';
import { DAY_START_HOUR, DAY_END_MINUTE, SLOT_MINUTES } from './grid-config.ts';

const MIN_MINUTE = DAY_START_HOUR * 60;
const MAX_MINUTE = DAY_END_MINUTE;
const MIN_DURATION = SLOT_MINUTES;

export interface SlotPosition {
  top: number;
  height: number;
  dayIndex: number;
}

export function calculateSlotPosition(slot: TimeSlot): SlotPosition {
  const dayIndex = DAYS.indexOf(slot.day);
  const top = minutesToPx(Math.max(slot.startMinute, MIN_MINUTE));
  const bottomPx = minutesToPx(Math.min(slot.endMinute, MAX_MINUTE));
  const height = bottomPx - top;

  return { top, height: Math.max(height, 0), dayIndex };
}

export function clampSlot(slot: TimeSlot): TimeSlot {
  let start = Math.max(slot.startMinute, MIN_MINUTE);
  let end = Math.min(slot.endMinute, MAX_MINUTE);

  if (end - start < MIN_DURATION) {
    end = start + MIN_DURATION;
    if (end > MAX_MINUTE) {
      end = MAX_MINUTE;
      start = end - MIN_DURATION;
    }
  }

  return { day: slot.day, startMinute: start, endMinute: end, timezone: slot.timezone };
}

export function dayIndexToDay(index: number): Day {
  return DAYS[Math.max(0, Math.min(index, DAYS.length - 1))];
}
