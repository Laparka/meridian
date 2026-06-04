import type { IRecord } from '../base';
import { InvitationRecordId } from './record-id';

export class InvitationRecord implements IRecord<InvitationRecordId> {
  tenantId: string;
  workspaceId: string;
  invitationId: string;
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

  constructor(params: {
    tenantId: string;
    workspaceId: string;
    invitationId: string;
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
  }) {
    this.tenantId = params.tenantId;
    this.workspaceId = params.workspaceId;
    this.invitationId = params.invitationId;
    this.code = params.code;
    this.email = params.email;
    this.status = params.status;
    this.description = params.description;
    this.expiresAtUtc = params.expiresAtUtc;
    this.maxUses = params.maxUses;
    this.useCount = params.useCount;
    this.requiresApproval = params.requiresApproval;
    this.createdBy = params.createdBy;
    this.createdAtUtc = params.createdAtUtc;
    this.acceptedBy = params.acceptedBy;
    this.acceptedAtUtc = params.acceptedAtUtc;
  }

  getRecordId(): InvitationRecordId {
    return new InvitationRecordId(this.tenantId, this.workspaceId, this.invitationId);
  }
}
