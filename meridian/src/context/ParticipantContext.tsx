import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { STORAGE_KEYS } from '../lib/storage-keys.ts';

const HIGHLIGHT_COLORS = [
  '#3b82f6', '#fb923c', '#8b5cf6', '#f43f5e',
  '#10b981', '#f59e0b', '#06b6d4', '#ec4899',
] as const;

function djb2(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function colorForName(name: string): string {
  return HIGHLIGHT_COLORS[djb2(name) % HIGHLIGHT_COLORS.length];
}

const STORAGE_KEY = STORAGE_KEYS.PARTICIPANT_SELECTION;

interface StoredSelection {
  allSelected: boolean;
  ids?: string[];
}

function loadSelection(): StoredSelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { allSelected: true };
    return JSON.parse(raw) as StoredSelection;
  } catch {
    return { allSelected: true };
  }
}

function saveSelection(allMemberIds: string[], selectedIds: Set<string>): void {
  const payload: StoredSelection =
    selectedIds.size === allMemberIds.length && allMemberIds.every((id) => selectedIds.has(id))
      ? { allSelected: true }
      : { allSelected: false, ids: [...selectedIds] };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch { /* quota exceeded -- ignore */ }
}

export interface MemberStub { id: string; displayName: string }

interface ParticipantContextValue {
  selectedIds: Set<string>;
  colorMap: Map<string, string>;
  hoveredId: string | null;
  toggleMember: (id: string) => void;
  selectAll: (ids: string[]) => void;
  clearAll: () => void;
  setHovered: (id: string | null) => void;
  getColor: (id: string) => string | undefined;
  initWithMembers: (members: MemberStub[]) => void;
}

const ParticipantContext = createContext<ParticipantContextValue | null>(null);

function buildColorMap(ids: Iterable<string>, nameById: Map<string, string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const id of ids) {
    map.set(id, colorForName(nameById.get(id) ?? id));
  }
  return map;
}

export function ParticipantProvider({ children }: { children: ReactNode }) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [colorMap, setColorMap] = useState<Map<string, string>>(new Map());
  const [hoveredId, setHovered] = useState<string | null>(null);
  const allMemberIdsRef = useRef<string[]>([]);
  const nameByIdRef = useRef<Map<string, string>>(new Map());
  const initializedRef = useRef(false);

  const initWithMembers = useCallback((members: MemberStub[]) => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const ids = members.map((m) => m.id);
    allMemberIdsRef.current = ids;
    nameByIdRef.current = new Map(members.map((m) => [m.id, m.displayName]));

    const stored = loadSelection();
    const toSelect = stored.allSelected ? ids : (stored.ids ?? []).filter((id) => ids.includes(id));
    const nextIds = new Set(toSelect);
    setSelectedIds(nextIds);
    setColorMap(buildColorMap(nextIds, nameByIdRef.current));
  }, []);

  const persist = useCallback((nextIds: Set<string>) => {
    saveSelection(allMemberIdsRef.current, nextIds);
  }, []);

  const toggleMember = useCallback(
    (id: string) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
          setColorMap((cm) => {
            const n = new Map(cm);
            n.delete(id);
            return n;
          });
        } else {
          next.add(id);
          setColorMap((cm) => {
            const n = new Map(cm);
            n.set(id, colorForName(nameByIdRef.current.get(id) ?? id));
            return n;
          });
        }
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const selectAll = useCallback((ids: string[]) => {
    allMemberIdsRef.current = ids;
    const nextIds = new Set(ids);
    setSelectedIds(nextIds);
    setColorMap(buildColorMap(nextIds, nameByIdRef.current));
    persist(nextIds);
  }, [persist]);

  const clearAll = useCallback(() => {
    const nextIds = new Set<string>();
    setSelectedIds(nextIds);
    setColorMap(new Map());
    persist(nextIds);
  }, [persist]);

  const getColor = useCallback(
    (id: string) => colorMap.get(id),
    [colorMap],
  );

  const value = useMemo<ParticipantContextValue>(
    () => ({
      selectedIds,
      colorMap,
      hoveredId,
      toggleMember,
      selectAll,
      clearAll,
      setHovered,
      getColor,
      initWithMembers,
    }),
    [selectedIds, colorMap, hoveredId, toggleMember, selectAll, clearAll, getColor, initWithMembers],
  );

  return (
    <ParticipantContext.Provider value={value}>
      {children}
    </ParticipantContext.Provider>
  );
}

export function useParticipantContext(): ParticipantContextValue {
  const ctx = useContext(ParticipantContext);
  if (!ctx) throw new Error('useParticipantContext must be used inside ParticipantProvider');
  return ctx;
}
