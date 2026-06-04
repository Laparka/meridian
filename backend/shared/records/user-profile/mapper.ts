import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey, requireField } from '../base';
import type { IUpdateBuilder } from '../update-builder';
import { UserProfileRecordId } from './record-id';
import type { MinuteRange, UserSubscription, ProfileWorkspaceSummary } from './record';
import { UserProfileRecord } from './record';

export class UserProfileRecordMapper implements IRecordMapper<UserProfileRecord> {
  toDynamo(record: UserProfileRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      owner_id: record.email.toLowerCase(),
      record_data: {
        displayName: record.displayName,
        avatarUrl: record.avatarUrl,
        timezone: record.timezone,
        collaborationWindows: record.collaborationWindows,
        subscription: record.subscription,
        availableWorkspaces: record.availableWorkspaces,
        status: record.status,
        createdAtUtc: record.createdAtUtc,
        updatedAtUtc: record.updatedAtUtc,
      },
    };
  }

  fromDynamo(item: DynamoItem): UserProfileRecord {
    const id = UserProfileRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new UserProfileRecord({
      tenantId: id.tenantId,
      userId: id.userId,
      email: id.email,
      displayName: data.displayName as string,
      avatarUrl: (data.avatarUrl as string | null) ?? null,
      timezone: data.timezone as string,
      collaborationWindows: requireField<MinuteRange[]>(data.collaborationWindows, 'UserProfileRecord', 'collaborationWindows'),
      subscription: data.subscription as UserSubscription,
      availableWorkspaces: requireField<ProfileWorkspaceSummary[]>(data.availableWorkspaces, 'UserProfileRecord', 'availableWorkspaces'),
      status: requireField<'active' | 'deleted'>(data.status, 'UserProfileRecord', 'status'),
      createdAtUtc: data.createdAtUtc as string,
      updatedAtUtc: data.updatedAtUtc as string,
    });
  }
}

export class UserProfileUpdateBuilder implements IUpdateBuilder {
  private attrs: Record<string, unknown> = {};

  timezone(value: string): this {
    this.attrs.timezone = value;
    return this;
  }

  collaborationWindows(value: MinuteRange[]): this {
    this.attrs.collaborationWindows = value;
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

  availableWorkspaces(value: ProfileWorkspaceSummary[]): this {
    this.attrs.availableWorkspaces = value;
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
