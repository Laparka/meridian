import { useEffect, useMemo, useState } from 'react';
import type { TeamMember } from '../../types/member.ts';
import { useMemberApi } from '../../hooks/useMemberApi.ts';
import { useParticipantContext } from '../../context/ParticipantContext.tsx';
import { cn, getInitials } from '../../lib/utils.ts';
import { Tooltip } from '../ui/Tooltip.tsx';
import { SidePanel } from '../ui/SidePanel.tsx';
import { FullPanelContent } from './FullPanelContent.tsx';

interface ParticipantPanelProps {
  mode?: 'full' | 'collapsed' | 'drawer';
  drawerOpen?: boolean;
  onDrawerToggle?: () => void;
}

export function ParticipantPanel({
  mode = 'full',
  drawerOpen = false,
  onDrawerToggle,
}: ParticipantPanelProps) {
  const memberApi = useMemberApi();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const {
    selectedIds,
    colorMap,
    toggleMember,
    selectAll,
    clearAll,
    setHovered,
    initWithMembers,
  } = useParticipantContext();

  useEffect(() => {
    memberApi.getMembers().then((m) => {
      setMembers(m);
      initWithMembers(m.map((x) => ({ id: x.id, displayName: x.displayName })));
    }).catch(() => { /* member list unavailable */ });
  }, [memberApi, initWithMembers]);

  const filteredMembers = useMemo(() => {
    if (!searchQuery.trim()) return members;
    const q = searchQuery.toLowerCase();
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        (m.role && m.role.toLowerCase().includes(q)),
    );
  }, [members, searchQuery]);

  if (mode === 'collapsed') {
    return (
      <aside
        data-component="ParticipantPanel"
        className="fixed right-0 top-16 bottom-0 w-[64px] z-40 bg-surface-container-low flex flex-col items-center py-4 gap-2 overflow-y-auto custom-scrollbar"
      >
        {members.map((member) => {
          const isSelected = selectedIds.has(member.id);
          const color = colorMap.get(member.id);
          return (
            <Tooltip key={member.id} content={member.displayName} side="bottom">
              <button
                type="button"
                onClick={() => toggleMember(member.id)}
                onMouseEnter={() => setHovered(member.id)}
                onMouseLeave={() => setHovered(null)}
                className={cn(
                  'w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-xs font-bold cursor-pointer transition-all',
                  isSelected
                    ? 'ring-2 ring-offset-1'
                    : 'bg-surface-container-highest text-on-surface-variant hover:bg-surface-container',
                )}
                style={isSelected && color
                  ? { backgroundColor: `${color}30`, color, '--tw-ring-color': color } as React.CSSProperties
                  : undefined
                }
              >
                {getInitials(member.displayName)}
              </button>
            </Tooltip>
          );
        })}
      </aside>
    );
  }

  const content = (
    <FullPanelContent
      members={members}
      filteredMembers={filteredMembers}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      selectedIds={selectedIds}
      colorMap={colorMap}
      toggleMember={toggleMember}
      selectAll={selectAll}
      clearAll={clearAll}
      setHovered={setHovered}
      onClose={mode === 'drawer' ? onDrawerToggle : undefined}
    />
  );

  if (mode === 'drawer') {
    return (
      <div data-component="ParticipantPanel">
        <SidePanel open={drawerOpen} onClose={onDrawerToggle}>
          {content}
        </SidePanel>
      </div>
    );
  }

  return (
    <aside
      data-component="ParticipantPanel"
      className="fixed right-0 top-16 bottom-0 w-[320px] z-40 bg-surface-container-low flex flex-col p-6"
    >
      {content}
    </aside>
  );
}
