export { DAYS } from '../types/calendar.ts';

export const SLOT_HEIGHT = 40;
export const HOUR_HEIGHT = SLOT_HEIGHT * 2;
export const MINUTE_PX = SLOT_HEIGHT / 30;
export const TIME_COLUMN_WIDTH = 48;
export const CELL_GAP = 1;
export const DAY_START_HOUR = 0;
export const DAY_END_HOUR = 24;
export const DAY_END_MINUTE = 1425;
export const SLOT_MINUTES = 30;
export const SNAP_MINUTES = 15;
export const TOTAL_SLOTS = (DAY_END_HOUR - DAY_START_HOUR) * (60 / SLOT_MINUTES);
export const GRID_GUTTER_PX = (DAY_END_HOUR * 60 - DAY_END_MINUTE) * MINUTE_PX;

export const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

export const ALLOWED_BLOCK_COLORS: ReadonlySet<string> = new Set([
  '#6366f1', // indigo
  '#3b82f6', // blue
  '#06b6d4', // cyan
  '#10b981', // emerald
  '#f59e0b', // amber
  '#f97316', // orange
  '#ef4444', // red
  '#ec4899', // pink
  '#8b5cf6', // violet
  '#64748b', // slate
]);

export function resolveBlockColor(color: string | undefined): string | undefined {
  if (color === undefined) return undefined;
  if (ALLOWED_BLOCK_COLORS.has(color)) return color;
  console.info(`[meridian] Rejected block color "${color}" — not in ALLOWED_BLOCK_COLORS, falling back to theme default`);
  return undefined;
}
