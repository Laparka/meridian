import type {
  IWorkspaceService,
  Workspace,
  CreateWorkspaceRequest,
  ListWorkspacesRequest,
  GetWorkspaceRequest,
  DeleteWorkspaceRequest,
} from './types';
import { get, batchGet, update, transactWrite, composeKey } from '../../shared/db';
import type { DynamoItem } from '../../shared/records/base';
import { NotFoundError } from '../../shared/errors';
import { toSlug } from '../../shared/slug';
import { verifyWorkspaceAccess } from '../../shared/workspace-access';
import { buildCreateMembershipItems } from '../../shared/transactions/membership';
import { WorkspaceRecordId } from '../../shared/records/workspace-record/record-id';
import { WorkspaceRecord } from '../../shared/records/workspace-record/record';
import { WorkspaceRecordMapper, WorkspaceUpdateBuilder } from '../../shared/records/workspace-record/mapper';
import { WorkspaceMemberRecord } from '../../shared/records/workspace-member/record';
import { UserProfileRecord } from '../../shared/records/user-profile/record';
import { UserProfileRecordId } from '../../shared/records/user-profile/record-id';

function tableName(): string {
  return process.env.TABLE_NAME!;
}

function toWorkspace(ws: WorkspaceRecord, memberCount: number): Workspace {
  return {
    id: ws.workspaceId,
    tenantId: ws.tenantId,
    slug: ws.slug,
    name: ws.name,
    description: ws.description,
    mode: 'prod',
    memberCount,
    createdAtUtc: ws.createdAtUtc,
    updatedAtUtc: ws.updatedAtUtc,
  };
}

export function resolveWorkspaceService(): IWorkspaceService {
  return {
    async createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace> {
      const now = new Date().toISOString();
      const workspaceId = crypto.randomUUID();
      const slug = toSlug(request.name);

      const profile = await get<UserProfileRecord>(
        new UserProfileRecordId(request.email, request.tenantId, request.userId),
      );

      const ws = new WorkspaceRecord({
        tenantId: request.tenantId,
        workspaceId,
        slug,
        name: request.name,
        description: request.description ?? null,
        status: 'active',
        createdAtUtc: now,
        updatedAtUtc: now,
      });

      const member = new WorkspaceMemberRecord({
        tenantId: request.tenantId,
        workspaceId,
        userId: request.userId,
        email: request.email,
        role: 'admin',
        status: 'active',
        joinedAtUtc: now,
        joinedVia: null,
        source: null,
        displayName: profile?.displayName ?? request.email,
        avatarUrl: profile?.avatarUrl ?? null,
        timezone: profile?.timezone ?? 'UTC',
        collaborationWindows: profile?.collaborationWindows ?? [],
      });

      const table = tableName();
      const wsItem = new WorkspaceRecordMapper().toDynamo(ws);

      await transactWrite([
        {
          Put: {
            TableName: table,
            Item: wsItem,
            ConditionExpression: 'attribute_not_exists(PK)',
          },
        },
        ...buildCreateMembershipItems(table, member),
      ]);

      return toWorkspace(ws, 1);
    },

    async listWorkspaces(request: ListWorkspacesRequest, email: string): Promise<Workspace[]> {
      const profile = await get<UserProfileRecord>(
        new UserProfileRecordId(email, request.tenantId, request.userId),
      );

      if (!profile || profile.availableWorkspaces.length === 0) return [];

      const pkPrefix = composeKey([request.tenantId, 'WorkspaceRecord']);
      const keys = profile.availableWorkspaces.map((ws) => ({
        PK: pkPrefix,
        SK: ws.id,
      }));

      const items = await batchGet(keys);
      const mapper = new WorkspaceRecordMapper();
      const wsMap = new Map<string, WorkspaceRecord>();
      for (const item of items) {
        const ws = mapper.fromDynamo(item as DynamoItem);
        if (ws.status !== 'deleted') {
          wsMap.set(ws.workspaceId, ws);
        }
      }

      return profile.availableWorkspaces
        .filter((s) => wsMap.has(s.id))
        .map((s) => {
          const ws = wsMap.get(s.id)!;
          return toWorkspace(ws, ws.memberCount);
        });
    },

    async getWorkspace(request: GetWorkspaceRequest): Promise<Workspace> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const ws = await get<WorkspaceRecord>(
        new WorkspaceRecordId(request.tenantId, request.workspaceId),
      );

      if (!ws || ws.status === 'deleted') {
        throw new NotFoundError(`Workspace ${request.workspaceId} not found`);
      }

      // memberCount is maintained by the MembershipCounter DynamoDB Streams
      // processor via atomic ADD operations on `record_data.memberCount`.
      // Eventually consistent (sub-second lag in practice).
      return toWorkspace(ws, ws.memberCount);
    },

    async deleteWorkspace(request: DeleteWorkspaceRequest): Promise<void> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId, 'admin');

      const attrs = new WorkspaceUpdateBuilder()
        .status('deleted')
        .updatedAtUtc(new Date().toISOString())
        .build();

      await update(
        new WorkspaceRecordId(request.tenantId, request.workspaceId),
        attrs,
        { conditionExpression: 'attribute_exists(PK)' },
      );
    },
  };
}
