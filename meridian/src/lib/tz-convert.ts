import type { Availability, Day, TimeSlot } from '../types/calendar.ts';
import { DAY_END_MINUTE } from './grid-config.ts';

export interface DisplaySlot {
  day: Day;
  startMinute: number;
  endMinute: number;
}

export interface ConvertedAvailability extends Availability {
  displaySlot: DisplaySlot;
}

/**
 * Resolves the wall-clock parts of a Date in a given IANA timezone.
 * Returns { year, month (0-based), day, hour, minute, dayOfWeek (0=Sun) }.
 */
function wallClock(date: Date, tz: string): { year: number; month: number; day: number; hour: number; minute: number; dayOfWeek: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(date);

  let year = 0, month = 0, day = 0, hour = 0, minute = 0;
  for (const p of parts) {
    if (p.type === 'year') year = Number(p.value);
    else if (p.type === 'month') month = Number(p.value) - 1;
    else if (p.type === 'day') day = Number(p.value);
    else if (p.type === 'hour') hour = Number(p.value) === 24 ? 0 : Number(p.value);
    else if (p.type === 'minute') minute = Number(p.value);
  }

  const approx = new Date(year, month, day);
  const dayOfWeek = approx.getDay();

  return { year, month, day, hour, minute, dayOfWeek };
}

/**
 * Builds a UTC Date representing the instant when `calendarDate` at `minuteOfDay`
 * in `tz` occurs.
 */
function toUtcInstant(calendarDate: Date, minuteOfDay: number, tz: string): Date {
  const y = calendarDate.getFullYear();
  const m = calendarDate.getMonth();
  const d = calendarDate.getDate();
  const h = Math.floor(minuteOfDay / 60);
  const min = minuteOfDay % 60;

  // Start with a naive UTC guess
  const utcGuess = new Date(Date.UTC(y, m, d, h, min, 0, 0));

  // Find the offset of tz at this guess, then correct
  const wc = wallClock(utcGuess, tz);
  const wcMinutes = wc.hour * 60 + wc.minute;
  const guessMinutes = h * 60 + min;

  // Also check day difference (can be ±1 near midnight)
  const guessDate = new Date(Date.UTC(y, m, d));
  const wcDate = new Date(wc.year, wc.month, wc.day);
  const dayDiffMs = wcDate.getTime() - guessDate.getTime();
  const dayDiffDays = Math.round(dayDiffMs / 86400000);
  const totalOffsetMinutes = dayDiffDays * 1440 + wcMinutes - guessMinutes;

  return new Date(utcGuess.getTime() - totalOffsetMinutes * 60000);
}

const DAY_OF_WEEK_TO_DAY: Record<number, Day> = {
  1: 'mon', 2: 'tue', 3: 'wed', 4: 'thu', 5: 'fri', 6: 'sat', 0: 'sun',
};

function dateToDay(dayOfWeek: number): Day | undefined {
  return DAY_OF_WEEK_TO_DAY[dayOfWeek];
}

/**
 * Converts a single TimeSlot from its stored timezone to the viewer's timezone.
 * Returns 0-2 DisplaySlots:
 * - 0 if the converted slot falls entirely outside the current week
 * - 1 for normal cases
 * - 2 when the conversion crosses midnight (split into two day segments)
 */
export function convertSlot(
  slot: TimeSlot,
  viewerTz: string,
  weekDates: Map<Day, Date>,
): DisplaySlot[] {
  if (slot.timezone === viewerTz) {
    return [{ day: slot.day, startMinute: Math.max(0, slot.startMinute), endMinute: Math.min(DAY_END_MINUTE, slot.endMinute) }];
  }

  const calendarDate = weekDates.get(slot.day);
  if (!calendarDate) return [];

  const startUtc = toUtcInstant(calendarDate, slot.startMinute, slot.timezone);
  const endUtc = toUtcInstant(calendarDate, slot.endMinute, slot.timezone);

  const startWc = wallClock(startUtc, viewerTz);
  const endWc = wallClock(endUtc, viewerTz);

  const startGridDay = dateToDay(startWc.dayOfWeek);
  const endGridDay = dateToDay(endWc.dayOfWeek);
  if (!startGridDay || !endGridDay) return [];

  const startMinuteOfDay = startWc.hour * 60 + startWc.minute;
  const endMinuteOfDay = endWc.hour * 60 + endWc.minute;

  const weekDaySet = new Set(weekDates.keys());

  if (startGridDay === endGridDay) {
    if (!weekDaySet.has(startGridDay)) return [];
    return [{ day: startGridDay, startMinute: Math.max(0, startMinuteOfDay), endMinute: Math.min(DAY_END_MINUTE, endMinuteOfDay) }];
  }

  // Cross-midnight: split into two segments
  const results: DisplaySlot[] = [];

  if (weekDaySet.has(startGridDay) && startMinuteOfDay < DAY_END_MINUTE) {
    results.push({ day: startGridDay, startMinute: startMinuteOfDay, endMinute: DAY_END_MINUTE });
  }

  if (weekDaySet.has(endGridDay) && endMinuteOfDay > 0) {
    results.push({ day: endGridDay, startMinute: 0, endMinute: endMinuteOfDay });
  }

  return results;
}

/**
 * Converts a single Availability entry to 1-2 ConvertedAvailability entries,
 * each with a `displaySlot` for rendering. The original `entry.slot` is preserved
 * for API operations (edit, delete use original coordinates + timezone).
 */
function convertAvailability(
  entry: Availability,
  viewerTz: string,
  weekDates: Map<Day, Date>,
): ConvertedAvailability[] {
  const displays = convertSlot(entry.slot, viewerTz, weekDates);
  return displays.map((displaySlot) => ({
    ...entry,
    displaySlot,
  }));
}

/**
 * Batch-converts an array of Availability entries.
 */
export function convertAvailabilityList(
  entries: Availability[],
  viewerTz: string,
  weekDates: Map<Day, Date>,
): ConvertedAvailability[] {
  return entries.flatMap((entry) => convertAvailability(entry, viewerTz, weekDates));
}

/**
 * Re-projects an array of Availability entries into viewer-timezone coordinates.
 *
 * Unlike `convertAvailabilityList` (which keeps the original slot and attaches a
 * separate `displaySlot`), this helper replaces `slot` itself with the viewer-tz
 * day/start/end and stamps `slot.timezone = viewerTz`. The result is still an
 * `Availability[]` and can be fed directly into algorithms that compare against
 * viewer-tz heat cells (`computeBestSlots`, `computeTeamTimeSlots`).
 *
 * An entry that crosses midnight in the viewer tz produces two Availability
 * entries with suffixed ids (`${id}#2`) so React keys and downstream maps stay
 * unique. Entries that fall entirely outside the visible week are dropped.
 *
 * Use this when you need to reason about author availability in the same
 * coordinate space the user is looking at — for example so that highlighting
 * a "top suggestion" lands on the slot the user actually sees on the grid.
 */
export function toViewerCoordAvailability(
  entries: Availability[],
  viewerTz: string,
  weekDates: Map<Day, Date>,
): Availability[] {
  const converted = convertAvailabilityList(entries, viewerTz, weekDates);
  const idCounts = new Map<string, number>();
  return converted.map((c) => {
    const { displaySlot, ...rest } = c;
    const n = (idCounts.get(rest.id) ?? 0) + 1;
    idCounts.set(rest.id, n);
    return {
      ...rest,
      id: n === 1 ? rest.id : `${rest.id}#${n}`,
      slot: {
        day: displaySlot.day,
        startMinute: displaySlot.startMinute,
        endMinute: displaySlot.endMinute,
        timezone: viewerTz,
      },
    };
  });
}

/**
 * Computes the UTC offset difference in minutes between two timezones at a given instant.
 * Positive means `toTz` is ahead of `fromTz`.
 */
export function getOffsetDelta(fromTz: string, toTz: string, atDate: Date = new Date()): number {
  if (fromTz === toTz) return 0;

  const fromWc = wallClock(atDate, fromTz);
  const toWc = wallClock(atDate, toTz);

  const fromMinutes = fromWc.hour * 60 + fromWc.minute;
  const toMinutes = toWc.hour * 60 + toWc.minute;

  // Account for day wrapping
  const fromDays = new Date(fromWc.year, fromWc.month, fromWc.day).getTime();
  const toDays = new Date(toWc.year, toWc.month, toWc.day).getTime();
  const dayDiff = Math.round((toDays - fromDays) / 86400000);

  return dayDiff * 1440 + (toMinutes - fromMinutes);
}

