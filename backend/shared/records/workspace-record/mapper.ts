import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey } from '../base';
import type { IUpdateBuilder } from '../update-builder';
import { WorkspaceRecordId } from './record-id';
import { WorkspaceRecord } from './record';

export class WorkspaceRecordMapper implements IRecordMapper<WorkspaceRecord> {
  toDynamo(record: WorkspaceRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      record_data: {
        slug: record.slug,
        name: record.name,
        description: record.description,
        status: record.status,
        createdAtUtc: record.createdAtUtc,
        updatedAtUtc: record.updatedAtUtc,
      },
    };
  }

  fromDynamo(item: DynamoItem): WorkspaceRecord {
    const id = WorkspaceRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new WorkspaceRecord({
      tenantId: id.tenantId,
      workspaceId: id.workspaceId,
      slug: data.slug as string,
      name: data.name as string,
      description: (data.description as string | null) ?? null,
      status: data.status as 'active' | 'deleted',
      memberCount: typeof data.memberCount === 'number' ? data.memberCount : 0,
      createdAtUtc: data.createdAtUtc as string,
      updatedAtUtc: data.updatedAtUtc as string,
    });
  }
}

export class WorkspaceUpdateBuilder implements IUpdateBuilder {
  private attrs: Record<string, unknown> = {};

  status(value: 'active' | 'deleted'): this {
    this.attrs.status = value;
    return this;
  }

  name(value: string): this {
    this.attrs.name = value;
    return this;
  }

  description(value: string | null): this {
    this.attrs.description = value;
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
