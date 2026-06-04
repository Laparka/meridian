import type { Day } from '../types/calendar.ts';
import { DAYS } from '../types/calendar.ts';
import {
  SLOT_HEIGHT,
  DAY_START_HOUR,
  DAY_END_HOUR,
  SLOT_MINUTES,
  SNAP_MINUTES,
} from './grid-config.ts';

const DAY_START_MINUTE = DAY_START_HOUR * 60;

export function minutesToTime(m: number): string {
  const h = Math.floor(m / 60) % 24;
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function minutesToPx(m: number): number {
  const offset = m - DAY_START_MINUTE;
  const slotIndex = offset / SLOT_MINUTES;
  return slotIndex * SLOT_HEIGHT;
}

export function pxToMinutes(px: number): number {
  const slotIndex = px / SLOT_HEIGHT;
  return DAY_START_MINUTE + slotIndex * SLOT_MINUTES;
}

export function snapToGrid(m: number): number {
  return Math.round(m / SNAP_MINUTES) * SNAP_MINUTES;
}

export interface SlotRange {
  start: number;
  end: number;
}

export function getSlotRanges(): SlotRange[] {
  const ranges: SlotRange[] = [];
  const startMinute = DAY_START_HOUR * 60;
  const endMinute = DAY_END_HOUR * 60;

  for (let m = startMinute; m < endMinute; m += SLOT_MINUTES) {
    ranges.push({ start: m, end: m + SLOT_MINUTES });
  }

  return ranges;
}

export function getHourLabels(): string[] {
  const labels: string[] = [];
  for (let h = DAY_START_HOUR; h < DAY_END_HOUR; h++) {
    labels.push(minutesToTime(h * 60));
  }
  return labels;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function getWeekDates(mondayISO?: string): Map<Day, Date> {
  let monday: Date;
  if (mondayISO) {
    monday = new Date(mondayISO + 'T00:00:00');
  } else {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const mondayOffset = (now.getDay() + 6) % 7;
    monday = new Date(now);
    monday.setDate(now.getDate() - mondayOffset);
  }

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const map = new Map<Day, Date>();
  for (let i = 0; i < DAYS.length; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    if (!mondayISO && d < now) d.setDate(d.getDate() + 7);
    map.set(DAYS[i], d);
  }
  return map;
}

export function formatDayDate(day: Day, weekDates: Map<Day, Date>): string {
  const date = weekDates.get(day);
  if (!date) return day.toUpperCase();
  const dayIdx = DAYS.indexOf(day);
  return `${SHORT_DAYS[dayIdx]}, ${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function dayToISODate(day: Day, weekDates: Map<Day, Date>): string {
  const date = weekDates.get(day);
  if (!date) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getUtcOffsetShort(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch { return ''; }
}

export function getFriendlyTzName(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'long' }).formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? tz;
  } catch { return tz; }
}

export function isoDateToDay(iso: string): Day {
  const date = new Date(iso + 'T00:00:00');
  const jsDay = date.getDay(); // 0 = Sunday … 6 = Saturday
  // Convert JS Sunday-first (0–6) to Monday-first (0–6): Sun→6, Mon→0, …, Sat→5
  const idx = (jsDay + 6) % 7;
  return DAYS[idx];
}
