import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { TeamTimeSlot } from '../types/calendar.ts';

interface TeamTimeFinderContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  duration: number;
  setDuration: (minutes: number) => void;
  slots: TeamTimeSlot[];
  setSlots: (slots: TeamTimeSlot[]) => void;
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
}

const TeamTimeFinderContext = createContext<TeamTimeFinderContextValue | null>(null);

export function TeamTimeFinderProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [duration, setDuration] = useState(30);
  const [slots, setSlots] = useState<TeamTimeSlot[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const value = useMemo<TeamTimeFinderContextValue>(
    () => ({ open, setOpen, duration, setDuration, slots, setSlots, hoveredId, setHoveredId }),
    [open, duration, slots, hoveredId],
  );

  return (
    <TeamTimeFinderContext.Provider value={value}>
      {children}
    </TeamTimeFinderContext.Provider>
  );
}

export function useTeamTimeFinderContext(): TeamTimeFinderContextValue {
  const ctx = useContext(TeamTimeFinderContext);
  if (!ctx) throw new Error('useTeamTimeFinderContext must be used inside TeamTimeFinderProvider');
  return ctx;
}
