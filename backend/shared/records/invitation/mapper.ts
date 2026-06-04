import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey } from '../base';
import type { IUpdateBuilder } from '../update-builder';
import { InvitationRecordId } from './record-id';
import { InvitationRecord } from './record';

export class InvitationRecordMapper implements IRecordMapper<InvitationRecord> {
  toDynamo(record: InvitationRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      record_data: {
        code: record.code,
        email: record.email,
        status: record.status,
        description: record.description,
        expiresAtUtc: record.expiresAtUtc,
        maxUses: record.maxUses,
        useCount: record.useCount,
        requiresApproval: record.requiresApproval,
        createdBy: record.createdBy,
        createdAtUtc: record.createdAtUtc,
        acceptedBy: record.acceptedBy,
        acceptedAtUtc: record.acceptedAtUtc,
      },
    };
  }

  fromDynamo(item: DynamoItem): InvitationRecord {
    const id = InvitationRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new InvitationRecord({
      tenantId: id.tenantId,
      workspaceId: id.workspaceId,
      invitationId: id.invitationId,
      code: data.code as string,
      email: (data.email as string | null) ?? null,
      status: data.status as 'active' | 'accepted' | 'revoked' | 'expired',
      description: (data.description as string | null) ?? null,
      expiresAtUtc: (data.expiresAtUtc as string | null) ?? null,
      maxUses: (data.maxUses as number | null) ?? null,
      useCount: data.useCount as number,
      requiresApproval: data.requiresApproval as boolean,
      createdBy: data.createdBy as string,
      createdAtUtc: data.createdAtUtc as string,
      acceptedBy: (data.acceptedBy as string | null) ?? null,
      acceptedAtUtc: (data.acceptedAtUtc as string | null) ?? null,
    });
  }
}

export class InvitationUpdateBuilder implements IUpdateBuilder {
  private attrs: Record<string, unknown> = {};

  status(value: 'active' | 'accepted' | 'revoked' | 'expired'): this {
    this.attrs.status = value;
    return this;
  }

  useCount(value: number): this {
    this.attrs.useCount = value;
    return this;
  }

  acceptedBy(value: string | null): this {
    this.attrs.acceptedBy = value;
    return this;
  }

  acceptedAtUtc(value: string | null): this {
    this.attrs.acceptedAtUtc = value;
    return this;
  }

  build(): Record<string, unknown> {
    return { ...this.attrs };
  }
}
