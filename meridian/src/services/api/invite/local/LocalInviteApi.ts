import type { Invitation, AcceptResult, WorkspaceInvitationInfo } from '../../../../types/invitation.ts';
import type { IInviteApi, CreateMemberInvitationRequest, CreatePublicInvitationRequest } from '../types.ts';
import type { WorkspaceRole } from '../../../../types/member.ts';
import type { AcceptUser } from '../../shared/validation.ts';
import type { LocalStore } from '../../local/local-store.ts';
import { getLocalStore } from '../../local/local-store.ts';
import { assertAdmin, validateInvitationFromStore } from '../../shared/validation.ts';
import { encodeInviteLink } from '../../../../lib/invite-link.ts';
import { ApiError } from '../../http.ts';

class LocalInviteApi implements IInviteApi {
  private readonly store: LocalStore;
  private readonly workspaceId: string;
  private readonly tenantId: string;
  private readonly currentUserId: string;
  private readonly workspaceRole: WorkspaceRole;

  constructor(
    userId: string,
    workspaceId: string,
    tenantId: string,
    currentUserId: string,
    workspaceRole: WorkspaceRole,
  ) {
    this.store = getLocalStore(userId);
    this.workspaceId = workspaceId;
    this.tenantId = tenantId;
    this.currentUserId = currentUserId;
    this.workspaceRole = workspaceRole;
  }

  private async create(
    email: string | undefined,
    description: string | undefined,
    expiresAtUtc: string | undefined,
    maxUses: number | undefined,
    requiresApproval: boolean,
  ): Promise<Invitation> {
    assertAdmin(this.workspaceRole);
    const ws = this.store.getWorkspaceById(this.workspaceId);
    if (!ws) throw new ApiError(404, 'Not Found', { message: `Workspace "${this.workspaceId}" not found` });

    const id = crypto.randomUUID();
    const code = await encodeInviteLink(this.tenantId, this.workspaceId, id, email, 'local');
    const invitation: Invitation = {
      id,
      workspaceId: this.workspaceId,
      tenantId: this.tenantId,
      email,
      description,
      code,
      status: 'active',
      createdBy: this.currentUserId,
      createdAtUtc: new Date().toISOString(),
      expiresAtUtc,
      maxUses,
      useCount: 0,
      requiresApproval,
    };

    this.store.putInvitation(invitation);
    return { ...invitation };
  }

  async createMemberInvitation(request: CreateMemberInvitationRequest): Promise<Invitation> {
    return this.create(request.email, request.description, request.expiresAtUtc, undefined, request.requiresApproval);
  }

  async createPublicInvitation(request: CreatePublicInvitationRequest): Promise<Invitation> {
    return this.create(undefined, request.description, request.expiresAtUtc, request.maxUses, request.requiresApproval);
  }

  async getInvitations(): Promise<Invitation[]> {
    return this.store.getInvitationsByWorkspace(this.workspaceId).map((inv) => ({ ...inv }));
  }

  async revokeInvitation(id: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    const invitations = this.store.getInvitationsByWorkspace(this.workspaceId);
    const inv = invitations.find((i) => i.id === id);
    if (inv) {
      inv.status = 'revoked';
      this.store.putInvitation(inv);
    }
  }

  async getInvitationByCode(code: string): Promise<WorkspaceInvitationInfo | null> {
    const inv = this.store.getInvitationByCode(code);
    return inv ? this.store.resolveWorkspaceInvitationInfo(inv) : null;
  }

  async acceptInvitation(code: string, acceptor: AcceptUser): Promise<AcceptResult> {
    const ws = this.store.getWorkspaceById(this.workspaceId);
    if (!ws) throw new ApiError(404, 'Not Found', { message: 'Workspace not found' });

    const inv = this.store.getInvitationsByWorkspace(this.workspaceId).find((i) => i.code === code);
    if (!inv) throw new ApiError(404, 'Not Found', { message: 'Invitation not found' });

    const existingMembership = this.store.getMembership(this.workspaceId, acceptor.userId);
    validateInvitationFromStore(inv, existingMembership, acceptor);

    inv.useCount += 1;
    if (inv.email) {
      inv.status = 'accepted';
      inv.acceptedBy = acceptor.userId;
      inv.acceptedAtUtc = new Date().toISOString();
    }
    this.store.putInvitation(inv);

    const isPending = inv.requiresApproval;
    this.store.putMembership({
      userId: acceptor.userId,
      workspaceId: this.workspaceId,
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

  async declineInvitation(_code: string): Promise<void> {
    // No-op
  }
}

export function createLocalInviteApi(
  userId: string,
  workspaceId: string,
  tenantId: string,
  currentUserId: string,
  workspaceRole: WorkspaceRole = 'admin',
): IInviteApi {
  return new LocalInviteApi(userId, workspaceId, tenantId, currentUserId, workspaceRole);
}
