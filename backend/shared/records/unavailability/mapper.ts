import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey, requireField } from '../base';
import { UnavailabilityRecordId } from './record-id';
import { UnavailabilityRecord } from './record';

export class UnavailabilityRecordMapper implements IRecordMapper<UnavailabilityRecord> {
  toDynamo(record: UnavailabilityRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      record_data: {
        slotType: record.slotType,
        title: record.title,
        participantCount: record.participantCount,
        acceptedCount: record.acceptedCount,
        status: record.status,
      },
    };
  }

  fromDynamo(item: DynamoItem): UnavailabilityRecord {
    const id = UnavailabilityRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new UnavailabilityRecord({
      tenantId: id.tenantId,
      workspaceId: id.workspaceId,
      ownerId: id.ownerId,
      date: id.date,
      startMinute: id.startMinute,
      endMinute: id.endMinute,
      slotType: data.slotType as 'meeting' | 'deleted-occurrence',
      title: (data.title as string | null) ?? null,
      participantCount: (data.participantCount as number | null) ?? null,
      acceptedCount: (data.acceptedCount as number | null) ?? null,
      status: requireField<'active' | 'deleted'>(data.status, 'UnavailabilityRecord', 'status'),
    });
  }
}
