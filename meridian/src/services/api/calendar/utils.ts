import type { Availability, Day, HeatCell, MemberRange, PreferredSlot } from '../../../types/calendar.ts';
import { DAYS } from '../../../types/calendar.ts';
import { slotsOverlap } from '../../../lib/overlap-utils.ts';
import { convertSlot, type DisplaySlot } from '../../../lib/tz-convert.ts';

const SLOT_DURATION = 30;
const DAY_START = 0;
const DAY_END = 1440;

export { DAY_START, DAY_END, SLOT_DURATION };

export function buildHeatMap(
  allAvailability: Availability[],
  viewerTz?: string,
  weekDates?: Map<Day, Date>,
): HeatCell[] {
  const cells: HeatCell[] = [];

  interface FlatSlot { day: Day; startMinute: number; endMinute: number; ownerId: string }
  const flatSlots: FlatSlot[] = [];

  for (const entry of allAvailability) {
    if (entry.type === 'author') continue;
    let displays: DisplaySlot[];
    if (viewerTz && weekDates) {
      displays = convertSlot(entry.slot, viewerTz, weekDates);
    } else {
      displays = [{ day: entry.slot.day, startMinute: Math.max(0, entry.slot.startMinute), endMinute: Math.min(1425, entry.slot.endMinute) }];
    }
    for (const ds of displays) {
      flatSlots.push({ day: ds.day, startMinute: ds.startMinute, endMinute: ds.endMinute, ownerId: entry.ownerId });
    }
  }

  for (const day of DAYS) {
    for (let minute = DAY_START; minute < DAY_END; minute += SLOT_DURATION) {
      const slotEnd = minute + SLOT_DURATION;
      const memberIds: string[] = [];
      const memberRanges: MemberRange[] = [];

      for (const fs of flatSlots) {
        if (fs.day !== day) continue;
        if (fs.startMinute < slotEnd && fs.endMinute > minute) {
          if (!memberIds.includes(fs.ownerId)) {
            memberIds.push(fs.ownerId);
            memberRanges.push({
              id: fs.ownerId,
              start: Math.max(minute, fs.startMinute),
              end: Math.min(slotEnd, fs.endMinute),
            });
          }
        }
      }

      cells.push({
        day,
        startMinute: minute,
        endMinute: slotEnd,
        count: memberIds.length,
        memberIds,
        memberRanges,
      });
    }
  }

  return cells;
}

export function computePreferredSlots(
  authorAvailability: Availability[],
  heatCells: HeatCell[],
  totalMembers: number,
): PreferredSlot[] {
  if (authorAvailability.length === 0 || totalMembers === 0) return [];

  const results: PreferredSlot[] = [];

  for (const entry of authorAvailability) {
    const overlapping = heatCells.filter((cell) => slotsOverlap(entry.slot, cell));

    if (overlapping.length === 0) continue;

    const allMemberIds = new Set<string>();
    for (const cell of overlapping) {
      for (const id of cell.memberIds) {
        allMemberIds.add(id);
      }
    }

    const avgCount =
      overlapping.reduce((sum, c) => sum + c.count, 0) / overlapping.length;

    results.push({
      id: `pref-${results.length + 1}`,
      slot: { ...entry.slot },
      overlapCount: allMemberIds.size,
      matchPercent: Math.round((avgCount / totalMembers) * 100),
    });
  }

  return results.sort((a, b) => b.matchPercent - a.matchPercent);
}
