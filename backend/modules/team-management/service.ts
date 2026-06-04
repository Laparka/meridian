import type {
  ITeamService,
  TeamMember,
  GetCurrentMemberRequest,
  UpdateMemberProfileRequest,
  ListMembersRequest,
  GetMemberRequest,
  DeleteMemberRequest,
  ApproveMemberRequest,
  RejectMemberRequest,
} from './types';
import { get, queryAll, update, transactWrite, ACTIVE_ONLY_FILTER } from '../../shared/db';
import { NotFoundError, ConflictError, ForbiddenError } from '../../shared/errors';
import { verifyWorkspaceAccess } from '../../shared/workspace-access';
import { buildStatusChangeItems } from '../../shared/transactions/membership';
import { WorkspaceMemberRecord } from '../../shared/records/workspace-member/record';
import { WorkspaceMemberRecordId, WorkspaceMemberQueryId } from '../../shared/records/workspace-member/record-id';
import { WorkspaceMemberUpdateBuilder } from '../../shared/records/workspace-member/mapper';

function tableName(): string {
  return process.env.TABLE_NAME!;
}

function memberToTeam(member: WorkspaceMemberRecord): TeamMember {
  return {
    id: member.userId,
    displayName: member.displayName,
    avatarUrl: member.avatarUrl,
    timezone: member.timezone,
    workspaceRole: member.role,
    membershipStatus: member.status as 'active' | 'pending',
    joinedAtUtc: member.joinedAtUtc,
    joinedVia: member.joinedVia,
    source: member.source,
    collaborationWindows: member.collaborationWindows,
  };
}

export function resolveTeamService(): ITeamService {
  return {
    async getCurrentMember(request: GetCurrentMemberRequest): Promise<TeamMember> {
      const member = await verifyWorkspaceAccess(
        request.tenantId,
        request.workspaceId,
        request.userId,
      );

      return memberToTeam(member);
    },

    async updateMemberProfile(request: UpdateMemberProfileRequest): Promise<void> {
      await verifyWorkspaceAccess(
        request.tenantId,
        request.workspaceId,
        request.userId,
      );

      const builder = new WorkspaceMemberUpdateBuilder();
      let hasChanges = false;

      if (request.timezone !== undefined) {
        builder.timezone(request.timezone);
        hasChanges = true;
      }

      if (request.collaborationWindows !== undefined) {
        builder.collaborationWindows(request.collaborationWindows);
        hasChanges = true;
      }

      if (hasChanges) {
        const memberId = new WorkspaceMemberRecordId(
          request.tenantId,
          request.workspaceId,
          request.userId,
        );
        await update(memberId, builder.build(), { conditionExpression: 'attribute_exists(PK)' });
      }
    },

    async listMembers(request: ListMembersRequest): Promise<TeamMember[]> {
      await verifyWorkspaceAccess(
        request.tenantId,
        request.workspaceId,
        request.userId,
      );

      const members = await queryAll<WorkspaceMemberRecord>(
        new WorkspaceMemberQueryId(request.tenantId, request.workspaceId),
        ACTIVE_ONLY_FILTER,
      );

      return members.map(memberToTeam);
    },

    async getMember(request: GetMemberRequest): Promise<TeamMember> {
      await verifyWorkspaceAccess(
        request.tenantId,
        request.workspaceId,
        request.userId,
      );

      const member = await get<WorkspaceMemberRecord>(
        new WorkspaceMemberRecordId(request.tenantId, request.workspaceId, request.targetUserId),
      );

      if (!member || member.status === 'deleted') {
        throw new NotFoundError(`Member ${request.targetUserId} not found`);
      }

      return memberToTeam(member);
    },

    async deleteMember(request: DeleteMemberRequest): Promise<void> {
      await verifyWorkspaceAccess(
        request.tenantId,
        request.workspaceId,
        request.userId,
        'admin',
      );

      if (request.targetUserId === request.userId) {
        throw new ForbiddenError('Cannot delete yourself from the workspace');
      }

      const target = await get<WorkspaceMemberRecord>(
        new WorkspaceMemberRecordId(request.tenantId, request.workspaceId, request.targetUserId),
      );

      if (!target || target.status === 'deleted') {
        throw new NotFoundError(`Member ${request.targetUserId} not found`);
      }

      await transactWrite(
        buildStatusChangeItems(
          tableName(),
          request.tenantId,
          request.workspaceId,
          request.targetUserId,
          'deleted',
        ),
      );
    },

    async approveMember(request: ApproveMemberRequest): Promise<void> {
      await verifyWorkspaceAccess(
        request.tenantId,
        request.workspaceId,
        request.userId,
        'admin',
      );

      const target = await get<WorkspaceMemberRecord>(
        new WorkspaceMemberRecordId(request.tenantId, request.workspaceId, request.targetUserId),
      );

      if (!target || target.status === 'deleted') {
        throw new NotFoundError(`Member ${request.targetUserId} not found`);
      }

      if (target.status === 'active') {
        throw new ConflictError(`Member ${request.targetUserId} is already active`);
      }

      await transactWrite(
        buildStatusChangeItems(
          tableName(),
          request.tenantId,
          request.workspaceId,
          request.targetUserId,
          'active',
        ),
      );
    },

    async rejectMember(request: RejectMemberRequest): Promise<void> {
      await verifyWorkspaceAccess(
        request.tenantId,
        request.workspaceId,
        request.userId,
        'admin',
      );

      const target = await get<WorkspaceMemberRecord>(
        new WorkspaceMemberRecordId(request.tenantId, request.workspaceId, request.targetUserId),
      );

      if (!target || target.status === 'deleted') {
        throw new NotFoundError(`Member ${request.targetUserId} not found`);
      }

      if (target.status !== 'pending') {
        throw new ConflictError(`Member ${request.targetUserId} is not pending approval`);
      }

      await transactWrite(
        buildStatusChangeItems(
          tableName(),
          request.tenantId,
          request.workspaceId,
          request.targetUserId,
          'deleted',
        ),
      );
    },
  };
}
