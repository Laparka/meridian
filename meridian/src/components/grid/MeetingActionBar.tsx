import { motion } from 'framer-motion';
import type { UnavailableSlot } from '../../types/calendar.ts';
import { minutesToTime } from '../../lib/time-utils.ts';

interface MeetingActionBarProps {
  slot: UnavailableSlot;
  onDelete: () => void;
  onClose: () => void;
}

export function MeetingActionBar({ slot, onDelete, onClose }: MeetingActionBarProps) {
  return (
    <motion.div
      data-component="MeetingActionBar"
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="overflow-hidden"
    >
      <div className="flex items-center gap-3 rounded-xl px-4 py-2 mt-2" style={{ backgroundColor: 'var(--color-meeting-container)' }}>
        <div className="flex-1 min-w-0">
          <span className="truncate text-sm font-semibold" style={{ color: 'var(--color-on-meeting)' }}>
            {slot.title || 'Meeting'}
          </span>
          <span className="block text-xs" style={{ color: 'var(--color-on-meeting-variant)' }}>
            {minutesToTime(slot.startMinute)} – {minutesToTime(slot.endMinute)}
            {slot.participantCount != null && ` · ${slot.acceptedCount ?? 0}/${slot.participantCount} accepted`}
          </span>
        </div>

        <button
          type="button"
          aria-label="Cancel meeting"
          onClick={onDelete}
          className="flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer hover:bg-red-100"
          style={{ color: 'var(--color-on-meeting-variant)' }}
        >
          <span className="material-symbols-outlined text-xl">delete</span>
        </button>

        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer hover:bg-amber-200"
          style={{ color: 'var(--color-on-meeting-variant)' }}
        >
          <span className="material-symbols-outlined text-xl">close</span>
        </button>
      </div>
    </motion.div>
  );
}
