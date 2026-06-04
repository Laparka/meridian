import { memo } from 'react';
import type { TeamMember } from '../../types/member.ts';
import { cn, getInitials } from '../../lib/utils.ts';

interface MemberRowProps {
  member: TeamMember;
  isSelected: boolean;
  highlightColor?: string;
  onClick: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export const MemberRow = memo(function MemberRow({
  member,
  isSelected,
  highlightColor,
  onClick,
  onMouseEnter,
  onMouseLeave,
}: MemberRowProps) {
  return (
    <button
      data-component="MemberRow"
      type="button"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        'flex items-center gap-3 p-3 w-full text-left cursor-pointer rounded-lg transition-all',
        isSelected
          ? 'bg-surface-container-lowest ambient-shadow border-l-4 translate-x-1'
          : 'hover:bg-surface-container/50 border-l-4 border-transparent',
      )}
      style={isSelected && highlightColor ? { borderLeftColor: highlightColor } : undefined}
    >
      <div
        className={cn(
          'w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-sm font-bold',
          isSelected
            ? 'text-on-primary'
            : 'bg-surface-container-highest text-on-surface-variant',
        )}
        style={isSelected && highlightColor ? { backgroundColor: `${highlightColor}30`, color: highlightColor } : undefined}
      >
        {getInitials(member.displayName)}
      </div>

      <div className="flex-1 min-w-0">
        <div
          className={cn(
            'text-sm font-label truncate',
            isSelected ? 'text-primary font-semibold' : 'text-on-surface-variant',
          )}
        >
          {member.displayName}
        </div>
        {member.role && (
          <div className="text-xs text-outline truncate">{member.role}</div>
        )}
      </div>

      {isSelected && highlightColor && (
        <span
          className="material-symbols-outlined text-xl shrink-0"
          style={{ color: highlightColor, fontVariationSettings: "'FILL' 1" }}
        >
          check_circle
        </span>
      )}
    </button>
  );
});
