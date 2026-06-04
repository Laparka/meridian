import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

export class UserProfileRecordId implements IRecordId {
  email: string;
  tenantId: string;
  userId: string;

  constructor(email: string, tenantId: string, userId: string) {
    this.email = email.toLowerCase();
    this.tenantId = tenantId;
    this.userId = userId;
  }

  static fromDynamoKey(item: DynamoItem): UserProfileRecordId {
    const pkParts = decomposeKey(item.PK);
    const skParts = decomposeKey(item.SK);
    return new UserProfileRecordId(pkParts[1], skParts[0], skParts[1]);
  }

  getPartitionKeys(): string[] {
    return ['UserProfileRecord', this.email];
  }

  getSortKeys(): string[] {
    return [this.tenantId, this.userId];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return 'UserProfileRecord';
  }
}

export class UserProfileQueryId implements IRecordId {
  email: string;

  constructor(email: string) {
    this.email = email.toLowerCase();
  }

  getPartitionKeys(): string[] {
    return ['UserProfileRecord', this.email];
  }

  getSortKeys(): string[] {
    return [];
  }

  getOperator(): SortKeyOperator {
    return 'begins_with';
  }

  getRecordTypeId(): string {
    return 'UserProfileRecord';
  }
}
