import { type TouchEvent as ReactTouchEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Day } from '../types/calendar.ts';
import { DAYS } from '../lib/grid-config.ts';
import { getWeekDates } from '../lib/time-utils.ts';
import { useBreakpoint } from './useBreakpoint.ts';

const SWIPE_THRESHOLD = 50;

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function formatWeekLabel(mondayISO: string): string {
  const d = new Date(mondayISO + 'T00:00:00');
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function getCurrentMondayISO(): string {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - mondayOffset);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, '0');
  const d = String(monday.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftWeek(mondayISO: string, delta: number): string {
  const d = new Date(mondayISO + 'T00:00:00');
  d.setDate(d.getDate() + delta * 7);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function useVisibleDayCount(): number {
  const bp = useBreakpoint();
  if (bp === 'mobile') return 3;
  if (bp === 'tablet') return 5;
  return 7;
}

interface WeekNavigationResult {
  weekStart: string;
  setWeekStart: (iso: string | ((prev: string) => string)) => void;
  weekDates: Map<Day, Date>;
  columnCount: number;
  dayOffset: number;
  handleSetDayOffset: (next: number | ((prev: number) => number)) => void;
  maxOffset: number;
  visibleDays: Day[];
  slideDir: number;
  canGoLeft: boolean;
  canGoRight: boolean;
  showArrows: boolean;
  /** Raw swipe handlers — caller is responsible for gating on ghost/create mode */
  swipeTouchStart: (e: ReactTouchEvent) => void;
  swipeTouchEnd: (e: ReactTouchEvent) => void;
}

export function useWeekNavigation(): WeekNavigationResult {
  const [weekStart, setWeekStart] = useState(getCurrentMondayISO);
  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);

  const columnCount = useVisibleDayCount();
  const [dayOffset, setDayOffset] = useState(0);
  const maxOffset = DAYS.length - columnCount;
  const _prevOffsetRef = useRef(dayOffset);
  const [slideDir, setSlideDir] = useState(0);

  useEffect(() => {
    if (dayOffset > maxOffset) setDayOffset(Math.max(0, maxOffset));
  }, [dayOffset, maxOffset]);

  const handleSetDayOffset = useCallback((next: number | ((prev: number) => number)) => {
    setDayOffset((prev) => {
      const val = typeof next === 'function' ? next(prev) : next;
      setSlideDir(val > prev ? 1 : val < prev ? -1 : 0);
      _prevOffsetRef.current = prev;
      return val;
    });
  }, []);

  const visibleDays: Day[] = useMemo(
    () => DAYS.slice(dayOffset, dayOffset + columnCount),
    [dayOffset, columnCount],
  );

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const swiped = useRef(false);
  // Keep dayOffset/maxOffset fresh in swipe handlers without re-creating them
  const dayOffsetRef = useRef(dayOffset);
  dayOffsetRef.current = dayOffset;
  const maxOffsetRef = useRef(maxOffset);
  maxOffsetRef.current = maxOffset;

  const swipeTouchStart = useCallback((e: ReactTouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    swiped.current = false;
  }, []);

  const swipeTouchEnd = useCallback((e: ReactTouchEvent) => {
    if (swiped.current) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    if (Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped.current = true;
      if (dx < 0) {
        if (dayOffsetRef.current < maxOffsetRef.current)
          handleSetDayOffset((o) => Math.min(maxOffsetRef.current, o + 1));
      } else {
        if (dayOffsetRef.current > 0)
          handleSetDayOffset((o) => Math.max(0, o - 1));
      }
    }
  }, [handleSetDayOffset]);

  const showArrows = columnCount < DAYS.length;

  return {
    weekStart,
    setWeekStart,
    weekDates,
    columnCount,
    dayOffset,
    handleSetDayOffset,
    maxOffset,
    visibleDays,
    slideDir,
    canGoLeft: dayOffset > 0,
    canGoRight: dayOffset < maxOffset,
    showArrows,
    swipeTouchStart,
    swipeTouchEnd,
  };
}
