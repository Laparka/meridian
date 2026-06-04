export type InvitationStatus = 'active' | 'accepted' | 'revoked' | 'expired';

export interface Invitation {
  id: string;
  workspaceId: string;
  tenantId: string;
  email?: string;
  description?: string;
  code: string;
  status: InvitationStatus;
  createdBy: string;
  createdAtUtc: string;
  expiresAtUtc?: string;
  acceptedBy?: string;
  acceptedAtUtc?: string;
  maxUses?: number;
  useCount: number;
  requiresApproval: boolean;
}

/**
 * Derived read model for the public invitation page.
 * Built by joining Invitation + Workspace + User at the API layer.
 */
export interface WorkspaceInvitationInfo {
  workspaceName: string;
  workspaceDescription?: string;
  inviterName: string;
  description?: string;
  status: InvitationStatus;
  email?: string;
  expiresAtUtc?: string;
  maxUses?: number;
  requiresApproval: boolean;
}

export interface AcceptResult {
  workspaceId: string;
  slug: string;
  status: 'joined' | 'pending_approval';
}
