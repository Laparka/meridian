import type { AuthorConflictTier, Availability, Day, HeatCell, MemberRange, MinuteRange, TeamTimeSlot, TimeSlot, UnavailableSlot } from '../types/calendar.ts';
import { DAYS } from '../types/calendar.ts';
import { slotsOverlap, minuteRangesOverlap } from './slot-math.ts';

const TEAM_TIME_MAX_RESULTS = 10;

interface AnnotatedCell {
  startMinute: number;
  endMinute: number;
  overlap: number;
  memberIds: string[];
  memberRanges: MemberRange[];
}

/**
 * Callers must pre-filter `unavailableRanges` to the same calendar day as
 * `slot`; this function compares minute ranges only and does not check dates.
 */
export function computeAuthorConflictStatus(
  slot: TimeSlot,
  authorAvailability: Availability[],
  unavailableRanges: MinuteRange[] = [],
): { status: AuthorConflictTier; label?: string } {
  const hasUnavailOverlap = unavailableRanges.some(
    (u) => minuteRangesOverlap(slot.startMinute, slot.endMinute, u.startMinute, u.endMinute),
  );
  if (hasUnavailOverlap) {
    return { status: 'conflict' };
  }

  for (const entry of authorAvailability) {
    if (!slotsOverlap(slot, entry.slot)) continue;
    const fullyContains =
      entry.slot.startMinute <= slot.startMinute && entry.slot.endMinute >= slot.endMinute;
    return {
      status: fullyContains ? 'free' : 'partial',
      label: entry.label || 'Available',
    };
  }
  return { status: 'conflict' };
}

const CONFLICT_ORDER: Record<AuthorConflictTier, number> = { free: 0, partial: 1, conflict: 2 };

interface WindowBest {
  startIdx: number;
  minOverlap: number;
  totalOverlap: number;
  refinedStart: number;
}

function isBetterWindow(
  minOv: number, totalOv: number,
  best: WindowBest | null,
): boolean {
  if (!best) return true;
  return minOv > best.minOverlap || (minOv === best.minOverlap && totalOv > best.totalOverlap);
}

/**
 * Adjusts the window start to the latest member-availability entry point in
 * the first cell.  Returns `null` when the adjusted start pushes the window
 * past the last cell, signalling the caller to skip this position.
 */
function refineWindowStart(
  run: AnnotatedCell[],
  startIdx: number,
  durationMinutes: number,
  targetMemberIds: Set<string>,
): number | null {
  const cellStart = run[startIdx].startMinute;
  const runEnd = run[run.length - 1].endMinute;

  let effectiveStart = cellStart;
  for (const mr of run[startIdx].memberRanges) {
    if (!targetMemberIds.has(mr.id)) continue;
    if (mr.start > effectiveStart) effectiveStart = mr.start;
  }

  if (effectiveStart + durationMinutes > runEnd) return null;
  return effectiveStart;
}

function buildCandidate(
  run: AnnotatedCell[],
  best: WindowBest,
  windowCells: number,
  day: Day,
  durationMinutes: number,
  targetMemberIds: Set<string>,
  authorAvailability: Availability[],
  unavailableSlots: UnavailableSlot[],
  idCounter: number,
  viewerTz: string,
): TeamTimeSlot {
  let windowMemberIds = new Set(run[best.startIdx].memberIds);
  for (let j = best.startIdx + 1; j < best.startIdx + windowCells; j++) {
    const cellIds = new Set(run[j].memberIds);
    windowMemberIds = new Set([...windowMemberIds].filter((id) => cellIds.has(id)));
  }

  const startMinute = best.refinedStart;
  const avgOverlap = best.totalOverlap / windowCells;
  const candidateSlot: TimeSlot = { day, startMinute, endMinute: startMinute + durationMinutes, timezone: viewerTz };
  const conflict = computeAuthorConflictStatus(candidateSlot, authorAvailability, unavailableSlots);

  return {
    id: `team-time-${idCounter}`,
    slot: candidateSlot,
    availableCount: best.minOverlap,
    totalRequested: targetMemberIds.size,
    matchPercent: Math.round((avgOverlap / targetMemberIds.size) * 100),
    authorConflict: conflict.status,
    authorConflictLabel: conflict.label,
    memberIds: [...windowMemberIds],
  };
}

export function computeTeamTimeSlots(
  heatCells: HeatCell[],
  targetMemberIds: Set<string>,
  durationMinutes: number,
  authorAvailability: Availability[] = [],
  unavailableSlots: UnavailableSlot[] = [],
  viewerTz?: string,
): TeamTimeSlot[] {
  const tz = viewerTz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (targetMemberIds.size === 0 || heatCells.length === 0 || durationMinutes <= 0) return [];

  const grouped = new Map<Day, HeatCell[]>();
  for (const cell of heatCells) {
    const arr = grouped.get(cell.day) ?? [];
    arr.push(cell);
    grouped.set(cell.day, arr);
  }

  const candidates: TeamTimeSlot[] = [];
  let idCounter = 0;

  for (const day of DAYS) {
    const dayCells = grouped.get(day);
    if (!dayCells) continue;
    const sorted = [...dayCells].sort((a, b) => a.startMinute - b.startMinute);

    const annotated: AnnotatedCell[] = sorted
      .map((cell) => {
        const filtered = cell.memberIds.filter((id) => targetMemberIds.has(id));
        const filteredRanges = cell.memberRanges.filter((mr) => targetMemberIds.has(mr.id));
        return {
          startMinute: cell.startMinute,
          endMinute: cell.endMinute,
          overlap: filtered.length,
          memberIds: filtered,
          memberRanges: filteredRanges,
        };
      })
      .filter((c) => c.overlap > 0);

    const runs: AnnotatedCell[][] = [];
    let currentRun: AnnotatedCell[] = [];
    for (const cell of annotated) {
      if (currentRun.length === 0 || cell.startMinute === currentRun[currentRun.length - 1].endMinute) {
        currentRun.push(cell);
      } else {
        if (currentRun.length > 0) runs.push(currentRun);
        currentRun = [cell];
      }
    }
    if (currentRun.length > 0) runs.push(currentRun);

    for (const run of runs) {
      const runDuration = run[run.length - 1].endMinute - run[0].startMinute;
      if (runDuration < durationMinutes) continue;

      const cellDuration = run[0].endMinute - run[0].startMinute;
      const windowCells = Math.max(1, Math.ceil(durationMinutes / cellDuration));

      if (windowCells > run.length) continue;

      let bestFree: WindowBest | null = null;
      let bestPartial: WindowBest | null = null;
      let bestAny: WindowBest | null = null;

      for (let i = 0; i <= run.length - windowCells; i++) {
        const windowEnd = run[i].startMinute + durationMinutes;
        if (windowEnd > run[run.length - 1].endMinute) break;

        let minOv = run[i].overlap;
        let totalOv = 0;
        for (let j = i; j < i + windowCells; j++) {
          minOv = Math.min(minOv, run[j].overlap);
          totalOv += run[j].overlap;
        }

        if (minOv <= 0) continue;

        const refined = refineWindowStart(run, i, durationMinutes, targetMemberIds);
        if (refined === null) continue;

        if (isBetterWindow(minOv, totalOv, bestAny)) {
          bestAny = { startIdx: i, minOverlap: minOv, totalOverlap: totalOv, refinedStart: refined };
        }

        const windowSlot: TimeSlot = { day, startMinute: refined, endMinute: refined + durationMinutes, timezone: tz };
        const { status } = computeAuthorConflictStatus(windowSlot, authorAvailability, unavailableSlots);

        if (status === 'free' && isBetterWindow(minOv, totalOv, bestFree)) {
          bestFree = { startIdx: i, minOverlap: minOv, totalOverlap: totalOv, refinedStart: refined };
        } else if (status === 'partial' && isBetterWindow(minOv, totalOv, bestPartial)) {
          bestPartial = { startIdx: i, minOverlap: minOv, totalOverlap: totalOv, refinedStart: refined };
        }
      }

      const emittedStarts = new Set<number>();
      for (const best of [bestFree, bestPartial, bestAny]) {
        if (!best || emittedStarts.has(best.startIdx)) continue;
        emittedStarts.add(best.startIdx);
        candidates.push(
          buildCandidate(run, best, windowCells, day, durationMinutes, targetMemberIds, authorAvailability, unavailableSlots, idCounter++, tz),
        );
      }
    }
  }

  candidates.sort((a, b) => {
    const conflictDiff = CONFLICT_ORDER[a.authorConflict] - CONFLICT_ORDER[b.authorConflict];
    if (conflictDiff !== 0) return conflictDiff;
    if (a.availableCount !== b.availableCount) return b.availableCount - a.availableCount;
    return b.matchPercent - a.matchPercent;
  });

  return candidates.slice(0, TEAM_TIME_MAX_RESULTS);
}
