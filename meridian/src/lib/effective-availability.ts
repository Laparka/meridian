import type { Availability, Day } from '../types/calendar.ts';
import { isoDateToDay, dayToISODate } from './time-utils.ts';

/**
 * Merges recurring and date-specific (once) availability for a given week.
 *
 * Three independent layers, ordered by createdAtUtc timestamp:
 *   Layer 1 — Recurring availability (shows every week, lowest priority)
 *   Layer 2 — Single-occurrence availability (date-specific, higher priority)
 *   Layer 3 — Unavailability (visual overlay only, handled by UnavailableOverlay)
 *
 * Returns entries sorted by createdAtUtc so newer entries render on top.
 */
export function computeEffectiveAvailability(
  declared: Availability[],
  weekDates: Map<Day, Date>,
): Availability[] {
  const weekISOByDay = new Map<Day, string>();
  for (const [day] of weekDates) {
    weekISOByDay.set(day, dayToISODate(day, weekDates));
  }

  const result: Availability[] = [];

  for (const entry of declared) {
    if (entry.recurrence === 'once') {
      if (!entry.date) continue;
      const entryDay = isoDateToDay(entry.date);
      const weekISO = weekISOByDay.get(entryDay);
      if (weekISO === entry.date) result.push(entry);
    } else {
      result.push(entry);
    }
  }

  result.sort((a, b) => {
    if (a.recurrence !== b.recurrence) {
      return a.recurrence === 'weekly' ? -1 : 1;
    }
    return a.createdAtUtc.localeCompare(b.createdAtUtc);
  });

  return result;
}
