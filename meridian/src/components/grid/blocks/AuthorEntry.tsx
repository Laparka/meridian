import { memo, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import type { Availability, UnavailableSlot } from '../../../types/calendar.ts';
import type { SlotPosition } from '../../../lib/position-utils.ts';
import { DAY_LABELS, SLOT_HEIGHT, resolveBlockColor } from '../../../lib/grid-config.ts';
import { DAYS } from '../../../types/calendar.ts';
import { minutesToTime, minutesToPx } from '../../../lib/time-utils.ts';
import { cn } from '../../../lib/utils.ts';
import { computeSegments } from '../../../lib/segments.ts';

const TAP_MOVE_THRESHOLD = 5;

interface AuthorEntryProps {
  entry: Availability;
  position: SlotPosition;
  columnCount?: number;
  isSelected: boolean;
  isBeingDragged: boolean;
  isMobile: boolean;
  unavailableSlots?: UnavailableSlot[];
  displayStartMinute?: number;
  displayEndMinute?: number;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onPointerDownMove: (id: string, e: React.PointerEvent) => void;
  onPointerDownResize: (id: string, e: React.PointerEvent) => void;
  onDelete: (id: string) => void;
}

export const AuthorEntry = memo(function AuthorEntry({
  entry,
  position,
  columnCount = 7,
  isSelected,
  isBeingDragged,
  isMobile,
  unavailableSlots = [],
  displayStartMinute,
  displayEndMinute,
  onSelect,
  onEdit,
  onPointerDownMove,
  onPointerDownResize,
  onDelete,
}: AuthorEntryProps) {
  const startMin = displayStartMinute ?? entry.slot.startMinute;
  const endMin = displayEndMinute ?? entry.slot.endMinute;
  const timeLabel = `${minutesToTime(startMin)} – ${minutesToTime(endMin)}`;
  const label = entry.label || 'Available';
  const entryColor = resolveBlockColor(entry.color);
  const dayLabel = DAY_LABELS[DAYS.indexOf(entry.slot.day)] ?? entry.slot.day;
  const ariaLabel = `Your availability, ${dayLabel} ${timeLabel}`;

  const segments = useMemo(
    () => computeSegments(startMin, endMin, unavailableSlots),
    [startMin, endMin, unavailableSlots],
  );

  const downPos = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent) => {
    downPos.current = { x: e.clientX, y: e.clientY };

    if ((e.target as HTMLElement).closest('[data-resize-handle]')) return;
    if ((e.target as HTMLElement).closest('[data-delete-btn]')) return;
    if ((e.target as HTMLElement).closest('[data-edit-btn]')) return;

    if (e.pointerType === 'mouse') {
      onPointerDownMove(entry.id, e);
    } else if (isSelected) {
      onPointerDownMove(entry.id, e);
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (downPos.current) {
      const dx = e.clientX - downPos.current.x;
      const dy = e.clientY - downPos.current.y;
      if (Math.sqrt(dx * dx + dy * dy) > TAP_MOVE_THRESHOLD) {
        downPos.current = null;
        return;
      }
    }
    downPos.current = null;
    onSelect(entry.id);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onEdit(entry.id);
  };

  const showHandles = isSelected;
  const hideInlineActions = isMobile;

  const colorStyles = entryColor
    ? {
        borderColor: isBeingDragged
          ? `${entryColor}99`
          : `${entryColor}B3`,
        backgroundColor: isBeingDragged
          ? `${entryColor}24`
          : isSelected
            ? `${entryColor}1F`
            : `${entryColor}19`,
      }
    : undefined;

  const segmentCls = cn(
    'absolute rounded-lg border-2 backdrop-blur-[2px]',
    isBeingDragged
      ? 'shadow-xl ring-2 ring-primary/40 opacity-80'
      : isSelected
        ? 'ring-2 ring-primary shadow-md'
        : '',
    !entryColor && (
      isBeingDragged
        ? 'bg-primary-container/35 border-primary/60'
        : isSelected
          ? 'border-primary/70 bg-primary-container/30'
          : 'border-on-primary-container/70 bg-primary-container/25 hover:bg-primary-container/30'
    ),
  );

  const entryTop = position.top;
  const leftStyle = `calc(${position.dayIndex} * 100% / ${columnCount})`;
  const widthStyle = `calc(100% / ${columnCount} - 2px)`;

  return (
    <motion.div
      layout
      data-author-entry
      data-component="AuthorEntry"
      tabIndex={0}
      role="button"
      aria-label={ariaLabel}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={cn(
        'group absolute z-10 select-none outline-none focus-visible:ring-2 focus-visible:ring-primary transition-[transform,box-shadow,opacity] duration-150',
        isBeingDragged ? 'scale-[1.03] cursor-grabbing' : isSelected ? 'cursor-grab touch-none' : 'cursor-move',
      )}
      style={{
        top: entryTop,
        height: position.height,
        left: leftStyle,
        width: widthStyle,
      }}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
    >
      {segments.map((seg, i) => {
        const segTop = minutesToPx(seg.startMinute) - minutesToPx(startMin);
        const segHeight = minutesToPx(seg.endMinute) - minutesToPx(seg.startMinute);
        const isFirst = i === 0;
        const isLast = i === segments.length - 1;

        return (
          <div
            key={`${seg.startMinute}-${seg.endMinute}`}
            className={segmentCls}
            style={{
              top: segTop,
              height: segHeight,
              left: 0,
              right: 0,
              ...colorStyles,
            }}
          >
            {isFirst && (
              <div className="flex items-start justify-between gap-0.5 p-1.5">
                <span className="flex items-center gap-0.5 min-w-0">
                  <span className="material-symbols-outlined text-[10px] shrink-0 opacity-50"
                    style={entryColor ? { color: entryColor } : undefined}
                  >
                    {entry.recurrence === 'once' ? 'calendar_today' : 'repeat'}
                  </span>
                  <span
                    className="truncate text-[9px] font-black leading-tight"
                    style={entryColor ? { color: entryColor } : undefined}
                  >
                    {label}
                  </span>
                </span>
              </div>
            )}

            {segHeight > SLOT_HEIGHT && (
              <span
                className="absolute bottom-1 right-1.5 text-[8px] font-bold"
                style={entryColor ? { color: entryColor } : undefined}
              >
                {minutesToTime(seg.startMinute)} – {minutesToTime(seg.endMinute)}
              </span>
            )}

            {isLast && !hideInlineActions && (
              <div
                data-resize-handle
                className={cn(
                  'absolute inset-x-0 bottom-0 flex h-6 cursor-s-resize items-center justify-center rounded-b-md transition-opacity touch-none',
                  showHandles
                    ? 'opacity-70 bg-primary/10'
                    : 'opacity-0 group-hover:opacity-50 pointer-events-none group-hover:pointer-events-auto',
                )}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onPointerDownResize(entry.id, e);
                }}
              >
                <span className="material-symbols-outlined text-[18px] text-primary pointer-events-none">drag_handle</span>
              </div>
            )}

            {isLast && hideInlineActions && showHandles && (
              <div
                data-resize-handle
                className="absolute inset-x-0 bottom-0 flex h-6 cursor-s-resize items-center justify-center rounded-b-md opacity-70 bg-primary/10 touch-none"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onPointerDownResize(entry.id, e);
                }}
              >
                <span className="material-symbols-outlined text-[18px] text-primary pointer-events-none">drag_handle</span>
              </div>
            )}
          </div>
        );
      })}

      {!hideInlineActions && (
        <>
          <button
            data-edit-btn
            type="button"
            aria-label="Edit availability"
            className={cn(
              'absolute top-0.5 right-7 z-20 flex h-7 w-7 items-center justify-center rounded-full cursor-pointer text-on-surface-variant transition-all hover:bg-primary/10 hover:text-primary',
              showHandles
                ? 'opacity-80'
                : 'opacity-0 group-hover:opacity-80 pointer-events-none group-hover:pointer-events-auto',
            )}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onEdit(entry.id);
            }}
          >
            <span className="material-symbols-outlined text-[16px]">edit</span>
          </button>

          <button
            data-delete-btn
            type="button"
            aria-label="Delete availability"
            className={cn(
              'absolute top-0.5 right-0.5 z-20 flex h-7 w-7 items-center justify-center rounded-full cursor-pointer text-on-surface-variant transition-all hover:bg-error/10 hover:text-error',
              showHandles
                ? 'opacity-80'
                : 'opacity-0 group-hover:opacity-80 pointer-events-none group-hover:pointer-events-auto',
            )}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(entry.id);
            }}
          >
            <span className="material-symbols-outlined text-[16px]">delete</span>
          </button>
        </>
      )}
    </motion.div>
  );
});
