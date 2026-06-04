import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface SidePanelProps {
  children: React.ReactNode;
  open: boolean;
  onClose?: () => void;
}

export function SidePanel({ children, open, onClose }: SidePanelProps) {
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-on-surface/20 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.aside
            key="panel"
            ref={panelRef}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="fixed right-0 top-0 bottom-0 z-50 w-[320px] max-w-[85vw] bg-surface-container-low flex flex-col ambient-shadow"
          >
            <div className="shrink-0 flex items-center justify-between px-5 pt-4 pb-2">
              <h2 className="font-headline text-lg font-extrabold text-primary">
                Participants
              </h2>
              <button
                type="button"
                aria-label="Close panel"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-surface-container-highest cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-xl text-on-surface-variant">close</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar px-5 pb-20 flex flex-col">
              {children}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
