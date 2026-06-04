import { AnimatePresence, motion } from 'framer-motion';
import type { Availability } from '../../types/calendar.ts';
import { minutesToTime } from '../../lib/time-utils.ts';
import { DAY_LABELS, DAYS, resolveBlockColor } from '../../lib/grid-config.ts';

interface SlotActionBarProps {
  entry: Availability | null;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

export function SlotActionBar({ entry, onEdit, onDelete }: SlotActionBarProps) {
  return (
    <AnimatePresence>
      {entry && (
        <motion.div
          data-component="SlotActionBar"
          key="slot-action-bar"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="overflow-hidden"
        >
          <div className="flex items-center gap-3 rounded-xl bg-surface-container px-4 py-2 mt-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                {resolveBlockColor(entry.color) && (
                  <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: resolveBlockColor(entry.color) }} />
                )}
                <span className="truncate text-sm font-semibold text-on-surface">
                  {entry.label || 'Available'}
                </span>
              </div>
              <span className="text-xs text-on-surface-variant">
                {DAY_LABELS[DAYS.indexOf(entry.slot.day)]} {minutesToTime(entry.slot.startMinute)} – {minutesToTime(entry.slot.endMinute)}
              </span>
            </div>

            <button
              type="button"
              aria-label="Edit slot"
              onClick={() => onEdit(entry.id)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-xl">edit</span>
            </button>

            <button
              type="button"
              aria-label="Delete slot"
              onClick={() => onDelete(entry.id)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant hover:bg-error/10 hover:text-error transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-xl">delete</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
