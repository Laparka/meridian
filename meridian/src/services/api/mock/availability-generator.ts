import type { Availability, Day } from '../../../types/calendar.ts';

const DAY_END = 1425;

let seq = 0;

function nextId(): string {
  seq += 1;
  return `avail-${String(seq).padStart(4, '0')}`;
}

function pseudoRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return s / 2147483647;
  };
}

const WEEKDAY_STARTS = [480, 540, 570, 600, 630, 660, 780, 810, 840, 900];
const WEEKEND_STARTS = [600, 660, 720, 780];
const DURATION_OPTIONS = [60, 90, 120, 150, 180];
const LABEL_OPTIONS = ['Morning Slot', 'Focus Time', 'Office Hours', 'Deep Work', 'Team Sync', undefined];
const COLOR_OPTIONS = ['#4f46e5', '#059669', '#d97706', '#dc2626', '#7c3aed', undefined];

export function generateMemberAvailability(
  workspaceId: string,
  memberId: string,
  memberIndex: number,
  memberTimezone?: string,
): Availability[] {
  const tz = memberTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = new Date().toISOString();
  const rng = pseudoRandom(memberIndex * 1337 + 42);
  const entries: Availability[] = [];
  const entryCount = 2 + Math.floor(rng() * 4);

  for (let i = 0; i < entryCount; i++) {
    const isWeekend = rng() < 0.12;
    const dayPool: Day[] = isWeekend ? ['sat', 'sun'] : ['mon', 'tue', 'wed', 'thu', 'fri'];
    const day = dayPool[Math.floor(rng() * dayPool.length)];

    const starts = isWeekend ? WEEKEND_STARTS : WEEKDAY_STARTS;
    const startMinute = starts[Math.floor(rng() * starts.length)];
    const duration = DURATION_OPTIONS[Math.floor(rng() * DURATION_OPTIONS.length)];
    const endMinute = Math.min(startMinute + duration, DAY_END);

    if (endMinute <= startMinute) continue;

    const label = LABEL_OPTIONS[Math.floor(rng() * LABEL_OPTIONS.length)];
    const color = COLOR_OPTIONS[Math.floor(rng() * COLOR_OPTIONS.length)];

    entries.push({
      id: nextId(),
      workspaceId,
      ownerId: memberId,
      type: 'other',
      recurrence: 'weekly',
      slot: { day, startMinute, endMinute, timezone: tz },
      label,
      color,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  }

  return entries;
}

export function makeAvailabilityId(): string {
  return nextId();
}
