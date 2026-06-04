import { DAYS } from '../../types/calendar.ts';
import { DAY_LABELS } from '../../lib/grid-config.ts';
import { minutesToTime } from '../../lib/time-utils.ts';
import { useBestSlotsContext } from '../../context/BestSlotsContext.tsx';

export function InsightCards() {
  const { slots, hasAuthorAvailability, density } = useBestSlotsContext();

  const topSlot = slots[0];
  const topDayLabel = topSlot
    ? DAY_LABELS[DAYS.indexOf(topSlot.slot.day)] ?? topSlot.slot.day.toUpperCase()
    : null;

  return (
    <div className="flex flex-col gap-3 pt-4" data-component="InsightCards">
      {/* Global Density */}
      <div className="rounded-xl bg-surface-container-lowest p-4 ambient-shadow">
        <span className="text-[9px] font-black uppercase tracking-widest text-outline">
          Global Density
        </span>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="font-headline text-3xl font-extrabold text-primary">
            {density.percent}%
          </span>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-on-surface-variant">
          {density.peakRange
            ? `Most active ${density.peakRange}`
            : 'No activity data yet'}
        </p>
      </div>

      {/* Next Major Sync */}
      <div className="relative overflow-hidden rounded-xl signature-gradient p-4 ambient-shadow">
        <div className="pointer-events-none absolute -top-8 -right-8 h-28 w-28 rounded-full bg-on-primary/10 blur-2xl" />

        <span className="text-[9px] font-black uppercase tracking-widest text-on-primary/60">
          Next Major Sync
        </span>

        {topSlot ? (
          <div className="mt-1">
            <h3 className="font-headline text-xl font-extrabold text-on-primary">
              {topDayLabel} Session
            </h3>
            <p className="mt-0.5 text-[11px] leading-snug text-on-primary/80">
              {hasAuthorAvailability
                ? `Best overlap ${minutesToTime(topSlot.slot.startMinute)} – ${minutesToTime(topSlot.slot.endMinute)}`
                : `Hottest window ${minutesToTime(topSlot.slot.startMinute)} – ${minutesToTime(topSlot.slot.endMinute)}`}
            </p>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-on-primary/30 bg-on-primary/20 px-2.5 py-1 backdrop-blur-md">
              <span className="text-[8px] font-bold uppercase tracking-widest text-on-primary/70">
                Match
              </span>
              <span className="font-headline text-base font-extrabold text-on-primary">
                {topSlot.matchPercent}%
              </span>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-on-primary/80">
            Add availability to find sync times
          </p>
        )}
      </div>
    </div>
  );
}
