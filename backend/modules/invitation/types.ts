export interface InvitationResponse {
  id: string;
  workspaceId: string;
  tenantId: string;
  code: string;
  email: string | null;
  status: 'active' | 'accepted' | 'revoked' | 'expired';
  description: string | null;
  expiresAtUtc: string | null;
  maxUses: number | null;
  useCount: number;
  requiresApproval: boolean;
  createdBy: string;
  createdAtUtc: string;
  acceptedBy: string | null;
  acceptedAtUtc: string | null;
}

export interface WorkspaceInvitationInfo {
  workspaceName: string;
  workspaceDescription: string | null;
  inviterName: string;
  status: 'active' | 'accepted' | 'revoked' | 'expired';
  description: string | null;
  email: string | null;
  expiresAtUtc: string | null;
  maxUses: number | null;
  requiresApproval: boolean;
}

export interface AcceptResult {
  workspaceId: string;
  slug: string;
  status: 'joined' | 'pending_approval';
}

export interface CreateMemberInvitationRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  email: string;
  description?: string;
  expiresAtUtc?: string;
  requiresApproval: boolean;
}

export interface CreatePublicInvitationRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  description?: string;
  expiresAtUtc?: string;
  maxUses?: number;
  requiresApproval: boolean;
}

export interface ListInvitationsRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
}

export interface RevokeInvitationRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  invitationId: string;
}

export interface GetInvitationInfoRequest {
  code: string;
}

export interface AcceptInvitationRequest {
  tenantId: string;
  userId: string;
  email: string;
  code: string;
}

export interface DeclineInvitationRequest {
  code: string;
}

export interface IInvitationService {
  createMemberInvitation(request: CreateMemberInvitationRequest): Promise<InvitationResponse>;
  createPublicInvitation(request: CreatePublicInvitationRequest): Promise<InvitationResponse>;
  listInvitations(request: ListInvitationsRequest): Promise<InvitationResponse[]>;
  revokeInvitation(request: RevokeInvitationRequest): Promise<void>;
  getInvitationInfo(request: GetInvitationInfoRequest): Promise<WorkspaceInvitationInfo>;
  acceptInvitation(request: AcceptInvitationRequest): Promise<AcceptResult>;
  declineInvitation(request: DeclineInvitationRequest): Promise<void>;
}
