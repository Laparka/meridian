import type { Invitation } from '../../../types/invitation.ts';
import type { Membership, WorkspaceRole } from '../../../types/membership.ts';
import { ApiError } from '../http.ts';

export function assertAdmin(role: WorkspaceRole): void {
  if (role !== 'admin') {
    throw new ApiError(403, 'Forbidden', { message: 'Admin role required' });
  }
}

export class InviteAcceptError extends Error {
  readonly reason: 'not_found' | 'expired' | 'full' | 'already_member' | 'revoked' | 'email_mismatch';

  constructor(
    message: string,
    reason: 'not_found' | 'expired' | 'full' | 'already_member' | 'revoked' | 'email_mismatch',
  ) {
    super(message);
    this.name = 'InviteAcceptError';
    this.reason = reason;
  }
}

export interface AcceptUser {
  userId: string;
  displayName: string;
  email?: string;
}

/**
 * Validate an invitation using isolated store data.
 * Takes the invitation and the existing membership (if any) instead of a WorkspaceData blob.
 */
export function validateInvitationFromStore(
  inv: Invitation,
  existingMembership: Membership | null,
  user: AcceptUser,
): void {
  if (inv.status !== 'active') {
    throw new InviteAcceptError(
      inv.status === 'revoked'
        ? 'This invitation has been revoked.'
        : 'This invitation is no longer active.',
      inv.status === 'revoked' ? 'revoked' : 'expired',
    );
  }

  if (inv.expiresAtUtc && new Date(inv.expiresAtUtc) < new Date()) {
    throw new InviteAcceptError('This invitation has expired.', 'expired');
  }

  if (inv.maxUses !== undefined && inv.useCount >= inv.maxUses) {
    throw new InviteAcceptError('This invitation link has reached its usage limit.', 'full');
  }

  if (inv.email) {
    if (!user.email || user.email.toLowerCase() !== inv.email.toLowerCase()) {
      throw new InviteAcceptError('This invitation was sent to a different email address.', 'email_mismatch');
    }
  }

  if (existingMembership && existingMembership.status === 'active') {
    throw new InviteAcceptError('You are already a member of this workspace.', 'already_member');
  }
}
