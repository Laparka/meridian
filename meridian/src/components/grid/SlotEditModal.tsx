import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Availability, AvailabilityPatch, Day, Recurrence, TimeSlot } from '../../types/calendar.ts';
import type { SlotDefaults } from '../../hooks/useSlotDefaults.ts';
import { BLOCK_COLOR_PALETTE } from '../../hooks/useSlotDefaults.ts';
import { DAY_START_HOUR, DAY_END_MINUTE, SNAP_MINUTES, DAY_LABELS } from '../../lib/grid-config.ts';
import { DAYS } from '../../types/calendar.ts';
import { minutesToTime, formatDayDate, dayToISODate } from '../../lib/time-utils.ts';
import { convertSlot } from '../../lib/tz-convert.ts';
import { Modal } from '../ui/Modal.tsx';
import { cn } from '../../lib/utils.ts';

interface SlotEditModalProps {
  entry: Availability | null;
  open: boolean;
  onClose: () => void;
  onSave: (id: string, patch: AvailabilityPatch) => void;
  onDelete: (id: string) => void;
  defaults: SlotDefaults;
  onSetDefaults: (d: SlotDefaults) => void;
  weekDates: Map<Day, Date>;
  viewerTimezone?: string;
}

function buildTimeOptions(): { value: number; label: string }[] {
  const opts: { value: number; label: string }[] = [];
  const start = DAY_START_HOUR * 60;
  for (let m = start; m <= DAY_END_MINUTE; m += SNAP_MINUTES) {
    opts.push({ value: m, label: minutesToTime(m) });
  }
  return opts;
}

const TIME_OPTIONS = buildTimeOptions();

function formatDateWithYear(day: Day, weekDates: Map<Day, Date>): string {
  const date = weekDates.get(day);
  if (!date) return formatDayDate(day, weekDates);
  return `${formatDayDate(day, weekDates)}, ${date.getFullYear()}`;
}

export function SlotEditModal({
  entry,
  open,
  onClose,
  onSave,
  onDelete,
  defaults,
  onSetDefaults,
  weekDates,
  viewerTimezone,
}: SlotEditModalProps) {
  const viewerTz = viewerTimezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  const displaySlot = useMemo(() => {
    if (!entry) return null;
    const displays = convertSlot(entry.slot, viewerTz, weekDates);
    return displays[0] ?? null;
  }, [entry, viewerTz, weekDates]);

  const [label, setLabel] = useState('');
  const [color, setColor] = useState(BLOCK_COLOR_PALETTE[0] as string);
  const [startMinute, setStartMinute] = useState(0);
  const [endMinute, setEndMinute] = useState(30);
  const [recurrence, setRecurrence] = useState<Recurrence>('weekly');
  const [setAsDefault, setSetAsDefault] = useState(false);

  useEffect(() => {
    if (!open || !entry) return;
    setLabel(entry.label || defaults.label);
    setColor(entry.color || defaults.color);
    setStartMinute(displaySlot?.startMinute ?? entry.slot.startMinute);
    setEndMinute(displaySlot?.endMinute ?? entry.slot.endMinute);
    setRecurrence(entry.recurrence);
    setSetAsDefault(false);
  }, [entry, open, defaults, displaySlot]);

  const handleSave = useCallback(() => {
    if (!entry) return;

    if (setAsDefault) {
      onSetDefaults({ label, color, recurrence });
    }

    const editedDay = displaySlot?.day ?? entry.slot.day;
    const slot: TimeSlot = {
      day: editedDay,
      startMinute,
      endMinute: Math.max(endMinute, startMinute + SNAP_MINUTES),
      timezone: viewerTz,
    };
    const date = recurrence === 'once' ? dayToISODate(editedDay, weekDates) : undefined;
    onSave(entry.id, { slot, label, color, recurrence, date });
    onClose();
  }, [entry, label, color, startMinute, endMinute, recurrence, setAsDefault, onSave, onSetDefaults, onClose, displaySlot, viewerTz, weekDates]);

  const handleDelete = useCallback(() => {
    if (!entry) return;
    onDelete(entry.id);
    onClose();
  }, [entry, onDelete, onClose]);

  if (!entry) return null;

  const endOptions = TIME_OPTIONS.filter((o) => o.value > startMinute);
  const dayLabel = DAY_LABELS[DAYS.indexOf(entry.slot.day)] ?? entry.slot.day.toUpperCase();

  return (
    <Modal open={open} onClose={onClose}>
      <div data-component="SlotEditModal" className="space-y-5">
        <h2 className="text-lg font-bold text-on-surface">
          Edit Availability
        </h2>

        <div className="space-y-1.5">
          <label htmlFor="slot-label" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
            Activity
          </label>
          <input
            id="slot-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Lunch, Focus time, Free"
            maxLength={40}
            className="w-full rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
          />
        </div>

        <div className="flex gap-4">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="slot-start" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
              Start
            </label>
            <select
              id="slot-start"
              value={startMinute}
              onChange={(e) => {
                const val = Number(e.target.value);
                setStartMinute(val);
                if (endMinute <= val) setEndMinute(val + SNAP_MINUTES);
              }}
              className="w-full rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary cursor-pointer"
            >
              {TIME_OPTIONS.slice(0, -1).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-1.5">
            <label htmlFor="slot-end" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
              End
            </label>
            <select
              id="slot-end"
              value={endMinute}
              onChange={(e) => setEndMinute(Number(e.target.value))}
              className="w-full rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary cursor-pointer"
            >
              {endOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Recurrence toggle */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Recurrence</span>
          <div className="flex rounded-xl bg-surface-container p-1 gap-1">
            <button
              type="button"
              onClick={() => setRecurrence('weekly')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
                recurrence === 'weekly'
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-highest',
              )}
            >
              <span className="material-symbols-outlined text-sm">repeat</span>
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setRecurrence('once')}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
                recurrence === 'once'
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-highest',
              )}
            >
              <span className="material-symbols-outlined text-sm">calendar_today</span>
              One-time
            </button>
          </div>

          <p className="text-[11px] text-on-surface-variant">
            {recurrence === 'weekly'
              ? `Every ${dayLabel}, ${minutesToTime(startMinute)} \u2013 ${minutesToTime(Math.max(endMinute, startMinute + SNAP_MINUTES))}`
              : `On ${formatDateWithYear(entry.slot.day, weekDates)}`}
          </p>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Color</span>
          <div className="flex flex-wrap gap-2">
            {BLOCK_COLOR_PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Select color ${c}`}
                className={cn(
                  'h-8 w-8 rounded-full border-2 transition-transform cursor-pointer hover:scale-110',
                  color === c ? 'border-on-surface scale-110 ring-2 ring-primary/30' : 'border-transparent',
                )}
                style={{ backgroundColor: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={setAsDefault}
            onChange={(e) => setSetAsDefault(e.target.checked)}
            className="h-4 w-4 rounded border-outline-variant accent-primary cursor-pointer"
          />
          <span className="text-sm text-on-surface-variant">Set as default for new slots</span>
        </label>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={handleDelete}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-error hover:bg-error/10 transition-colors cursor-pointer"
          >
            Delete
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary/90 transition-colors cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
