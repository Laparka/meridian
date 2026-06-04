import { useMemo, useRef, useState } from 'react';
import type { TeamMember } from '../../types/member.ts';
import { cn, getInitials } from '../../lib/utils.ts';

interface ParticipantListProps {
  selectedIds: string[];
  members: TeamMember[];
  onChange: (ids: string[]) => void;
}

export function ParticipantList({ selectedIds, members, onChange }: ParticipantListProps) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedMembers = useMemo(
    () => members.filter((m) => selectedIds.includes(m.id)),
    [members, selectedIds],
  );

  const filteredAvailable = useMemo(() => {
    const idSet = new Set(selectedIds);
    const q = query.toLowerCase().trim();
    return members
      .filter((m) => !idSet.has(m.id))
      .filter((m) => !q || m.displayName.toLowerCase().includes(q) || (m.role && m.role.toLowerCase().includes(q)));
  }, [members, selectedIds, query]);

  const handleRemove = (id: string) => {
    onChange(selectedIds.filter((sid) => sid !== id));
  };

  const handleAdd = (id: string) => {
    onChange([...selectedIds, id]);
    setQuery('');
    setDropdownOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div data-component="ParticipantList" className="space-y-2">
      <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
        Participants
      </span>

      {selectedMembers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedMembers.map((m) => (
            <span
              key={m.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 pl-1 pr-2 py-0.5"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-[9px] font-bold text-primary">
                {getInitials(m.displayName)}
              </span>
              <span className="text-xs font-medium text-on-surface max-w-[100px] truncate">
                {m.displayName}
              </span>
              <button
                type="button"
                aria-label={`Remove ${m.displayName}`}
                onClick={() => handleRemove(m.id)}
                className="flex h-4 w-4 items-center justify-center rounded-full hover:bg-error/20 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-xs text-on-surface-variant hover:text-error">
                  close
                </span>
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <div className="flex items-center gap-2 rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2">
          <span className="material-symbols-outlined text-lg text-on-surface-variant">person_add</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setDropdownOpen(true);
            }}
            onFocus={() => setDropdownOpen(true)}
            onBlur={() => setTimeout(() => setDropdownOpen(false), 200)}
            placeholder="Add participant..."
            className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant/50 outline-none"
          />
        </div>

        {dropdownOpen && filteredAvailable.length > 0 && (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-40 overflow-y-auto rounded-xl border border-outline-variant/30 bg-surface-container-lowest ambient-shadow custom-scrollbar">
            {filteredAvailable.slice(0, 8).map((m) => (
              <button
                key={m.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleAdd(m.id)}
                className={cn(
                  'flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer',
                  'hover:bg-surface-container',
                )}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-container-highest text-[10px] font-bold text-on-surface-variant">
                  {getInitials(m.displayName)}
                </span>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium text-on-surface block truncate">{m.displayName}</span>
                  {m.role && (
                    <span className="text-[10px] text-outline block truncate">{m.role}</span>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
