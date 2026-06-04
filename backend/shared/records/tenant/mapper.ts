import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey, requireField } from '../base';
import type { UserPlan } from '../../plan';
import { TenantRecordId } from './record-id';
import { TenantRecord } from './record';

export class TenantRecordMapper implements IRecordMapper<TenantRecord> {
  toDynamo(record: TenantRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      record_data: {
        name: record.name,
        plan: record.plan,
        status: record.status,
        createdAtUtc: record.createdAtUtc,
        updatedAtUtc: record.updatedAtUtc,
      },
    };
  }

  fromDynamo(item: DynamoItem): TenantRecord {
    const id = TenantRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new TenantRecord({
      tenantId: id.tenantId,
      name: data.name as string,
      plan: requireField<UserPlan>(data.plan, 'TenantRecord', 'plan'),
      status: requireField<'active' | 'deleted'>(data.status, 'TenantRecord', 'status'),
      createdAtUtc: data.createdAtUtc as string,
      updatedAtUtc: data.updatedAtUtc as string,
    });
  }
}
