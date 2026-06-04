import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

export class WorkspaceRecordId implements IRecordId {
  tenantId: string;
  workspaceId: string;

  constructor(tenantId: string, workspaceId: string) {
    this.tenantId = tenantId;
    this.workspaceId = workspaceId;
  }

  static fromDynamoKey(item: DynamoItem): WorkspaceRecordId {
    const pkParts = decomposeKey(item.PK);
    return new WorkspaceRecordId(pkParts[0], item.SK);
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'WorkspaceRecord'];
  }

  getSortKeys(): string[] {
    return [this.workspaceId];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return 'WorkspaceRecord';
  }
}

/** Query all workspaces in a tenant. */
export class WorkspaceQueryId implements IRecordId {
  tenantId: string;

  constructor(tenantId: string) {
    this.tenantId = tenantId;
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'WorkspaceRecord'];
  }

  getSortKeys(): string[] {
    return [];
  }

  getOperator(): SortKeyOperator {
    return 'begins_with';
  }

  getRecordTypeId(): string {
    return 'WorkspaceRecord';
  }
}
