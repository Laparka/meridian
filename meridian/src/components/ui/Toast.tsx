import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '../../lib/utils.ts';
import { useToast } from '../../hooks/useToast.ts';

export function ToastContainer() {
  const { toasts, dismiss } = useToast();

  return (
    <div
      data-component="ToastContainer"
      className="fixed bottom-8 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2"
    >
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={cn(
              'flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ambient-shadow cursor-pointer',
              t.variant === 'error'
                ? 'bg-error-container text-on-error-container'
                : 'bg-tertiary-container text-on-tertiary-container',
            )}
            onClick={() => dismiss(t.id)}
          >
            <span className="material-symbols-outlined text-base">
              {t.variant === 'error' ? 'error' : 'check_circle'}
            </span>
            {t.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
