import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey, requireField } from '../base';
import type { IUpdateBuilder } from '../update-builder';
import { AvailabilityRecordId } from './record-id';
import { AvailabilityRecord } from './record';

export class AvailabilityRecordMapper implements IRecordMapper<AvailabilityRecord> {
  toDynamo(record: AvailabilityRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      record_data: {
        startMinute: record.startMinute,
        endMinute: record.endMinute,
        timezone: record.timezone,
        label: record.label,
        color: record.color,
        status: record.status,
        createdAtUtc: record.createdAtUtc,
        updatedAtUtc: record.updatedAtUtc,
      },
    };
  }

  fromDynamo(item: DynamoItem): AvailabilityRecord {
    const id = AvailabilityRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new AvailabilityRecord({
      tenantId: id.tenantId,
      workspaceId: id.workspaceId,
      ownerId: id.ownerId,
      recurrence: id.recurrence,
      dayOrDate: id.dayOrDate,
      availabilityId: id.availabilityId,
      startMinute: data.startMinute as number,
      endMinute: data.endMinute as number,
      timezone: data.timezone as string,
      label: (data.label as string | null) ?? null,
      color: (data.color as string | null) ?? null,
      status: requireField<'active' | 'deleted'>(data.status, 'AvailabilityRecord', 'status'),
      createdAtUtc: data.createdAtUtc as string,
      updatedAtUtc: data.updatedAtUtc as string,
    });
  }
}

export class AvailabilityUpdateBuilder implements IUpdateBuilder {
  private attrs: Record<string, unknown> = {};

  startMinute(value: number): this {
    this.attrs.startMinute = value;
    return this;
  }

  endMinute(value: number): this {
    this.attrs.endMinute = value;
    return this;
  }

  timezone(value: string): this {
    this.attrs.timezone = value;
    return this;
  }

  label(value: string | null): this {
    this.attrs.label = value;
    return this;
  }

  color(value: string | null): this {
    this.attrs.color = value;
    return this;
  }

  status(value: 'active' | 'deleted'): this {
    this.attrs.status = value;
    return this;
  }

  updatedAtUtc(value: string): this {
    this.attrs.updatedAtUtc = value;
    return this;
  }

  build(): Record<string, unknown> {
    return { ...this.attrs };
  }
}
