import { useState } from 'react';
import type { TeamMember } from '../../types/member.ts';
import { cn, getInitials } from '../../lib/utils.ts';
import { CollaborationBadge } from './CollaborationBadge.tsx';

interface TeamMemberCardProps {
  member: TeamMember;
  isAdmin: boolean;
  onRemove?: (memberId: string) => void;
  viewerTz?: string;
}

export function TeamMemberCard({ member, isAdmin, onRemove, viewerTz }: TeamMemberCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      data-component="TeamMemberCard"
      className="flex flex-col gap-3 rounded-2xl bg-surface-container-lowest p-4 transition-colors hover:bg-surface-container-low/60"
    >
      <div className="flex items-center gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
          {getInitials(member.displayName)}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-label font-semibold text-on-surface truncate">
              {member.displayName}
            </span>
            {member.workspaceRole === 'admin' && (
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                Admin
              </span>
            )}
            {member.source === 'imported' && (
              <span className="inline-flex items-center rounded-full bg-tertiary/10 px-2 py-0.5 text-[10px] font-bold text-tertiary">
                Imported
              </span>
            )}
          </div>
          {member.role && (
            <p className="text-xs text-on-surface-variant truncate">{member.role}</p>
          )}
        </div>

        {isAdmin && member.workspaceRole !== 'admin' && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              onBlur={() => setTimeout(() => setMenuOpen(false), 150)}
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-container-highest cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-lg text-on-surface-variant">more_vert</span>
            </button>

            {menuOpen && (
              <div className={cn(
                'absolute right-0 top-full z-10 mt-1 w-40 rounded-xl border border-outline-variant/30',
                'bg-surface-container-lowest ambient-shadow overflow-hidden',
              )}>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onRemove?.(member.id);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-error hover:bg-error-container/30 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-sm">person_remove</span>
                  Remove member
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <CollaborationBadge windows={member.collaborationWindows} memberTz={member.timezone} viewerTz={viewerTz} />
    </div>
  );
}
