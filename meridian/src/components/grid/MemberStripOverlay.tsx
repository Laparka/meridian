import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Availability, Day } from '../../types/calendar.ts';
import { DAYS, DAYS_MUTABLE } from '../../types/calendar.ts';
import { useParticipantContext } from '../../context/ParticipantContext.tsx';
import { convertAvailabilityList, type ConvertedAvailability } from '../../lib/tz-convert.ts';
import { calculateSlotPosition } from '../../lib/position-utils.ts';
import { getSlotRanges } from '../../lib/time-utils.ts';
import { SLOT_HEIGHT } from '../../lib/grid-config.ts';
import { buildPerDayIndices, computeStripLayout, STRIP_PADDING, PREFERRED_STRIP_WIDTH, MIN_STRIP_WIDTH } from '../../lib/member-strip-layout.ts';

const slotRanges = getSlotRanges();

function MemberStrips({
  strips,
  getColor,
  selectedIds,
  visibleDays,
  dayOffset,
  columnCount,
  stripWidth,
  stripGap,
}: {
  strips: Map<string, ConvertedAvailability[]>;
  getColor: (id: string) => string | undefined;
  selectedIds: Set<string>;
  visibleDays: Day[];
  dayOffset: number;
  columnCount: number;
  stripWidth: number;
  stripGap: number;
}) {
  const { indexByDay } = useMemo(
    () => buildPerDayIndices(strips, selectedIds, visibleDays),
    [strips, selectedIds, visibleDays],
  );

  const visibleSet = useMemo(() => new Set(visibleDays), [visibleDays]);

  return (
    <>
      {[...selectedIds].map((memberId) => {
        const entries = strips.get(memberId) ?? [];
        const color = getColor(memberId) ?? '#888';
        return entries
          .filter((entry) => visibleSet.has(entry.displaySlot.day))
          .map((entry, idx) => {
            const pos = calculateSlotPosition({ ...entry.displaySlot, timezone: '' });
            const relIndex = pos.dayIndex - dayOffset;
            const dayIndices = indexByDay.get(entry.displaySlot.day);
            const stripIndex = dayIndices?.get(memberId) ?? 0;
            return (
              <div
                key={`${memberId}-${entry.id}-${idx}`}
                className="absolute"
                style={{
                  top: pos.top,
                  height: pos.height,
                  left: `calc(${relIndex} * 100% / ${columnCount} + ${STRIP_PADDING + stripIndex * (stripWidth + stripGap)}px)`,
                  width: Math.max(MIN_STRIP_WIDTH, stripWidth),
                  backgroundColor: color,
                  opacity: 0.8,
                  borderRadius: stripWidth >= 1.5 ? 1 : 0,
                }}
              />
            );
          });
      })}
    </>
  );
}

function DensityBars({
  strips,
  selectedCount,
  visibleDays,
  dayOffset,
  columnCount,
}: {
  strips: Map<string, ConvertedAvailability[]>;
  selectedCount: number;
  visibleDays: Day[];
  dayOffset: number;
  columnCount: number;
}) {
  const densityBySlot = useMemo(() => {
    const result = new Map<string, number>();
    for (const day of visibleDays) {
      for (const range of slotRanges) {
        const key = `${day}-${range.start}`;
        let count = 0;
        for (const entries of strips.values()) {
          for (const b of entries) {
            if (b.displaySlot.day === day && b.displaySlot.startMinute < range.end && b.displaySlot.endMinute > range.start) {
              count++;
              break;
            }
          }
        }
        if (count > 0) result.set(key, count);
      }
    }
    return result;
  }, [strips, visibleDays]);

  return (
    <>
      {visibleDays.map((day) => {
        const relIndex = DAYS.indexOf(day) - dayOffset;
        return slotRanges.map((range) => {
          const key = `${day}-${range.start}`;
          const count = densityBySlot.get(key) ?? 0;
          if (count === 0) return null;
          const ratio = Math.min(count / selectedCount, 1);
          const opacity = 0.1 + ratio * 0.4;
          return (
            <div
              key={key}
              className="absolute rounded-sm"
              style={{
                top: calculateSlotPosition({ day, startMinute: range.start, endMinute: range.end, timezone: '' }).top,
                height: SLOT_HEIGHT,
                left: `calc(${relIndex} * 100% / ${columnCount} + 1px)`,
                width: `calc(100% / ${columnCount} - 2px)`,
                backgroundColor: `color-mix(in srgb, var(--color-secondary) ${Math.round(opacity * 100)}%, transparent)`,
              }}
            />
          );
        });
      })}
      <div className="absolute top-1 left-1 z-10 rounded bg-secondary-container/80 px-2 py-0.5 text-[9px] font-bold text-on-secondary-container">
        {selectedCount} selected (density view)
      </div>
    </>
  );
}

function HoverPreview({
  strips,
  color,
  visibleDays,
  dayOffset,
  columnCount,
}: {
  strips: Map<string, ConvertedAvailability[]>;
  color: string | undefined;
  visibleDays: Day[];
  dayOffset: number;
  columnCount: number;
}) {
  const visibleSet = useMemo(() => new Set(visibleDays), [visibleDays]);

  return (
    <>
      {[...strips.entries()].map(([memberId, entries]) =>
        entries
          .filter((entry) => visibleSet.has(entry.displaySlot.day))
          .map((entry, idx) => {
            const pos = calculateSlotPosition({ ...entry.displaySlot, timezone: '' });
            const relIndex = pos.dayIndex - dayOffset;
            return (
              <div
                key={`hover-${memberId}-${entry.id}-${idx}`}
                className="absolute rounded-sm"
                style={{
                  top: pos.top,
                  height: pos.height,
                  left: `calc(${relIndex} * 100% / ${columnCount} + ${STRIP_PADDING}px)`,
                  width: color ? PREFERRED_STRIP_WIDTH * 2 : PREFERRED_STRIP_WIDTH,
                  backgroundColor: color ?? 'var(--color-outline-variant)',
                  opacity: color ? 0.85 : 0.5,
                }}
              />
            );
          }),
      )}
    </>
  );
}

function useColumnWidth(containerRef: React.RefObject<HTMLDivElement | null>, columnCount: number) {
  const [colWidth, setColWidth] = useState(0);

  const measure = useCallback(() => {
    if (!containerRef.current) return;
    setColWidth(containerRef.current.clientWidth / columnCount);
  }, [containerRef, columnCount]);

  useEffect(() => {
    measure();
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef, measure]);

  return colWidth;
}

interface MemberStripOverlayProps {
  visibleDays?: Day[];
  dayOffset?: number;
  columnCount?: number;
  viewerTimezone?: string;
  weekDates?: Map<Day, Date>;
  getMemberEntries: (memberId: string) => Availability[];
}

export function MemberStripOverlay({
  visibleDays = DAYS_MUTABLE,
  dayOffset = 0,
  columnCount = 7,
  viewerTimezone,
  weekDates,
  getMemberEntries,
}: MemberStripOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { selectedIds, hoveredId, getColor } = useParticipantContext();
  const colWidth = useColumnWidth(containerRef, columnCount);

  const selectedStrips = useMemo(() => {
    const tz = viewerTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const map = new Map<string, ConvertedAvailability[]>();
    for (const id of selectedIds) {
      const raw = getMemberEntries(id);
      if (weekDates) {
        map.set(id, convertAvailabilityList(raw, tz, weekDates));
      } else {
        map.set(id, raw.map((e) => ({
          ...e,
          displaySlot: { day: e.slot.day, startMinute: Math.max(0, e.slot.startMinute), endMinute: Math.min(1425, e.slot.endMinute) },
        })));
      }
    }
    return map;
  }, [selectedIds, getMemberEntries, viewerTimezone, weekDates]);

  const hoverStrips = useMemo(() => {
    if (!hoveredId) return new Map<string, ConvertedAvailability[]>();
    const tz = viewerTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    const raw = getMemberEntries(hoveredId);
    const map = new Map<string, ConvertedAvailability[]>();
    if (weekDates) {
      map.set(hoveredId, convertAvailabilityList(raw, tz, weekDates));
    } else {
      map.set(hoveredId, raw.map((e) => ({
        ...e,
        displaySlot: { day: e.slot.day, startMinute: Math.max(0, e.slot.startMinute), endMinute: Math.min(1425, e.slot.endMinute) },
      })));
    }
    return map;
  }, [hoveredId, getMemberEntries, viewerTimezone, weekDates]);

  const { maxPerDay } = useMemo(
    () => buildPerDayIndices(selectedStrips, selectedIds, visibleDays),
    [selectedStrips, selectedIds, visibleDays],
  );

  const layout = useMemo(
    () => computeStripLayout(colWidth, maxPerDay),
    [colWidth, maxPerDay],
  );

  const hoverColor = hoveredId ? getColor(hoveredId) : undefined;

  return (
    <div data-component="MemberStripOverlay" ref={containerRef} className="pointer-events-none absolute inset-0 z-[var(--z-member-strip)]">
      <AnimatePresence mode="wait">
        {selectedIds.size > 0 && (
          layout.useDensity ? (
            <motion.div
              key="density"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
            >
              <DensityBars
                strips={selectedStrips}
                selectedCount={selectedIds.size}
                visibleDays={visibleDays}
                dayOffset={dayOffset}
                columnCount={columnCount}
              />
            </motion.div>
          ) : (
            <motion.div
              key="strips"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <MemberStrips
                strips={selectedStrips}
                getColor={getColor}
                selectedIds={selectedIds}
                visibleDays={visibleDays}
                dayOffset={dayOffset}
                columnCount={columnCount}
                stripWidth={layout.width}
                stripGap={layout.gap}
              />
            </motion.div>
          )
        )}
      </AnimatePresence>
      {hoveredId && hoverStrips.size > 0 && (
        <HoverPreview
          strips={hoverStrips}
          color={hoverColor}
          visibleDays={visibleDays}
          dayOffset={dayOffset}
          columnCount={columnCount}
        />
      )}
    </div>
  );
}
