import { useState } from 'react';
import type { Invitation, InvitationStatus } from '../../types/invitation.ts';
import type { ApiMode } from '../../types/auth.ts';
import { cn } from '../../lib/utils.ts';
import { buildInviteUrl } from '../../lib/invite-link.ts';
import { useToast } from '../../hooks/useToast.ts';

interface InvitationCardProps {
  invitation: Invitation;
  workspaceName: string;
  mode: ApiMode;
  onRevoke: (id: string) => void;
}

const STATUS_STYLES: Record<InvitationStatus, { bg: string; text: string; label: string }> = {
  active: { bg: 'bg-primary/10', text: 'text-primary', label: 'Active' },
  accepted: { bg: 'bg-tertiary-container', text: 'text-on-tertiary-container', label: 'Accepted' },
  revoked: { bg: 'bg-surface-container-highest', text: 'text-on-surface-variant', label: 'Revoked' },
  expired: { bg: 'bg-surface-container-highest', text: 'text-on-surface-variant', label: 'Expired' },
};

function formatRelativeDate(utc: string): string {
  const diff = Date.now() - new Date(utc).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(utc).toLocaleDateString();
}

function formatExpirationDate(utc: string): string {
  return new Date(utc).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function isLinkFull(inv: Invitation): boolean {
  return inv.maxUses != null && inv.useCount >= inv.maxUses;
}

const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export function InvitationCard({ invitation, workspaceName, mode, onRevoke }: InvitationCardProps) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);

  const isPublic = !invitation.email;
  const isActive = invitation.status === 'active';
  const isDimmed = invitation.status === 'revoked' || invitation.status === 'expired';
  const isOfflineMode = mode !== 'prod';
  const full = isLinkFull(invitation);
  const style = STATUS_STYLES[invitation.status];

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(buildInviteUrl(invitation.code));
      toastSuccess('Invitation link copied');
    } catch {
      toastError('Failed to copy link');
    }
  };

  const handleShare = async () => {
    const url = buildInviteUrl(invitation.code);
    if (canShare) {
      try {
        await navigator.share({
          title: `Join ${workspaceName}`,
          text: invitation.email
            ? `You've been invited to join ${workspaceName}`
            : `Join ${workspaceName} via this invitation link`,
          url,
        });
      } catch (e: unknown) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        toastError('Failed to share');
      }
    } else {
      await handleCopyLink();
    }
  };

  const usageLabel = isPublic
    ? invitation.maxUses != null
      ? `${invitation.useCount} / ${invitation.maxUses} joined`
      : `${invitation.useCount} joined`
    : null;

  return (
    <div
      data-component="InvitationCard"
      className={cn(
        'rounded-2xl bg-surface-container-lowest transition-colors',
        isDimmed ? 'opacity-50' : 'hover:bg-surface-container-low/60',
      )}
    >
      <div className="flex items-center gap-3 p-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
          <span className="material-symbols-outlined text-lg text-primary">
            {isPublic ? 'link' : 'mail'}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <span className="text-sm font-label font-semibold text-on-surface truncate block">
            {invitation.email ?? 'Public link'}
          </span>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
            <span className="text-xs text-on-surface-variant">
              {formatRelativeDate(invitation.createdAtUtc)}
            </span>
            {usageLabel && (
              <span className={cn('text-xs font-medium', full ? 'text-error' : 'text-on-surface-variant')}>
                {usageLabel}
              </span>
            )}
            {invitation.expiresAtUtc && (
              <span className="text-xs text-on-surface-variant">
                Expires {formatExpirationDate(invitation.expiresAtUtc)}
              </span>
            )}
            {invitation.requiresApproval && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-tertiary">
                <span className="material-symbols-outlined text-xs">verified_user</span>
                Approval
              </span>
            )}
          </div>
        </div>

        <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0', style.bg, style.text)}>
          {full && isActive ? 'Full' : style.label}
        </span>

        {isActive && (
          <>
            {canShare && (
              <button
                type="button"
                onClick={handleShare}
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-container-highest cursor-pointer transition-colors shrink-0"
                title="Share invitation link"
              >
                <span className="material-symbols-outlined text-lg text-on-surface-variant">share</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyLink}
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-surface-container-highest cursor-pointer transition-colors shrink-0"
              title="Copy invitation link"
            >
              <span className="material-symbols-outlined text-lg text-on-surface-variant">content_copy</span>
            </button>

            <div className="relative shrink-0">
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
                      onRevoke(invitation.id);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-error hover:bg-error-container/30 cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-sm">link_off</span>
                    Revoke invitation
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {isPublic && invitation.useCount > 0 && (
          <span className="flex h-8 w-8 items-center justify-center shrink-0" title={`${invitation.useCount} accepted`}>
            <span className="material-symbols-outlined text-lg text-on-surface-variant">group</span>
          </span>
        )}
      </div>

      {isActive && isOfflineMode && (
        <div className="flex items-center gap-1.5 border-t border-outline-variant/15 px-4 py-2">
          <span className="material-symbols-outlined text-sm text-on-surface-variant/60">info</span>
          <span className="text-[11px] text-on-surface-variant/60">
            {mode === 'mock'
              ? 'Demo mode \u2014 links only work in this browser session'
              : 'Local mode \u2014 links only work in this browser'}
          </span>
        </div>
      )}
    </div>
  );
}
