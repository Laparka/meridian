import type { Availability, Day, HeatCell, PreferredSlot, TimeSlot } from '../types/calendar.ts';
import { DAYS } from '../types/calendar.ts';
import { slotsOverlap } from './slot-math.ts';

const MAX_RESULTS = 3;

function countSelectedMembers(cell: HeatCell, targetMemberIds: Set<string> | null): number {
  if (!targetMemberIds) return cell.count;
  return cell.memberIds.filter((id) => targetMemberIds.has(id)).length;
}

export function computeBestSlots(
  authorAvailability: Availability[],
  heatCells: HeatCell[],
  targetMemberIds: Set<string>,
): PreferredSlot[] {
  const memberCount = targetMemberIds.size;
  if (memberCount === 0) return [];

  const results: PreferredSlot[] = [];

  for (const entry of authorAvailability) {
    const overlapping = heatCells.filter((cell) => slotsOverlap(entry.slot, cell));
    if (overlapping.length === 0) continue;

    const totalCount = overlapping.reduce(
      (sum, c) => sum + countSelectedMembers(c, targetMemberIds),
      0,
    );
    if (totalCount === 0) continue;

    const avgCount = totalCount / overlapping.length;
    const matchPercent = Math.round((avgCount / memberCount) * 100);

    results.push({
      id: entry.id,
      slot: entry.slot,
      overlapCount: Math.round(avgCount),
      matchPercent: Math.min(matchPercent, 100),
    });
  }

  results.sort((a, b) => b.matchPercent - a.matchPercent);
  return results.slice(0, MAX_RESULTS);
}

export function computeHottestSlots(
  heatCells: HeatCell[],
  targetMemberIds: Set<string>,
  viewerTz?: string,
): PreferredSlot[] {
  const tz = viewerTz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const memberCount = targetMemberIds.size;
  if (memberCount === 0 || heatCells.length === 0) return [];

  const grouped = new Map<Day, HeatCell[]>();
  for (const cell of heatCells) {
    const arr = grouped.get(cell.day) ?? [];
    arr.push(cell);
    grouped.set(cell.day, arr);
  }

  const contiguous: { slot: TimeSlot; avgCount: number }[] = [];

  for (const day of DAYS) {
    const dayCells = grouped.get(day);
    if (!dayCells) continue;
    const sorted = [...dayCells].sort((a, b) => a.startMinute - b.startMinute);

    let runStart = -1;
    let runEnd = -1;
    let runSum = 0;
    let runLen = 0;

    for (const cell of sorted) {
      const selected = countSelectedMembers(cell, targetMemberIds);
      if (selected === 0) {
        if (runLen > 0) {
          contiguous.push({
            slot: { day, startMinute: runStart, endMinute: runEnd, timezone: tz },
            avgCount: runSum / runLen,
          });
        }
        runLen = 0;
        continue;
      }

      if (runLen === 0 || cell.startMinute !== runEnd) {
        if (runLen > 0) {
          contiguous.push({
            slot: { day, startMinute: runStart, endMinute: runEnd, timezone: tz },
            avgCount: runSum / runLen,
          });
        }
        runStart = cell.startMinute;
        runEnd = cell.endMinute;
        runSum = selected;
        runLen = 1;
      } else {
        runEnd = cell.endMinute;
        runSum += selected;
        runLen++;
      }
    }

    if (runLen > 0) {
      contiguous.push({
        slot: { day, startMinute: runStart, endMinute: runEnd, timezone: tz },
        avgCount: runSum / runLen,
      });
    }
  }

  contiguous.sort((a, b) => b.avgCount - a.avgCount);

  return contiguous.slice(0, MAX_RESULTS).map((entry, i) => {
    const matchPercent = Math.round((entry.avgCount / memberCount) * 100);
    return {
      id: `hot-${i}`,
      slot: entry.slot,
      overlapCount: Math.round(entry.avgCount),
      matchPercent: Math.min(matchPercent, 100),
    };
  });
}
