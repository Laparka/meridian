import type { TeamMember } from '../../types/member.ts';
import { getInitials } from '../../lib/utils.ts';
import { Button } from '../ui/Button.tsx';

interface PendingRequestCardProps {
  member: TeamMember;
  approving?: boolean;
  onApprove: (memberId: string) => void;
  onReject: (memberId: string) => void;
}

export function PendingRequestCard({ member, approving, onApprove, onReject }: PendingRequestCardProps) {
  const requestedDate = member.joinedAtUtc
    ? new Date(member.joinedAtUtc).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  return (
    <div
      data-component="PendingRequestCard"
      className="flex items-center gap-4 rounded-2xl border border-dashed border-outline-variant/40 bg-surface-container-lowest p-4"
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-tertiary-container text-sm font-bold text-on-tertiary-container">
        {getInitials(member.displayName)}
      </div>

      <div className="flex-1 min-w-0">
        <span className="text-sm font-label font-semibold text-on-surface truncate block">
          {member.displayName}
        </span>
        {member.role && (
          <p className="text-xs text-on-surface-variant truncate">{member.role}</p>
        )}
        {requestedDate && (
          <p className="text-[10px] text-outline mt-0.5">Requested {requestedDate}</p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          disabled={approving}
          onClick={() => onReject(member.id)}
          className="text-on-surface-variant"
        >
          Decline
        </Button>
        <Button
          variant="primary"
          size="sm"
          isLoading={approving}
          disabled={approving}
          onClick={() => onApprove(member.id)}
        >
          Approve
        </Button>
      </div>
    </div>
  );
}
