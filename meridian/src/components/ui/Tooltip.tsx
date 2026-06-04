import {
  cloneElement,
  useCallback,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/utils.ts';

interface TooltipProps {
  content: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  side?: 'top' | 'bottom';
  delay?: number;
}

const DEFAULT_DELAY = 200;

export function Tooltip({ content, children, side = 'top', delay = DEFAULT_DELAY }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(() => {
    timerRef.current = setTimeout(() => setVisible(true), delay);
  }, [delay]);

  const hide = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setVisible(false);
  }, []);

  return (
    <span data-component="Tooltip" className="relative inline-flex">
      {cloneElement(children, {
        onMouseEnter: show,
        onMouseLeave: hide,
      })}
      {visible && (
        <span
          role="tooltip"
          className={cn(
            'pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg bg-surface-container-lowest/90 px-3 py-2 text-xs ambient-shadow backdrop-blur-md',
            side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
          )}
        >
          {content}
          <span
            className={cn(
              'absolute left-1/2 -translate-x-1/2 border-[5px] border-transparent',
              side === 'top'
                ? 'top-full border-t-surface-container-lowest/90'
                : 'bottom-full border-b-surface-container-lowest/90',
            )}
          />
        </span>
      )}
    </span>
  );
}
