import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { TimeSlot, UnavailableSlot } from '../../types/calendar.ts';
import type { TeamMember } from '../../types/member.ts';
import { minutesToPx } from '../../lib/time-utils.ts';
import { computeEffectiveAvailability } from '../../lib/effective-availability.ts';
import { toViewerCoordAvailability } from '../../lib/tz-convert.ts';
import { DAYS } from '../../lib/grid-config.ts';
import { computeGlobalDensity } from '../../lib/overlap-utils.ts';
import { cn } from '../../lib/utils.ts';
import { useNavigate, useParams } from 'react-router';
import { useCurrentUser } from '../../context/WorkspaceContext.tsx';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { useMemberApi } from '../../hooks/useMemberApi.ts';
import { useWorkspaceAvailability } from '../../hooks/useWorkspaceAvailability.ts';
import { useUnavailability } from '../../hooks/useUnavailability.ts';
import { useBestSlots } from '../../hooks/useBestSlots.ts';
import { useBestSlotsContext } from '../../context/BestSlotsContext.tsx';
import { useTeamTimeFinderContext } from '../../context/TeamTimeFinderContext.tsx';
import { useParticipantContext } from '../../context/ParticipantContext.tsx';
import { useSlotDefaults } from '../../hooks/useSlotDefaults.ts';
import { useTeamTimeSlots } from '../../hooks/useTeamTimeSlots.ts';
import { useWeekNavigation, formatWeekLabel, getCurrentMondayISO, shiftWeek } from '../../hooks/useWeekNavigation.ts';
import { useGridModals } from '../../hooks/useGridModals.ts';
import { DayHeaders } from './DayHeaders.tsx';
import { TimeLabels } from './TimeLabels.tsx';
import { DayColumn } from './DayColumn.tsx';
import { MemberStripOverlay } from './MemberStripOverlay.tsx';
import { AuthorOverlay } from './AuthorOverlay.tsx';
import { SlotActionBar } from './SlotActionBar.tsx';
import { SlotEditModal } from './SlotEditModal.tsx';
import { SuggestedZoneOverlay } from './SuggestedZoneOverlay.tsx';
import { UnavailableOverlay } from './UnavailableOverlay.tsx';
import { getUtcOffsetShort, getFriendlyTzName } from '../../lib/time-utils.ts';
import { ScheduleMeetingModal } from '../schedule/ScheduleMeetingModal.tsx';
import { DeleteChoiceModal } from './DeleteChoiceModal.tsx';
import { MeetingActionBar } from './MeetingActionBar.tsx';
import { SlotHighlightOverlay } from './SlotHighlightOverlay.tsx';

export function HeatMapGrid() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rrNavigate = useNavigate();
  const { slug } = useParams();
  const memberApi = useMemberApi();
  const [allMembers, setAllMembers] = useState<TeamMember[]>([]);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';
  const currentUser = useCurrentUser();

  const { defaults, setDefaults } = useSlotDefaults();
  const nav = useWeekNavigation();

  const {
    authorAvailability: availability,
    heatCells: cells,
    getMemberEntries,
    isLoading,
    create,
    update,
    remove,
  } = useWorkspaceAvailability(nav.weekStart, currentUser.timezone, nav.weekDates);

  // createUnavailableSlot is needed by useGridModals (handleDeleteOccurrence).
  // Wrap in a stable ref so useGridModals doesn't need to depend on weekStart ordering.
  const createUnavailableSlotRef = useRef<(slot: UnavailableSlot) => Promise<void>>(async () => { /* assigned each render */ });
  const { slots: unavailableSlots, createSlot: createUnavailableSlot, deleteSlot: deleteUnavailableSlot } = useUnavailability(nav.weekStart);
  createUnavailableSlotRef.current = createUnavailableSlot;
  const stableCreateUnavailableSlot = useCallback(
    (slot: UnavailableSlot) => createUnavailableSlotRef.current(slot),
    [],
  );

  const {
    setSlots, setDensity, highlightedSlot, highlightKey, highlightSlot,
  } = useBestSlotsContext();
  const { open: teamTimeOpen, duration: teamTimeDuration, setSlots: setTeamTimeSlots } = useTeamTimeFinderContext();

  const modals = useGridModals(availability, remove, update, stableCreateUnavailableSlot, highlightSlot);
  const [ghostSlot, setGhostSlot] = useState<TimeSlot | null>(null);

  const effective = useMemo(
    () => computeEffectiveAvailability(availability, nav.weekDates),
    [availability, nav.weekDates],
  );

  // Re-project author availability into the viewer's timezone so best-slot
  // suggestions, conflict detection, and slot highlighting all operate in the
  // same coordinate space the user is looking at. Without this, changing the
  // viewer tz makes suggestions point at the slot's original (stored) position
  // instead of the one that's actually rendered on the grid.
  const viewerTz = currentUser.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const effectiveForViewer = useMemo(
    () => toViewerCoordAvailability(effective, viewerTz, nav.weekDates),
    [effective, viewerTz, nav.weekDates],
  );

  const { selectedIds } = useParticipantContext();
  const bestSlots = useBestSlots(effectiveForViewer, ghostSlot, cells, selectedIds);
  const teamTimeResults = useTeamTimeSlots(cells, selectedIds, teamTimeDuration, teamTimeOpen, effectiveForViewer, unavailableSlots, viewerTz);

  useEffect(() => { setTeamTimeSlots(teamTimeResults); }, [teamTimeResults, setTeamTimeSlots]);
  useEffect(() => { setSlots(bestSlots.slots, bestSlots.hasAuthorAvailability); }, [bestSlots.slots, bestSlots.hasAuthorAvailability, setSlots]);

  const densityInfo = useMemo(() => computeGlobalDensity(cells, allMembers.length), [cells, allMembers.length]);
  useEffect(() => setDensity(densityInfo), [densityInfo, setDensity]);

  useEffect(() => { memberApi.getMembers().then((m) => setAllMembers(m)).catch(() => { /* member list unavailable */ }); }, [memberApi]);

  const didInitialScroll = useRef(false);
  useEffect(() => {
    if (isLoading || !scrollRef.current) return;
    if (didInitialScroll.current) return;

    const authorMinute = effectiveForViewer.length > 0
      ? Math.min(...effectiveForViewer.map((e) => e.slot.startMinute))
      : undefined;
    const heatMinute = cells.find((c) => c.count > 0)?.startMinute;
    const scrollTarget = authorMinute ?? heatMinute;
    if (scrollTarget === undefined) return;

    didInitialScroll.current = true;
    scrollRef.current.scrollTop = minutesToPx(Math.max(0, scrollTarget - 60));
  }, [isLoading, effectiveForViewer, cells]);

  useEffect(() => {
    if (!highlightedSlot || !scrollRef.current) return;
    const slotDayIdx = DAYS.indexOf(highlightedSlot.day);
    if (slotDayIdx < nav.dayOffset || slotDayIdx >= nav.dayOffset + nav.columnCount) {
      nav.handleSetDayOffset(Math.max(0, Math.min(slotDayIdx, nav.maxOffset)));
    }
    scrollRef.current.scrollTo({ top: Math.max(0, minutesToPx(highlightedSlot.startMinute) - 80), behavior: 'smooth' });
  }, [highlightedSlot, nav]);

  // Gate swipe on ghost/create mode — don't swipe while user is drawing a block
  const handleSwipeTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (ghostSlot !== null) return;
      nav.swipeTouchEnd(e);
    },
    [ghostSlot, nav.swipeTouchEnd],
  );

  const navigateToSettings = useCallback(() => {
    rrNavigate(`/workspaces/${slug}/settings`);
  }, [rrNavigate, slug]);

  const hasHeatData = useMemo(() => cells.some((c) => c.count > 0), [cells]);

  const arrowCls = cn(
    'flex shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant transition-colors hover:bg-surface-container-highest disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer touch-manipulation',
    isMobile ? 'h-10 w-10' : 'h-7 w-7',
  );

  const weekNavBtnCls = cn(
    'flex items-center justify-center rounded-full bg-surface-container text-on-surface-variant transition-colors hover:bg-surface-container-highest cursor-pointer touch-manipulation',
    isMobile ? 'h-8 w-8' : 'h-6 w-6',
  );

  if (isLoading) {
    return (
    <div data-component="HeatMapGrid" className={cn('flex min-h-0 flex-1 flex-col bg-surface-container-low pt-6 pb-1 ambient-shadow', isMobile ? 'px-2 rounded-xl' : 'px-6 rounded-2xl')}>
      <DayHeaders visibleDays={nav.visibleDays} weekDates={nav.weekDates} />
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="flex">
          <div className="w-12 shrink-0" />
          <div
            className="flex-1 grid gap-px"
            style={{ gridTemplateColumns: `repeat(${nav.columnCount}, 1fr)` }}
          >
            {Array.from({ length: nav.columnCount * 12 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-surface-container/50" />
            ))}
          </div>
        </div>
      </div>
    </div>
    );
  }

  return (
    <div data-component="HeatMapGrid" className={cn('flex min-h-0 flex-1 flex-col bg-surface-container-low pt-6 pb-1 ambient-shadow', isMobile ? 'px-2 rounded-xl' : 'px-6 rounded-2xl')}>
      {/* Week navigation + timezone */}
      <div className="flex items-center pb-2">
        <div className="flex flex-1 items-center justify-center gap-3">
          <button
            type="button"
            aria-label="Previous week"
            onClick={() => nav.setWeekStart((prev) => shiftWeek(prev, -1))}
            className={weekNavBtnCls}
          >
            <span className="material-symbols-outlined text-sm">chevron_left</span>
          </button>
          <button
            type="button"
            onClick={() => nav.setWeekStart(getCurrentMondayISO())}
            className="text-xs font-bold text-on-surface-variant hover:text-primary transition-colors cursor-pointer px-2 py-0.5 rounded-lg hover:bg-surface-container"
          >
            Week of {formatWeekLabel(nav.weekStart)}
          </button>
          <button
            type="button"
            aria-label="Next week"
            onClick={() => nav.setWeekStart((prev) => shiftWeek(prev, 1))}
            className={weekNavBtnCls}
          >
            <span className="material-symbols-outlined text-sm">chevron_right</span>
          </button>
        </div>

        {currentUser.timezone && (
          <button
            type="button"
            onClick={navigateToSettings}
            className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] text-on-surface-variant/60 transition-colors hover:bg-surface-container hover:text-primary cursor-pointer"
            title={`Displaying in ${getFriendlyTzName(currentUser.timezone)}`}
          >
            <span className="material-symbols-outlined text-xs">language</span>
            <span className="hidden sm:inline">{getUtcOffsetShort(currentUser.timezone)}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        {nav.showArrows && (
          <button
            type="button"
            aria-label="Previous days"
            disabled={!nav.canGoLeft}
            onClick={() => nav.handleSetDayOffset((o) => Math.max(0, o - 1))}
            className={arrowCls}
          >
            <span className="material-symbols-outlined text-lg">chevron_left</span>
          </button>
        )}
        <div className="flex-1">
          <DayHeaders visibleDays={nav.visibleDays} weekDates={nav.weekDates} />
        </div>
        {nav.showArrows && (
          <button
            type="button"
            aria-label="Next days"
            disabled={!nav.canGoRight}
            onClick={() => nav.handleSetDayOffset((o) => Math.min(nav.maxOffset, o + 1))}
            className={arrowCls}
          >
            <span className="material-symbols-outlined text-lg">chevron_right</span>
          </button>
        )}
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto custom-scrollbar"
        onTouchStart={nav.showArrows ? nav.swipeTouchStart : undefined}
        onTouchEnd={nav.showArrows ? handleSwipeTouchEnd : undefined}
      >
        <div className="flex">
          <TimeLabels />
          <div className="relative flex-1 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={nav.dayOffset}
                initial={{ x: `${nav.slideDir * 30}%`, opacity: 0.5 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: `${-nav.slideDir * 30}%`, opacity: 0 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${nav.columnCount}, 1fr)` }}>
                  {nav.visibleDays.map((day) => (
                    <DayColumn key={day} />
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>

            <MemberStripOverlay
              visibleDays={nav.visibleDays}
              dayOffset={nav.dayOffset}
              columnCount={nav.columnCount}
              viewerTimezone={currentUser.timezone}
              weekDates={nav.weekDates}
              getMemberEntries={getMemberEntries}
            />
            <UnavailableOverlay
              unavailableSlots={unavailableSlots}
              authorAvailability={availability}
              visibleDays={nav.visibleDays}
              dayOffset={nav.dayOffset}
              columnCount={nav.columnCount}
              onDelete={isMobile ? undefined : deleteUnavailableSlot}
              onSelect={isMobile ? (slot) => { modals.setSelectedMeeting(slot); modals.handleSelectionChange(null); } : undefined}
            />
            {highlightedSlot && (
              <SlotHighlightOverlay
                key={highlightKey}
                slot={highlightedSlot}
                dayOffset={nav.dayOffset}
                columnCount={nav.columnCount}
              />
            )}
            <AuthorOverlay
              availability={effective}
              actions={{
                create,
                update,
                remove,
                onRequestDelete: modals.handleRequestDelete,
                onGhostSlotChange: setGhostSlot,
                onSelectionChange: modals.handleSelectionChange,
                onEdit: modals.handleEditEntry,
              }}
              layout={{
                visibleDays: nav.visibleDays,
                dayOffset: nav.dayOffset,
                columnCount: nav.columnCount,
                onDayOffsetChange: nav.handleSetDayOffset,
              }}
              weekDates={nav.weekDates}
              unavailableSlots={unavailableSlots}
              viewerTimezone={currentUser.timezone}
              hasTeamData={hasHeatData}
            />
            {teamTimeOpen && teamTimeResults.length > 0 && (
              <SuggestedZoneOverlay
                slots={teamTimeResults}
                dayOffset={nav.dayOffset}
                columnCount={nav.columnCount}
                onSchedule={modals.handleScheduleZoneClick}
              />
            )}
          </div>
        </div>
      </div>

      {isMobile && (
        <SlotActionBar
          entry={modals.selectedEntry}
          onEdit={modals.handleEditEntry}
          onDelete={modals.handleRequestDelete}
        />
      )}

      {isMobile && modals.selectedMeeting && (
        <MeetingActionBar
          slot={modals.selectedMeeting}
          onDelete={() => { void deleteUnavailableSlot(modals.selectedMeeting!); modals.setSelectedMeeting(null); }}
          onClose={() => modals.setSelectedMeeting(null)}
        />
      )}

      <SlotEditModal
        entry={modals.editingEntry}
        open={modals.editingEntryId !== null}
        onClose={modals.handleCloseEditModal}
        onSave={modals.handleSaveEdit}
        onDelete={modals.handleRequestDelete}
        defaults={defaults}
        onSetDefaults={setDefaults}
        weekDates={nav.weekDates}
        viewerTimezone={currentUser.timezone}
      />

      <DeleteChoiceModal
        entry={modals.deleteChoiceEntry}
        open={modals.deleteChoiceEntry !== null}
        weekDates={nav.weekDates}
        onDeleteRecurring={modals.handleDeleteRecurring}
        onDeleteOccurrence={modals.handleDeleteOccurrence}
        onClose={modals.handleCloseDeleteModal}
      />

      <ScheduleMeetingModal
        teamTimeSlot={modals.schedulingSlot}
        open={modals.schedulingSlot !== null}
        onClose={modals.handleCloseScheduleModal}
        members={allMembers}
        weekDates={nav.weekDates}
        onSchedule={createUnavailableSlot}
      />
    </div>
  );
}
