import type { Availability, Day } from '../../types/calendar.ts';
import { formatDayDate, dayToISODate } from '../../lib/time-utils.ts';
import { minutesToTime } from '../../lib/time-utils.ts';
import { Modal } from '../ui/Modal.tsx';

interface DeleteChoiceModalProps {
  entry: Availability | null;
  open: boolean;
  weekDates: Map<Day, Date>;
  onDeleteRecurring: (id: string) => void;
  onDeleteOccurrence: (id: string, date: string) => void;
  onClose: () => void;
}

export function DeleteChoiceModal({
  entry,
  open,
  weekDates,
  onDeleteRecurring,
  onDeleteOccurrence,
  onClose,
}: DeleteChoiceModalProps) {
  if (!entry) return null;

  const dayLabel = formatDayDate(entry.slot.day, weekDates);
  const timeLabel = `${minutesToTime(entry.slot.startMinute)} – ${minutesToTime(entry.slot.endMinute)}`;
  const isoDate = dayToISODate(entry.slot.day, weekDates);

  return (
    <Modal open={open} onClose={onClose}>
      <div data-component="DeleteChoiceModal" className="space-y-5">
        <h2 className="text-lg font-bold text-on-surface">Delete Availability</h2>

        <p className="text-sm text-on-surface-variant">
          <span className="font-semibold text-on-surface">{entry.label || 'Available'}</span>
          {' — '}
          {dayLabel} {timeLabel}
        </p>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => { onDeleteOccurrence(entry.id, isoDate); onClose(); }}
            className="flex w-full items-center gap-3 rounded-xl border border-outline-variant/30 p-4 text-left transition-colors hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl text-on-surface-variant">calendar_today</span>
            <div>
              <span className="text-sm font-semibold text-on-surface block">Delete this occurrence</span>
              <span className="text-xs text-on-surface-variant">Remove only for {dayLabel}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => { onDeleteRecurring(entry.id); onClose(); }}
            className="flex w-full items-center gap-3 rounded-xl border border-error/20 p-4 text-left transition-colors hover:bg-error/5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl text-error/70">delete_forever</span>
            <div>
              <span className="text-sm font-semibold text-error block">Delete all recurring</span>
              <span className="text-xs text-on-surface-variant">Remove availability for every week</span>
            </div>
          </button>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}
