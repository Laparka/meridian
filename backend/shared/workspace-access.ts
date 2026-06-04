import { get } from './db';
import { ForbiddenError } from './errors';
import { WorkspaceMemberRecordId } from './records/workspace-member/record-id';
import { WorkspaceMemberRecord } from './records/workspace-member/record';

export async function verifyWorkspaceAccess(
  tenantId: string,
  workspaceId: string,
  userId: string,
  requiredRole?: 'admin',
): Promise<WorkspaceMemberRecord> {
  const member = await get<WorkspaceMemberRecord>(
    new WorkspaceMemberRecordId(tenantId, workspaceId, userId),
  );

  if (!member || member.status !== 'active') {
    throw new ForbiddenError('You do not have access to this workspace');
  }

  if (requiredRole === 'admin' && member.role !== 'admin') {
    throw new ForbiddenError('Admin access required');
  }

  return member;
}
