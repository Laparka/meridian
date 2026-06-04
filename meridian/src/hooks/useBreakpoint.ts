import { useEffect, useState } from 'react';

const TABLET_MIN_WIDTH = 1024;
const DESKTOP_MIN_WIDTH = 1280;

export type Breakpoint = 'mobile' | 'tablet' | 'desktop';

function getBreakpoint(): Breakpoint {
  const w = window.innerWidth;
  if (w < TABLET_MIN_WIDTH) return 'mobile';
  if (w < DESKTOP_MIN_WIDTH) return 'tablet';
  return 'desktop';
}

export function useBreakpoint(): Breakpoint {
  const [bp, setBp] = useState(getBreakpoint);

  useEffect(() => {
    const handler = () => setBp(getBreakpoint());
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);

  return bp;
}
