import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

const RECORD_TYPE_ID = 'InvitationRecord';

/** Exact lookup for a specific invitation. */
export class InvitationRecordId implements IRecordId {
  tenantId: string;
  workspaceId: string;
  invitationId: string;

  constructor(tenantId: string, workspaceId: string, invitationId: string) {
    this.tenantId = tenantId;
    this.workspaceId = workspaceId;
    this.invitationId = invitationId;
  }

  static fromDynamoKey(item: DynamoItem): InvitationRecordId {
    const pkParts = decomposeKey(item.PK);
    return new InvitationRecordId(pkParts[0], pkParts[2], item.SK);
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'InvitationRecord', this.workspaceId];
  }

  getSortKeys(): string[] {
    return [this.invitationId];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return RECORD_TYPE_ID;
  }
}

/** Query all invitations for a workspace. */
export class InvitationQueryId implements IRecordId {
  tenantId: string;
  workspaceId: string;

  constructor(tenantId: string, workspaceId: string) {
    this.tenantId = tenantId;
    this.workspaceId = workspaceId;
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'InvitationRecord', this.workspaceId];
  }

  getSortKeys(): string[] {
    return [];
  }

  getOperator(): SortKeyOperator {
    return 'begins_with';
  }

  getRecordTypeId(): string {
    return RECORD_TYPE_ID;
  }
}
