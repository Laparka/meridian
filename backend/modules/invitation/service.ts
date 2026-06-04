import type {
  IInvitationService,
  InvitationResponse,
  WorkspaceInvitationInfo,
  AcceptResult,
  CreateMemberInvitationRequest,
  CreatePublicInvitationRequest,
  ListInvitationsRequest,
  RevokeInvitationRequest,
  GetInvitationInfoRequest,
  AcceptInvitationRequest,
  DeclineInvitationRequest,
} from './types';
import { encodeInvitationCode, decodeInvitationCode } from './code';
import { generateHmac, verifyHmac } from './hmac';
import { get, put, queryAll, transactWrite, update } from '../../shared/db';
import { ForbiddenError, NotFoundError, ConflictError } from '../../shared/errors';
import { verifyWorkspaceAccess } from '../../shared/workspace-access';
import { InvitationRecord } from '../../shared/records/invitation/record';
import { InvitationRecordId, InvitationQueryId } from '../../shared/records/invitation/record-id';
import { InvitationUpdateBuilder } from '../../shared/records/invitation/mapper';
import { WorkspaceMemberRecord } from '../../shared/records/workspace-member/record';
import { WorkspaceMemberRecordId } from '../../shared/records/workspace-member/record-id';
import { WorkspaceRecord } from '../../shared/records/workspace-record/record';
import { WorkspaceRecordId } from '../../shared/records/workspace-record/record-id';
import { UserProfileRecord } from '../../shared/records/user-profile/record';
import { UserProfileRecordId } from '../../shared/records/user-profile/record-id';
import { buildAcceptInvitationItems } from '../../shared/transactions/accept-invitation';

function tableName(): string {
  return process.env.TABLE_NAME!;
}

function toResponse(record: InvitationRecord): InvitationResponse {
  return {
    id: record.invitationId,
    workspaceId: record.workspaceId,
    tenantId: record.tenantId,
    code: record.code,
    email: record.email,
    status: record.status,
    description: record.description,
    expiresAtUtc: record.expiresAtUtc,
    maxUses: record.maxUses,
    useCount: record.useCount,
    requiresApproval: record.requiresApproval,
    createdBy: record.createdBy,
    createdAtUtc: record.createdAtUtc,
    acceptedBy: record.acceptedBy,
    acceptedAtUtc: record.acceptedAtUtc,
  };
}

function isExpired(invitation: InvitationRecord): boolean {
  if (!invitation.expiresAtUtc) return false;
  return new Date(invitation.expiresAtUtc) <= new Date();
}

function isAtCapacity(invitation: InvitationRecord): boolean {
  if (invitation.maxUses === null) return false;
  return invitation.useCount >= invitation.maxUses;
}

export function resolveInvitationService(): IInvitationService {
  return {
    async createMemberInvitation(request: CreateMemberInvitationRequest): Promise<InvitationResponse> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId, 'admin');

      const now = new Date().toISOString();
      const invitationId = crypto.randomUUID();
      const signature = await generateHmac(request.tenantId, request.workspaceId, invitationId);
      const code = encodeInvitationCode(request.tenantId, request.workspaceId, invitationId, signature);

      const record = new InvitationRecord({
        tenantId: request.tenantId,
        workspaceId: request.workspaceId,
        invitationId,
        code,
        email: request.email.toLowerCase(),
        status: 'active',
        description: request.description ?? null,
        expiresAtUtc: request.expiresAtUtc ?? null,
        maxUses: null,
        useCount: 0,
        requiresApproval: request.requiresApproval,
        createdBy: request.userId,
        createdAtUtc: now,
        acceptedBy: null,
        acceptedAtUtc: null,
      });

      await put(record, { conditionExpression: 'attribute_not_exists(PK)' });
      return toResponse(record);
    },

    async createPublicInvitation(request: CreatePublicInvitationRequest): Promise<InvitationResponse> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId, 'admin');

      const now = new Date().toISOString();
      const invitationId = crypto.randomUUID();
      const signature = await generateHmac(request.tenantId, request.workspaceId, invitationId);
      const code = encodeInvitationCode(request.tenantId, request.workspaceId, invitationId, signature);

      const record = new InvitationRecord({
        tenantId: request.tenantId,
        workspaceId: request.workspaceId,
        invitationId,
        code,
        email: null,
        status: 'active',
        description: request.description ?? null,
        expiresAtUtc: request.expiresAtUtc ?? null,
        maxUses: request.maxUses ?? null,
        useCount: 0,
        requiresApproval: request.requiresApproval,
        createdBy: request.userId,
        createdAtUtc: now,
        acceptedBy: null,
        acceptedAtUtc: null,
      });

      await put(record, { conditionExpression: 'attribute_not_exists(PK)' });
      return toResponse(record);
    },

    async listInvitations(request: ListInvitationsRequest): Promise<InvitationResponse[]> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId, 'admin');

      const records = await queryAll<InvitationRecord>(
        new InvitationQueryId(request.tenantId, request.workspaceId),
      );

      return records.map(toResponse);
    },

    async revokeInvitation(request: RevokeInvitationRequest): Promise<void> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId, 'admin');

      const record = await get<InvitationRecord>(
        new InvitationRecordId(request.tenantId, request.workspaceId, request.invitationId),
      );

      if (!record) {
        throw new NotFoundError(`Invitation ${request.invitationId} not found`);
      }

      const attrs = new InvitationUpdateBuilder()
        .status('revoked')
        .build();

      await update(
        new InvitationRecordId(request.tenantId, request.workspaceId, request.invitationId),
        attrs,
        {
          conditionExpression: 'record_data.#s = :active',
          conditionNames: { '#s': 'status' },
          conditionValues: { ':active': 'active' },
        },
      );
    },

    async getInvitationInfo(request: GetInvitationInfoRequest): Promise<WorkspaceInvitationInfo> {
      const decoded = decodeInvitationCode(request.code);

      if (!(await verifyHmac(decoded.tenantId, decoded.workspaceId, decoded.invitationId, decoded.signature))) {
        throw new ForbiddenError('Invalid invitation code');
      }

      const invitation = await get<InvitationRecord>(
        new InvitationRecordId(decoded.tenantId, decoded.workspaceId, decoded.invitationId),
      );

      if (!invitation) {
        throw new NotFoundError('Invitation not found');
      }

      if (invitation.status !== 'active') {
        throw new NotFoundError('Invitation is no longer active');
      }

      if (isExpired(invitation)) {
        throw new NotFoundError('Invitation has expired');
      }

      if (isAtCapacity(invitation)) {
        throw new NotFoundError('Invitation has reached its usage limit');
      }

      const [workspace, inviterMember] = await Promise.all([
        get<WorkspaceRecord>(new WorkspaceRecordId(decoded.tenantId, decoded.workspaceId)),
        get<WorkspaceMemberRecord>(new WorkspaceMemberRecordId(decoded.tenantId, decoded.workspaceId, invitation.createdBy)),
      ]);

      if (!workspace || workspace.status === 'deleted') {
        throw new NotFoundError('Workspace not found');
      }

      const inviterName = inviterMember?.displayName ?? 'Unknown';

      return {
        workspaceName: workspace.name,
        workspaceDescription: workspace.description,
        inviterName,
        status: invitation.status,
        description: invitation.description,
        email: invitation.email,
        expiresAtUtc: invitation.expiresAtUtc,
        maxUses: invitation.maxUses,
        requiresApproval: invitation.requiresApproval,
      };
    },

    async acceptInvitation(request: AcceptInvitationRequest): Promise<AcceptResult> {
      const decoded = decodeInvitationCode(request.code);

      if (!(await verifyHmac(decoded.tenantId, decoded.workspaceId, decoded.invitationId, decoded.signature))) {
        throw new ForbiddenError('Invalid invitation code');
      }

      const invitation = await get<InvitationRecord>(
        new InvitationRecordId(decoded.tenantId, decoded.workspaceId, decoded.invitationId),
      );

      if (!invitation) {
        throw new NotFoundError('Invitation not found');
      }

      if (invitation.status !== 'active') {
        throw new ForbiddenError('Invitation is no longer active', 'INVITATION_REVOKED');
      }

      if (isExpired(invitation)) {
        throw new ForbiddenError('Invitation has expired', 'INVITATION_EXPIRED');
      }

      if (isAtCapacity(invitation)) {
        throw new ForbiddenError('Invitation has reached its usage limit', 'INVITATION_FULL');
      }

      if (invitation.email && invitation.email !== request.email.toLowerCase()) {
        throw new ForbiddenError('This invitation was sent to a different email address', 'FORBIDDEN');
      }

      const [existingMember, workspace, profile] = await Promise.all([
        get<WorkspaceMemberRecord>(new WorkspaceMemberRecordId(decoded.tenantId, decoded.workspaceId, request.userId)),
        get<WorkspaceRecord>(new WorkspaceRecordId(decoded.tenantId, decoded.workspaceId)),
        get<UserProfileRecord>(new UserProfileRecordId(request.email, decoded.tenantId, request.userId)),
      ]);

      if (existingMember && existingMember.status !== 'deleted') {
        throw new ConflictError('You are already a member of this workspace', 'ALREADY_MEMBER');
      }

      if (!workspace || workspace.status === 'deleted') {
        throw new NotFoundError('Workspace not found');
      }

      const now = new Date().toISOString();
      const memberStatus = invitation.requiresApproval ? 'pending' as const : 'active' as const;

      const member = new WorkspaceMemberRecord({
        tenantId: decoded.tenantId,
        workspaceId: decoded.workspaceId,
        userId: request.userId,
        email: request.email,
        role: 'member',
        status: memberStatus,
        joinedAtUtc: now,
        joinedVia: invitation.invitationId,
        source: null,
        displayName: profile?.displayName ?? request.email,
        avatarUrl: profile?.avatarUrl ?? null,
        timezone: profile?.timezone ?? 'UTC',
        collaborationWindows: profile?.collaborationWindows ?? [],
      });

      const isEmailInvitation = invitation.email !== null;

      const items = buildAcceptInvitationItems({
        table: tableName(),
        invitationRecordId: new InvitationRecordId(decoded.tenantId, decoded.workspaceId, decoded.invitationId),
        invitationUpdate: {
          useCount: invitation.useCount + 1,
          acceptedBy: isEmailInvitation ? request.userId : null,
          acceptedAtUtc: isEmailInvitation ? now : null,
          ...(isEmailInvitation ? { status: 'accepted' as const } : {}),
        },
        member,
      });

      try {
        await transactWrite(items);
      } catch (err: unknown) {
        if (
          err instanceof Error &&
          err.name === 'TransactionCanceledException' &&
          err.message.includes('ConditionalCheckFailed')
        ) {
          throw new ConflictError('You are already a member of this workspace');
        }
        throw err;
      }

      return {
        workspaceId: decoded.workspaceId,
        slug: workspace.slug,
        status: invitation.requiresApproval ? 'pending_approval' : 'joined',
      };
    },

    async declineInvitation(_request: DeclineInvitationRequest): Promise<void> {
      // No-op by design. The admin is not notified of a decline.
    },
  };
}
