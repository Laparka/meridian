import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

export class TenantRecordId implements IRecordId {
  tenantId: string;

  constructor(tenantId: string) {
    this.tenantId = tenantId;
  }

  static fromDynamoKey(item: DynamoItem): TenantRecordId {
    const skParts = decomposeKey(item.SK);
    return new TenantRecordId(skParts[0]);
  }

  getPartitionKeys(): string[] {
    return ['TenantRecord'];
  }

  getSortKeys(): string[] {
    return [this.tenantId];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return 'TenantRecord';
  }
}

/** Query all tenants. */
export class TenantQueryId implements IRecordId {
  getPartitionKeys(): string[] {
    return ['TenantRecord'];
  }

  getSortKeys(): string[] {
    return [];
  }

  getOperator(): SortKeyOperator {
    return 'begins_with';
  }

  getRecordTypeId(): string {
    return 'TenantRecord';
  }
}
