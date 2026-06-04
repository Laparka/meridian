import { useMemo } from 'react';
import { cn } from '../../lib/utils.ts';
import type { CollaborationWindow } from '../../types/member.ts';
import { getOffsetDelta } from '../../lib/tz-convert.ts';

interface CollaborationBadgeProps {
  windows?: CollaborationWindow[];
  memberTz?: string;
  viewerTz?: string;
}

const RULER_START = 0;    // 12:00 AM
const RULER_END   = 1440; // 12:00 AM (next day)
const RULER_SPAN  = RULER_END - RULER_START;

const TICK_HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

function minuteToLabel(hour: number): string {
  if (hour === 0 || hour === 24) return '12a';
  if (hour === 12) return '12p';
  return hour < 12 ? `${hour}a` : `${hour - 12}p`;
}

function minuteToTime(m: number): string {
  const h = Math.floor(m / 60);
  const mm = m % 60;
  if (h === 0 || h === 24) return mm === 0 ? '12am' : `12:${String(mm).padStart(2, '0')}am`;
  const suffix = h < 12 ? 'am' : 'pm';
  const display = h > 12 ? h - 12 : h;
  return mm === 0 ? `${display}${suffix}` : `${display}:${String(mm).padStart(2, '0')}${suffix}`;
}

function toPct(minute: number): number {
  return ((Math.max(RULER_START, Math.min(RULER_END, minute)) - RULER_START) / RULER_SPAN) * 100;
}

export function CollaborationBadge({ windows, memberTz, viewerTz }: CollaborationBadgeProps) {
  const converted = useMemo(() => {
    if (!windows || windows.length === 0) return windows;
    if (!memberTz || !viewerTz || memberTz === viewerTz) return windows;
    const delta = getOffsetDelta(memberTz, viewerTz);
    return windows.map((w) => {
      let start = w.startMinute + delta;
      let end = w.endMinute + delta;
      start = Math.max(0, Math.min(1440, start));
      end = Math.max(0, Math.min(1440, end));
      if (end <= start) return null;
      return { ...w, startMinute: start, endMinute: end };
    }).filter((w): w is CollaborationWindow => w !== null);
  }, [windows, memberTz, viewerTz]);

  const isConverted = memberTz != null && viewerTz != null && memberTz !== viewerTz;
  const hasData = converted != null && converted.length > 0;

  const totalMinutes = hasData
    ? converted.reduce((s, w) => s + (w.endMinute - w.startMinute), 0)
    : 0;
  const totalLabel = hasData
    ? converted.map((w) => `${minuteToTime(w.startMinute)}–${minuteToTime(w.endMinute)}`).join(', ')
    : null;

  return (
    <div data-component="CollaborationBadge" className="flex flex-col gap-1">
      <div className="relative h-3">
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-surface-container-highest" />

        {hasData && converted!.map((w, i) => {
          const left = toPct(w.startMinute);
          const right = toPct(w.endMinute);
          return (
            <div
              key={i}
              className="absolute top-1/2 -translate-y-1/2 h-[5px] rounded-full bg-primary transition-all duration-500"
              style={{ left: `${left}%`, width: `${right - left}%` }}
            />
          );
        })}

        {TICK_HOURS.map((hour) => {
          const pct = toPct(hour * 60);
          const isEdge = hour === TICK_HOURS[0] || hour === TICK_HOURS[TICK_HOURS.length - 1];
          return (
            <div
              key={hour}
              className="absolute top-0 flex flex-col items-center"
              style={{ left: `${pct}%` }}
            >
              <div className={cn(
                'w-px',
                isEdge ? 'h-3 bg-outline-variant/50' : 'h-1.5 bg-outline-variant/30',
              )} />
            </div>
          );
        })}
      </div>

      <div className="relative h-3 text-[8px] text-on-surface-variant/40 select-none">
        {TICK_HOURS.filter((_, i) => i % 2 === 0).map((hour) => (
          <span
            key={hour}
            className="absolute -translate-x-1/2"
            style={{ left: `${toPct(hour * 60)}%` }}
          >
            {minuteToLabel(hour)}
          </span>
        ))}
      </div>

      <span className="text-[10px] text-on-surface-variant/70 mt-0.5">
        {hasData
          ? <><strong className="font-bold text-on-surface-variant">{totalLabel}</strong>{' '}
              <span className="text-on-surface-variant/50">({Math.round(totalMinutes / 60 * 10) / 10}h/day)</span>
              {isConverted && <span className="ml-1 text-on-surface-variant/40 italic">(in your time)</span>}</>
          : 'No collaboration time provided'}
      </span>
    </div>
  );
}
