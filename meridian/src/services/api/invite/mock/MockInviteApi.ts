import type { Invitation, AcceptResult, WorkspaceInvitationInfo } from '../../../../types/invitation.ts';
import type { IInviteApi, CreateMemberInvitationRequest, CreatePublicInvitationRequest } from '../types.ts';
import type { WorkspaceRole } from '../../../../types/member.ts';
import type { AcceptUser } from '../../shared/validation.ts';
import { encodeInviteLink } from '../../../../lib/invite-link.ts';
import {
  getInvitationsByWorkspace, getInvitationByCode, putInvitation,
  getWorkspaceById, getMembership, putMembership,
  resolveWorkspaceInvitationInfo,
  DEMO_USER_ID,
} from '../../mock/mock-store.ts';
import { assertAdmin, validateInvitationFromStore } from '../../shared/validation.ts';
import { ApiError } from '../../http.ts';

class MockInviteApi implements IInviteApi {
  private readonly workspaceId: string;
  private readonly tenantId: string;
  private readonly currentUserId: string;
  private readonly workspaceRole: WorkspaceRole;

  constructor(
    workspaceId: string,
    tenantId: string,
    currentUserId: string,
    workspaceRole: WorkspaceRole,
  ) {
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
    const ws = getWorkspaceById(this.workspaceId);
    if (!ws) throw new ApiError(404, 'Not Found', { message: `Workspace "${this.workspaceId}" not found` });

    const id = crypto.randomUUID();
    const code = await encodeInviteLink(this.tenantId, this.workspaceId, id, email, 'mock');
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

    putInvitation(invitation);
    return { ...invitation };
  }

  async createMemberInvitation(request: CreateMemberInvitationRequest): Promise<Invitation> {
    return this.create(request.email, request.description, request.expiresAtUtc, undefined, request.requiresApproval);
  }

  async createPublicInvitation(request: CreatePublicInvitationRequest): Promise<Invitation> {
    return this.create(undefined, request.description, request.expiresAtUtc, request.maxUses, request.requiresApproval);
  }

  async getInvitations(): Promise<Invitation[]> {
    return getInvitationsByWorkspace(this.workspaceId).map((inv) => ({ ...inv }));
  }

  async revokeInvitation(id: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    const invitations = getInvitationsByWorkspace(this.workspaceId);
    const inv = invitations.find((i) => i.id === id);
    if (inv) {
      inv.status = 'revoked';
      putInvitation(inv);
    }
  }

  async getInvitationByCode(code: string): Promise<WorkspaceInvitationInfo | null> {
    const inv = getInvitationByCode(code);
    return inv ? resolveWorkspaceInvitationInfo(inv) : null;
  }

  async acceptInvitation(code: string, acceptor: AcceptUser): Promise<AcceptResult> {
    const ws = getWorkspaceById(this.workspaceId);
    if (!ws) throw new ApiError(404, 'Not Found', { message: 'Workspace not found' });

    const inv = getInvitationsByWorkspace(this.workspaceId).find((i) => i.code === code);
    if (!inv) throw new ApiError(404, 'Not Found', { message: 'Invitation not found' });

    const existingMembership = getMembership(this.workspaceId, acceptor.userId);
    validateInvitationFromStore(inv, existingMembership, acceptor);

    inv.useCount += 1;
    if (inv.email) {
      inv.status = 'accepted';
      inv.acceptedBy = acceptor.userId;
      inv.acceptedAtUtc = new Date().toISOString();
    }
    putInvitation(inv);

    const isPending = inv.requiresApproval;
    putMembership({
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

export function createMockInviteApi(
  workspaceId: string,
  tenantId: string,
  currentUserId: string = DEMO_USER_ID,
  workspaceRole: WorkspaceRole = 'admin',
): IInviteApi {
  return new MockInviteApi(workspaceId, tenantId, currentUserId, workspaceRole);
}
