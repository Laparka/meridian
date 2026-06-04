import { AnimatePresence, motion } from 'framer-motion';
import type { TeamMember } from '../../types/member.ts';
import { useBestSlotsContext } from '../../context/BestSlotsContext.tsx';
import { useTeamTimeFinderContext } from '../../context/TeamTimeFinderContext.tsx';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/Button.tsx';
import { SearchBar } from './SearchBar.tsx';
import { MemberRow } from './MemberRow.tsx';
import { InsightCards } from '../insights/InsightCards.tsx';
import { TeamTimeFinder } from '../insights/TeamTimeFinder.tsx';

interface FullPanelContentProps {
  members: TeamMember[];
  filteredMembers: TeamMember[];
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  selectedIds: Set<string>;
  colorMap: Map<string, string>;
  toggleMember: (id: string) => void;
  selectAll: (ids: string[]) => void;
  clearAll: () => void;
  setHovered: (id: string | null) => void;
  onClose?: () => void;
}

export function FullPanelContent({
  members,
  filteredMembers,
  searchQuery,
  setSearchQuery,
  selectedIds,
  colorMap,
  toggleMember,
  selectAll,
  clearAll,
  setHovered,
  onClose,
}: FullPanelContentProps) {
  const { slots, highlightSlot } = useBestSlotsContext();
  const { open: teamTimeOpen, setOpen: setTeamTimeOpen } = useTeamTimeFinderContext();
  const hasSlots = slots.length > 0;

  return (
    <>
      <div className="shrink-0 mb-3">
        <p className="text-sm text-on-surface-variant">
          {selectedIds.size} of {members.length} selected
        </p>
      </div>

      <div className="shrink-0 mb-3">
        <SearchBar value={searchQuery} onChange={setSearchQuery} />
      </div>

      <div className="flex-1 min-h-[140px] overflow-y-auto custom-scrollbar space-y-1 -mx-2 px-2">
        {members.length === 0 ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 p-3">
              <div className="w-10 h-10 rounded-full bg-surface-container-highest animate-pulse" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-3/4 rounded bg-surface-container-highest animate-pulse" />
                <div className="h-2 w-1/2 rounded bg-surface-container-highest animate-pulse" />
              </div>
            </div>
          ))
        ) : filteredMembers.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12">
            <span className="material-symbols-outlined text-3xl text-outline/40">group</span>
            <span className="text-sm text-on-surface-variant/60">No team members found</span>
          </div>
        ) : (
          filteredMembers.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isSelected={selectedIds.has(member.id)}
              highlightColor={colorMap.get(member.id)}
              onClick={() => toggleMember(member.id)}
              onMouseEnter={() => setHovered(member.id)}
              onMouseLeave={() => setHovered(null)}
            />
          ))
        )}
      </div>

      <div className="shrink-0 flex items-center justify-between pt-3 pb-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => selectAll(members.map((m) => m.id))}
        >
          Select All
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={clearAll}
        >
          Clear All
        </Button>
      </div>

      <div className="shrink-0 flex rounded-xl bg-surface-container p-1 gap-1">
        <button
          type="button"
          onClick={() => {
            setTeamTimeOpen(false);
            if (hasSlots) {
              highlightSlot(slots[0].slot);
              onClose?.();
            }
          }}
          className={cn(
            'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
            !teamTimeOpen
              ? 'bg-primary text-on-primary shadow-sm'
              : 'text-on-surface-variant hover:bg-surface-container-highest',
          )}
        >
          <span className="material-symbols-outlined text-sm">star</span>
          My Best Slots
        </button>
        <button
          type="button"
          onClick={() => setTeamTimeOpen(!teamTimeOpen)}
          className={cn(
            'flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all cursor-pointer',
            teamTimeOpen
              ? 'bg-primary text-on-primary shadow-sm'
              : 'text-on-surface-variant hover:bg-surface-container-highest',
          )}
        >
          <span className="material-symbols-outlined text-sm">groups</span>
          Team Best Time
        </button>
      </div>

      <AnimatePresence mode="wait">
        {teamTimeOpen ? (
          <TeamTimeFinder
            key="team-time-finder"
            members={members}
            selectedIds={selectedIds}
            onClose={onClose}
          />
        ) : (
          <motion.div
            key="insight-cards"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="shrink-0"
          >
            <InsightCards />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
