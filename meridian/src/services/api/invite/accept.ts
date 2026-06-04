import type { ApiMode } from '../../../types/auth.ts';
import type { AcceptResult } from '../../../types/invitation.ts';
import { InviteAcceptError, validateInvitationFromStore } from '../shared/validation.ts';
import type { AcceptUser } from '../shared/validation.ts';
import { createHttpClient } from '../resolve.ts';
import { ApiError } from '../http.ts';

export { InviteAcceptError } from '../shared/validation.ts';
export type { AcceptUser } from '../shared/validation.ts';

async function acceptMock(code: string, user: AcceptUser): Promise<AcceptResult> {
  const {
    getInvitationByCode, getWorkspaceById, getMembership, putMembership, putInvitation,
  } = await import('../mock/mock-store.ts');

  const inv = getInvitationByCode(code);
  if (!inv) throw new InviteAcceptError('Invitation not found.', 'not_found');

  const ws = getWorkspaceById(inv.workspaceId);
  if (!ws) throw new InviteAcceptError('Invitation not found.', 'not_found');

  const existingMembership = getMembership(inv.workspaceId, user.userId);
  validateInvitationFromStore(inv, existingMembership, user);

  inv.useCount += 1;
  if (inv.email) {
    inv.status = 'accepted';
    inv.acceptedBy = user.userId;
    inv.acceptedAtUtc = new Date().toISOString();
  }
  putInvitation(inv);

  const isPending = inv.requiresApproval;
  putMembership({
    userId: user.userId,
    workspaceId: inv.workspaceId,
    role: 'member',
    status: isPending ? 'pending' : 'active',
    joinedAtUtc: new Date().toISOString(),
    joinedVia: inv.id,
  });

  return {
    workspaceId: inv.workspaceId,
    slug: ws.slug,
    status: isPending ? 'pending_approval' : 'joined',
  };
}

async function acceptLocal(code: string, user: AcceptUser): Promise<AcceptResult> {
  const { getLocalStore } = await import('../local/local-store.ts');
  const store = getLocalStore(user.userId);

  const inv = store.getInvitationByCode(code);
  if (!inv) throw new InviteAcceptError('Invitation not found.', 'not_found');

  const ws = store.getWorkspaceById(inv.workspaceId);
  if (!ws) throw new InviteAcceptError('Invitation not found.', 'not_found');

  const existingMembership = store.getMembership(inv.workspaceId, user.userId);
  validateInvitationFromStore(inv, existingMembership, user);

  inv.useCount += 1;
  if (inv.email) {
    inv.status = 'accepted';
    inv.acceptedBy = user.userId;
    inv.acceptedAtUtc = new Date().toISOString();
  }
  store.putInvitation(inv);

  const isPending = inv.requiresApproval;
  store.putMembership({
    userId: user.userId,
    workspaceId: inv.workspaceId,
    role: 'member',
    status: isPending ? 'pending' : 'active',
    joinedAtUtc: new Date().toISOString(),
    joinedVia: inv.id,
  });

  return {
    workspaceId: inv.workspaceId,
    slug: ws.slug,
    status: isPending ? 'pending_approval' : 'joined',
  };
}

async function acceptProd(code: string, _user: AcceptUser): Promise<AcceptResult> {
  const http = createHttpClient();
  try {
    return await http.post<AcceptResult>(`/api/invitations/${encodeURIComponent(code)}/accept`, {});
  } catch (err) {
    if (err instanceof ApiError) {
      const body = err.body as Record<string, unknown> | undefined;
      const errorToReason: Record<string, string> = {
        INVITATION_REVOKED: 'revoked',
        INVITATION_EXPIRED: 'expired',
        INVITATION_FULL: 'full',
        ALREADY_MEMBER: 'already_member',
        NOT_FOUND: 'not_found',
      };
      const reason = (errorToReason[body?.error as string] ?? 'not_found') as InviteAcceptError['reason'];
      const ACCEPT_ERROR_MESSAGES: Record<string, string> = {
        not_found: 'Invitation not found.',
        expired: 'This invitation has expired.',
        full: 'This invitation link has reached its usage limit.',
        already_member: 'You are already a member of this workspace.',
        revoked: 'This invitation has been revoked.',
      };
      const msg = ACCEPT_ERROR_MESSAGES[reason] ?? `Accept failed (${err.status}).`;
      throw new InviteAcceptError(msg, reason);
    }
    throw err;
  }
}

export async function acceptInvitationPublic(
  code: string,
  mode: ApiMode,
  user: AcceptUser,
): Promise<AcceptResult> {
  if (mode === 'mock') return acceptMock(code, user);
  if (mode === 'local') return acceptLocal(code, user);
  return acceptProd(code, user);
}

export async function declineInvitationPublic(
  _code: string,
  _mode: ApiMode,
): Promise<void> {
  // No-op
}
