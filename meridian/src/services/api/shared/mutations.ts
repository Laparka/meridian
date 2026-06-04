import type { Invitation } from '../../../types/invitation.ts';
import type { Membership, MembershipStatus, WorkspaceRole } from '../../../types/membership.ts';

export interface NewMemberParams {
  userId: string;
  displayName: string;
  workspaceId: string;
  role: WorkspaceRole;
  status: MembershipStatus;
  joinedVia?: string;
  source?: 'imported';
  timezone?: string;
}

/**
 * Build a Membership record from params.
 * The caller is responsible for persisting it via putMembership().
 */
export function buildMembership(params: NewMemberParams): Membership {
  return {
    userId: params.userId,
    workspaceId: params.workspaceId,
    role: params.role,
    status: params.status,
    joinedAtUtc: new Date().toISOString(),
    joinedVia: params.joinedVia,
    source: params.source,
  };
}

/**
 * Update invitation fields after acceptance.
 * The caller is responsible for persisting it via putInvitation().
 */
export function recordInvitationAccept(
  inv: Invitation,
  userId: string,
): void {
  inv.useCount += 1;

  if (inv.email) {
    inv.status = 'accepted';
    inv.acceptedBy = userId;
    inv.acceptedAtUtc = new Date().toISOString();
  }
}
