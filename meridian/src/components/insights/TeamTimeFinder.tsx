import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { AuthorConflictTier, TeamTimeSlot, TimeSlot } from '../../types/calendar.ts';
import type { TeamMember } from '../../types/member.ts';
import { DAYS } from '../../types/calendar.ts';
import { DAY_LABELS } from '../../lib/grid-config.ts';
import { minutesToTime } from '../../lib/time-utils.ts';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { useBestSlotsContext } from '../../context/BestSlotsContext.tsx';
import { useTeamTimeFinderContext } from '../../context/TeamTimeFinderContext.tsx';
import { cn } from '../../lib/utils.ts';

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}.${(m / 60 * 10).toFixed(0)}h` : `${h}h`;
}

export const TIER_STYLES: Record<AuthorConflictTier, { badge: string; card: string; cardHover: string; teamCount: string; label: string }> = {
  free: {
    badge: 'bg-emerald-600/90 text-white',
    card: 'border-emerald-400/40 bg-emerald-50/60',
    cardHover: 'border-emerald-500/60 bg-emerald-50 shadow-sm',
    teamCount: 'text-emerald-700',
    label: 'Collaboration Time',
  },
  partial: {
    badge: 'bg-amber-500/90 text-white',
    card: 'border-amber-400/40 bg-amber-50/60',
    cardHover: 'border-amber-500/60 bg-amber-50 shadow-sm',
    teamCount: 'text-amber-700',
    label: 'Partial Overlap',
  },
  conflict: {
    badge: 'bg-slate-400/90 text-white',
    card: 'border-slate-300/40 bg-slate-50/60',
    cardHover: 'border-slate-400/60 bg-slate-50 shadow-sm',
    teamCount: 'text-slate-600',
    label: 'Team-Only Time',
  },
} as const;

interface TeamTimeFinderProps {
  members: TeamMember[];
  selectedIds: Set<string>;
  onClose?: () => void;
}

export function TeamTimeFinder({ members, selectedIds, onClose }: TeamTimeFinderProps) {
  const { highlightSlot } = useBestSlotsContext();
  const {
    open: teamTimeOpen, setOpen: setTeamTimeOpen,
    duration: teamTimeDuration, setDuration: setTeamTimeDuration,
    slots: teamTimeSlots,
    hoveredId: hoveredTeamTimeId, setHoveredId: setHoveredTeamTimeId,
  } = useTeamTimeFinderContext();

  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const handleView = (slot: TimeSlot) => {
    highlightSlot(slot);
    if (isMobile) onClose?.();
  };

  const selectedNames = useMemo(() => {
    const selected = members.filter((m) => selectedIds.has(m.id));
    if (selected.length === 0) return 'No members selected';
    const shown = selected.slice(0, 3).map((m) => m.displayName.split(' ')[0]);
    const rest = selected.length - shown.length;
    return rest > 0 ? `${shown.join(', ')} + ${rest} more` : shown.join(', ');
  }, [members, selectedIds]);

  if (!teamTimeOpen) return null;

  return (
    <motion.div
      data-component="TeamTimeFinder"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="shrink-0 overflow-hidden"
    >
      <div className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-4 mt-3">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-on-surface">Team Best Time</h3>
          <button
            type="button"
            aria-label="Close finder"
            onClick={() => setTeamTimeOpen(false)}
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-surface-container-highest cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-base text-on-surface-variant">close</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {DURATION_OPTIONS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setTeamTimeDuration(d)}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                teamTimeDuration === d
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-highest',
              )}
            >
              {formatDuration(d)}
            </button>
          ))}
        </div>

        <p className="text-[11px] text-on-surface-variant mb-3">
          For: {selectedNames}
        </p>

        <div className="space-y-1.5 max-h-[240px] overflow-y-auto custom-scrollbar">
          <AnimatePresence>
            {teamTimeSlots.length === 0 ? (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center gap-1.5 py-6"
              >
                <span className="material-symbols-outlined text-2xl text-outline/40">search_off</span>
                <span className="text-xs text-on-surface-variant/60">
                  {selectedIds.size === 0 ? 'Select members first' : 'No matching slots found'}
                </span>
              </motion.div>
            ) : (
              teamTimeSlots.map((ms, i) => (
                <TeamTimeCard
                  key={ms.id}
                  slot={ms}
                  rank={i + 1}
                  isHovered={hoveredTeamTimeId === ms.id}
                  onHoverStart={() => setHoveredTeamTimeId(ms.id)}
                  onHoverEnd={() => setHoveredTeamTimeId(null)}
                  onView={handleView}
                />
              ))
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}

function TeamTimeCard({
  slot,
  rank,
  isHovered,
  onHoverStart,
  onHoverEnd,
  onView,
}: {
  slot: TeamTimeSlot;
  rank: number;
  isHovered: boolean;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onView: (slot: TimeSlot) => void;
}) {
  const isPerfect = slot.availableCount === slot.totalRequested;
  const tier = TIER_STYLES[slot.authorConflict];
  const dayLabel = DAY_LABELS[DAYS.indexOf(slot.slot.day)] ?? slot.slot.day.toUpperCase();
  const timeLabel = `${minutesToTime(slot.slot.startMinute)} – ${minutesToTime(slot.slot.endMinute)}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15, delay: (rank - 1) * 0.04 }}
      className={cn(
        'rounded-xl border p-3 transition-all min-h-[48px] cursor-pointer',
        isHovered ? tier.cardHover : tier.card,
      )}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      onClick={() => onView(slot.slot)}
    >
      <div className="flex items-start gap-2.5">
        <span className={cn(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black',
          tier.badge,
        )}>
          {rank}
        </span>

        <div className="flex-1 min-w-0">
          <span className="text-xs font-bold text-on-surface block truncate">
            {dayLabel} {timeLabel}
          </span>

          <span className={cn('text-[10px] font-bold block', tier.teamCount)}>
            {slot.availableCount}/{slot.totalRequested}
            {isPerfect ? ' — All available' : ' available'}
          </span>

          <AuthorConflictNote conflict={slot.authorConflict} />
        </div>

        <button
          type="button"
          aria-label="View on grid"
          onClick={(e) => { e.stopPropagation(); onView(slot.slot); }}
          className="flex shrink-0 h-8 w-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-highest transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-lg">visibility</span>
        </button>
      </div>
    </motion.div>
  );
}

function AuthorConflictNote({ conflict }: { conflict: TeamTimeSlot['authorConflict'] }) {
  if (conflict === 'free') {
    return (
      <span className="flex items-center gap-1 text-[10px] text-emerald-600 mt-0.5">
        <span className="material-symbols-outlined text-xs">check_circle</span>
        You're available
      </span>
    );
  }

  if (conflict === 'partial') {
    return (
      <span className="flex items-center gap-1 text-[10px] text-amber-600 mt-0.5">
        <span className="material-symbols-outlined text-xs">warning</span>
        You're only partly available
      </span>
    );
  }

  return (
    <span className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">
      <span className="material-symbols-outlined text-xs">event_busy</span>
      You have no availability here
    </span>
  );
}
