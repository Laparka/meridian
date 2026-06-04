import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey, requireField } from '../base';
import type { IUpdateBuilder } from '../update-builder';
import type { MinuteRange } from '../user-profile/record';
import { WorkspaceMemberRecordId } from './record-id';
import { WorkspaceMemberRecord } from './record';

export class WorkspaceMemberRecordMapper implements IRecordMapper<WorkspaceMemberRecord> {
  toDynamo(record: WorkspaceMemberRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      record_data: {
        email: record.email,
        role: record.role,
        status: record.status,
        joinedAtUtc: record.joinedAtUtc,
        joinedVia: record.joinedVia,
        source: record.source,
        displayName: record.displayName,
        avatarUrl: record.avatarUrl,
        timezone: record.timezone,
        collaborationWindows: record.collaborationWindows,
      },
    };
  }

  fromDynamo(item: DynamoItem): WorkspaceMemberRecord {
    const id = WorkspaceMemberRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new WorkspaceMemberRecord({
      tenantId: id.tenantId,
      workspaceId: id.workspaceId,
      userId: id.userId,
      email: requireField<string>(data.email, 'WorkspaceMemberRecord', 'email'),
      role: data.role as 'admin' | 'member',
      status: data.status as 'active' | 'pending' | 'deleted',
      joinedAtUtc: (data.joinedAtUtc as string | null) ?? null,
      joinedVia: (data.joinedVia as string | null) ?? null,
      source: (data.source as 'imported' | null) ?? null,
      displayName: requireField<string>(data.displayName, 'WorkspaceMemberRecord', 'displayName'),
      avatarUrl: (data.avatarUrl as string | null) ?? null,
      timezone: requireField<string>(data.timezone, 'WorkspaceMemberRecord', 'timezone'),
      collaborationWindows: requireField<MinuteRange[]>(data.collaborationWindows, 'WorkspaceMemberRecord', 'collaborationWindows'),
    });
  }
}

export class WorkspaceMemberUpdateBuilder implements IUpdateBuilder {
  private attrs: Record<string, unknown> = {};

  status(value: 'active' | 'pending' | 'deleted'): this {
    this.attrs.status = value;
    return this;
  }

  displayName(value: string): this {
    this.attrs.displayName = value;
    return this;
  }

  avatarUrl(value: string | null): this {
    this.attrs.avatarUrl = value;
    return this;
  }

  timezone(value: string): this {
    this.attrs.timezone = value;
    return this;
  }

  collaborationWindows(value: MinuteRange[]): this {
    this.attrs.collaborationWindows = value;
    return this;
  }

  build(): Record<string, unknown> {
    return { ...this.attrs };
  }
}
