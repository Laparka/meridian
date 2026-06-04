import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

/** Exact lookup for a specific workspace member. */
export class WorkspaceMemberRecordId implements IRecordId {
  tenantId: string;
  workspaceId: string;
  userId: string;

  constructor(tenantId: string, workspaceId: string, userId: string) {
    this.tenantId = tenantId;
    this.workspaceId = workspaceId;
    this.userId = userId;
  }

  static fromDynamoKey(item: DynamoItem): WorkspaceMemberRecordId {
    const pkParts = decomposeKey(item.PK);
    return new WorkspaceMemberRecordId(pkParts[0], pkParts[2], item.SK);
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'WorkspaceMemberRecord', this.workspaceId];
  }

  getSortKeys(): string[] {
    return [this.userId];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return 'WorkspaceMemberRecord';
  }
}

/** Query all members of a workspace. */
export class WorkspaceMemberQueryId implements IRecordId {
  tenantId: string;
  workspaceId: string;

  constructor(tenantId: string, workspaceId: string) {
    this.tenantId = tenantId;
    this.workspaceId = workspaceId;
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'WorkspaceMemberRecord', this.workspaceId];
  }

  getSortKeys(): string[] {
    return [];
  }

  getOperator(): SortKeyOperator {
    return 'begins_with';
  }

  getRecordTypeId(): string {
    return 'WorkspaceMemberRecord';
  }
}
