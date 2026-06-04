import type { Day } from '../../types/calendar.ts';
import { DAYS, DAY_LABELS } from '../../lib/grid-config.ts';
import { formatDayDate } from '../../lib/time-utils.ts';
import { cn } from '../../lib/utils.ts';

interface DayHeadersProps {
  visibleDays?: Day[];
  weekDates?: Map<Day, Date>;
}

export function DayHeaders({ visibleDays, weekDates }: DayHeadersProps) {
  const days = visibleDays ?? DAYS;

  return (
    <div
      data-component="DayHeaders"
      className="grid gap-[2px] pb-3"
      style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}
    >
      {days.map((day) => {
        const globalIdx = DAYS.indexOf(day);
        const label = weekDates ? formatDayDate(day, weekDates) : DAY_LABELS[globalIdx];
        const isWeekend = globalIdx >= 5;
        return (
          <div
            key={day}
            className={cn(
              'text-center text-[11px] font-label font-semibold tracking-wider',
              isWeekend ? 'text-outline' : 'text-primary',
            )}
          >
            {label}
          </div>
        );
      })}
    </div>
  );
}
