import { useCallback, useEffect, useState } from 'react';
import type { Day, TeamTimeSlot, UnavailableSlot } from '../../types/calendar.ts';
import type { TeamMember } from '../../types/member.ts';
import { DAY_START_HOUR, DAY_END_MINUTE, SNAP_MINUTES } from '../../lib/grid-config.ts';
import { minutesToTime, dayToISODate, isoDateToDay } from '../../lib/time-utils.ts';
import { useToast } from '../../hooks/useToast.ts';
import { Modal } from '../ui/Modal.tsx';
import { ParticipantList } from './ParticipantList.tsx';
import { cn } from '../../lib/utils.ts';

interface ScheduleMeetingModalProps {
  teamTimeSlot: TeamTimeSlot | null;
  open: boolean;
  onClose: () => void;
  members: TeamMember[];
  weekDates: Map<Day, Date>;
  onSchedule: (slot: UnavailableSlot) => void;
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

export function ScheduleMeetingModal({
  teamTimeSlot,
  open,
  onClose,
  members,
  weekDates,
  onSchedule,
}: ScheduleMeetingModalProps) {
  const toast = useToast();

  const [title, setTitle] = useState('');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [day, setDay] = useState<Day>('mon');
  const [startMinute, setStartMinute] = useState(0);
  const [endMinute, setEndMinute] = useState(30);
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open || !teamTimeSlot) return;
    setTitle('');
    setParticipantIds([...teamTimeSlot.memberIds]);
    setDay(teamTimeSlot.slot.day);
    setStartMinute(teamTimeSlot.slot.startMinute);
    setEndMinute(teamTimeSlot.slot.endMinute);
    setLocation('');
    setNotes('');
  }, [open, teamTimeSlot]);

  const handleSchedule = useCallback(() => {
    const clampedEnd = Math.max(endMinute, startMinute + SNAP_MINUTES);
    const isoDate = dayToISODate(day, weekDates);
    if (!isoDate) return;

    const slot: UnavailableSlot = {
      slotType: 'meeting',
      date: isoDate,
      startMinute,
      endMinute: clampedEnd,
      title: title.trim() || 'Meeting',
      participantCount: participantIds.length,
      acceptedCount: 0,
    };
    onSchedule(slot);
    toast.success('Meeting scheduled — availability updated for that day');
    onClose();
  }, [day, startMinute, endMinute, title, participantIds, weekDates, onSchedule, toast, onClose]);

  if (!teamTimeSlot) return null;

  const endOptions = TIME_OPTIONS.filter((o) => o.value > startMinute);
  const inputCls = 'w-full rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2 text-sm text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors';

  return (
    <Modal open={open} onClose={onClose} panelClassName="max-w-lg!">
      <div data-component="ScheduleMeetingModal" className="space-y-5 max-h-[90vh] overflow-y-auto custom-scrollbar">
        <h2 className="text-lg font-bold text-on-surface">Schedule Meeting</h2>

        <div className="space-y-1.5">
          <label htmlFor="meeting-title" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
            Title
          </label>
          <input
            id="meeting-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Sprint Planning, 1-on-1"
            maxLength={80}
            className={inputCls}
          />
        </div>

        <ParticipantList
          selectedIds={participantIds}
          members={members}
          onChange={setParticipantIds}
        />

        <div className="space-y-1.5">
          <label htmlFor="meeting-date" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
            Date
          </label>
          <input
            id="meeting-date"
            type="date"
            value={dayToISODate(day, weekDates)}
            onChange={(e) => setDay(isoDateToDay(e.target.value))}
            className={cn(inputCls, 'cursor-pointer')}
          />
        </div>

        <div className="flex gap-4">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="meeting-start" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
              Start
            </label>
            <select
              id="meeting-start"
              value={startMinute}
              onChange={(e) => {
                const val = Number(e.target.value);
                setStartMinute(val);
                if (endMinute <= val) setEndMinute(val + SNAP_MINUTES);
              }}
              className={cn(inputCls, 'cursor-pointer')}
            >
              {TIME_OPTIONS.slice(0, -1).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-1.5">
            <label htmlFor="meeting-end" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
              End
            </label>
            <select
              id="meeting-end"
              value={endMinute}
              onChange={(e) => setEndMinute(Number(e.target.value))}
              className={cn(inputCls, 'cursor-pointer')}
            >
              {endOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="meeting-location" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
            Location
          </label>
          <input
            id="meeting-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Room 4B, Zoom link"
            maxLength={120}
            className={inputCls}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="meeting-notes" className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
            Notes
          </label>
          <textarea
            id="meeting-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add meeting notes or agenda..."
            rows={3}
            className={cn(inputCls, 'resize-none')}
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSchedule}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary/90 transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">event</span>
            Schedule
          </button>
        </div>
      </div>
    </Modal>
  );
}
