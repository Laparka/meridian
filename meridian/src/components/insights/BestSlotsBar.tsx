import { AnimatePresence, motion } from 'framer-motion';
import { useBestSlotsContext } from '../../context/BestSlotsContext.tsx';
import { BestSlotChip } from './BestSlotChip.tsx';

export function BestSlotsBar() {
  const { slots, hasAuthorAvailability } = useBestSlotsContext();

  return (
    <div className="flex flex-col items-end gap-2" data-component="BestSlotsBar">
      <span className="text-[10px] font-bold uppercase tracking-widest text-outline">
        {hasAuthorAvailability ? 'Top Suggestion' : 'Hottest Slots'}
      </span>
      <div className="flex gap-2">
        <AnimatePresence mode="popLayout">
          {slots.length > 0 ? (
            slots.map((s, i) => (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.25, delay: i * 0.06 }}
              >
                <BestSlotChip slot={s} />
              </motion.div>
            ))
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-2 rounded-full border border-secondary/20 bg-secondary-container/30 px-4 py-2"
            >
              <span className="material-symbols-outlined scale-75 text-secondary">
                stars
              </span>
              <span className="text-sm font-bold text-on-surface-variant">
                --
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
