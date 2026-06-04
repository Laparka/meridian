import type { Invitation, AcceptResult, WorkspaceInvitationInfo } from '../../../types/invitation.ts';
import type { AcceptUser } from '../shared/validation.ts';

export interface CreateMemberInvitationRequest {
  email: string;
  description?: string;
  expiresAtUtc?: string;
  requiresApproval: boolean;
}

export interface CreatePublicInvitationRequest {
  description?: string;
  expiresAtUtc?: string;
  maxUses?: number;
  requiresApproval: boolean;
}

export interface IInviteApi {
  createMemberInvitation(request: CreateMemberInvitationRequest): Promise<Invitation>;
  createPublicInvitation(request: CreatePublicInvitationRequest): Promise<Invitation>;
  getInvitations(): Promise<Invitation[]>;
  revokeInvitation(id: string): Promise<void>;
  getInvitationByCode(code: string): Promise<WorkspaceInvitationInfo | null>;
  acceptInvitation(code: string, acceptor: AcceptUser): Promise<AcceptResult>;
  declineInvitation(code: string): Promise<void>;
}
