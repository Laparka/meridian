import { useCallback } from 'react';
import type { TeamTimeSlot } from '../../types/calendar.ts';
import { calculateSlotPosition } from '../../lib/position-utils.ts';
import { minutesToTime } from '../../lib/time-utils.ts';
import { DAY_LABELS, DAYS } from '../../lib/grid-config.ts';
import { useTeamTimeFinderContext } from '../../context/TeamTimeFinderContext.tsx';
import { cn } from '../../lib/utils.ts';

const ZONE_STYLES = {
  free: {
    base: 'border-emerald-500 bg-emerald-400/65',
    hover: 'border-emerald-500 bg-emerald-400/80 shadow-lg',
    badge: 'bg-emerald-600/90 text-white',
    count: 'bg-emerald-500/30 text-emerald-800',
  },
  partial: {
    base: 'border-amber-500/90 bg-amber-400/60',
    hover: 'border-amber-500 bg-amber-400/75 shadow-lg',
    badge: 'bg-amber-500/90 text-white',
    count: 'bg-amber-500/30 text-amber-800',
  },
  conflict: {
    base: 'border-slate-400/80 bg-slate-300/55',
    hover: 'border-slate-500 bg-slate-300/75 shadow-lg',
    badge: 'bg-slate-400/90 text-white',
    count: 'bg-slate-400/30 text-slate-700',
  },
} as const;

interface SuggestedZoneOverlayProps {
  slots: TeamTimeSlot[];
  dayOffset: number;
  columnCount: number;
  onSchedule: (slot: TeamTimeSlot) => void;
}

export function SuggestedZoneOverlay({
  slots: teamTimeSlots,
  dayOffset,
  columnCount,
  onSchedule,
}: SuggestedZoneOverlayProps) {
  const { hoveredId: hoveredTeamTimeId, setHoveredId: setHoveredTeamTimeId } = useTeamTimeFinderContext();

  return (
    <div className="contents" data-component="SuggestedZoneOverlay">
      {teamTimeSlots.map((ms, i) => (
        <SuggestedZone
          key={ms.id}
          teamSlot={ms}
          rank={i + 1}
          dayOffset={dayOffset}
          columnCount={columnCount}
          isHovered={hoveredTeamTimeId === ms.id}
          onHoverStart={() => setHoveredTeamTimeId(ms.id)}
          onHoverEnd={() => setHoveredTeamTimeId(null)}
          onSchedule={onSchedule}
        />
      ))}
    </div>
  );
}

function SuggestedZone({
  teamSlot,
  rank,
  dayOffset,
  columnCount,
  isHovered,
  onHoverStart,
  onHoverEnd,
  onSchedule,
}: {
  teamSlot: TeamTimeSlot;
  rank: number;
  dayOffset: number;
  columnCount: number;
  isHovered: boolean;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onSchedule: (slot: TeamTimeSlot) => void;
}) {
  const pos = calculateSlotPosition(teamSlot.slot);
  const relIndex = pos.dayIndex - dayOffset;

  const handleClick = useCallback(() => {
    onSchedule(teamSlot);
  }, [teamSlot, onSchedule]);

  if (relIndex < 0 || relIndex >= columnCount) return null;

  const style = ZONE_STYLES[teamSlot.authorConflict];
  const dayLabel = DAY_LABELS[DAYS.indexOf(teamSlot.slot.day)] ?? teamSlot.slot.day;
  const timeLabel = `${minutesToTime(teamSlot.slot.startMinute)} – ${minutesToTime(teamSlot.slot.endMinute)}`;

  return (
    <div
      className={cn(
        'absolute z-[var(--z-suggestion)] flex flex-col rounded-lg transition-all duration-150 cursor-pointer overflow-hidden border-2 border-solid',
        isHovered ? style.hover : style.base,
      )}
      style={{
        top: pos.top,
        height: pos.height,
        left: `calc(${relIndex} * 100% / ${columnCount})`,
        width: `calc(100% / ${columnCount} - 2px)`,
      }}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      onClick={handleClick}
    >
      <div className="flex items-start justify-between px-1 pt-0.5">
        <span className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[8px] font-black',
          style.badge,
        )}>
          {rank}
        </span>
        <span className={cn(
          'rounded-full px-1.5 py-px text-[8px] font-black',
          style.count,
        )}>
          {teamSlot.availableCount}/{teamSlot.totalRequested}
        </span>
      </div>

      <span className={cn(
        'text-[8px] font-bold text-center truncate px-1 mt-auto',
        isHovered ? 'text-on-surface' : 'text-on-surface-variant',
      )}>
        {dayLabel} {timeLabel}
      </span>

      {teamSlot.authorConflict === 'conflict' && (
        <span className="absolute bottom-0.5 right-0.5 material-symbols-outlined text-xs text-slate-500">
          event_busy
        </span>
      )}
      {teamSlot.authorConflict === 'partial' && (
        <span className="absolute bottom-0.5 right-0.5 material-symbols-outlined text-xs text-amber-600">
          warning
        </span>
      )}
    </div>
  );
}
