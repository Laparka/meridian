import type { HeatCell } from '../types/calendar.ts';

export function computeGlobalDensity(
  heatCells: HeatCell[],
  totalMembers: number,
): { percent: number; peakRange: string } {
  if (totalMembers === 0 || heatCells.length === 0) {
    return { percent: 0, peakRange: '' };
  }

  const nonEmpty = heatCells.filter((c) => c.count > 0);
  if (nonEmpty.length === 0) return { percent: 0, peakRange: '' };

  const avgDensity = nonEmpty.reduce((s, c) => s + c.count, 0) / heatCells.length;
  const percent = Math.round((avgDensity / totalMembers) * 100);

  const byHour = new Map<number, number>();
  for (const cell of heatCells) {
    const hour = Math.floor(cell.startMinute / 60);
    byHour.set(hour, (byHour.get(hour) ?? 0) + cell.count);
  }

  let peakHour = 0;
  let peakVal = 0;
  for (const [hour, val] of byHour) {
    if (val > peakVal) {
      peakVal = val;
      peakHour = hour;
    }
  }

  const endHour = Math.min(peakHour + 4, 23);
  const fmt = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
  const peakRange = `${fmt(peakHour)}-${fmt(endHour)}`;

  return { percent: Math.min(percent, 100), peakRange };
}
