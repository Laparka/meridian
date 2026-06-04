import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

const RECORD_TYPE_ID = 'AvailabilityRecord';

/** Exact lookup for a single availability entry. */
export class AvailabilityRecordId implements IRecordId {
  tenantId: string;
  workspaceId: string;
  ownerId: string;
  recurrence: 'WEEKLY' | 'ONCE';
  dayOrDate: string;
  availabilityId: string;

  constructor(params: {
    tenantId: string;
    workspaceId: string;
    ownerId: string;
    recurrence: 'WEEKLY' | 'ONCE';
    dayOrDate: string;
    availabilityId: string;
  }) {
    this.tenantId = params.tenantId;
    this.workspaceId = params.workspaceId;
    this.ownerId = params.ownerId;
    this.recurrence = params.recurrence;
    this.dayOrDate = params.dayOrDate;
    this.availabilityId = params.availabilityId;
  }

  static fromDynamoKey(item: DynamoItem): AvailabilityRecordId {
    const pkParts = decomposeKey(item.PK);
    const skParts = decomposeKey(item.SK);
    return new AvailabilityRecordId({
      tenantId: pkParts[0],
      workspaceId: pkParts[2],
      ownerId: skParts[0],
      recurrence: skParts[1] as 'WEEKLY' | 'ONCE',
      dayOrDate: skParts[2],
      availabilityId: skParts[3],
    });
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'AvailabilityRecord', this.workspaceId];
  }

  getSortKeys(): string[] {
    return [this.ownerId, this.recurrence, this.dayOrDate, this.availabilityId];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return RECORD_TYPE_ID;
  }
}

/** Query variants for availability entries. */
export class AvailabilityQueryId implements IRecordId {
  private tenantId: string;
  private workspaceId: string;
  private op: SortKeyOperator;
  private sk: string[];
  private skEnd: string[] | undefined;

  private constructor(
    tenantId: string,
    workspaceId: string,
    op: SortKeyOperator,
    sk: string[],
    skEnd?: string[],
  ) {
    this.tenantId = tenantId;
    this.workspaceId = workspaceId;
    this.op = op;
    this.sk = sk;
    this.skEnd = skEnd;
  }

  /** All recurring (weekly) entries for a specific owner. */
  static weekly(tenantId: string, workspaceId: string, ownerId: string): AvailabilityQueryId {
    return new AvailabilityQueryId(
      tenantId, workspaceId, 'begins_with',
      [ownerId, 'WEEKLY'],
    );
  }

  /** Once-occurrence entries for a specific owner within a date range. */
  static onceRange(
    tenantId: string,
    workspaceId: string,
    ownerId: string,
    startDate: string,
    endDate: string,
  ): AvailabilityQueryId {
    return new AvailabilityQueryId(
      tenantId, workspaceId, 'between',
      [ownerId, 'ONCE', startDate],
      [ownerId, 'ONCE', endDate + '\xff'],
    );
  }

  /** All availability entries for a specific owner (any recurrence type). */
  static byOwner(tenantId: string, workspaceId: string, ownerId: string): AvailabilityQueryId {
    return new AvailabilityQueryId(
      tenantId, workspaceId, 'begins_with',
      [ownerId],
    );
  }

  /** All availability entries in the workspace (for heatmap computation). */
  static all(tenantId: string, workspaceId: string): AvailabilityQueryId {
    return new AvailabilityQueryId(
      tenantId, workspaceId, 'begins_with',
      [],
    );
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'AvailabilityRecord', this.workspaceId];
  }

  getSortKeys(): string[] {
    return this.sk;
  }

  getSortKeysEnd(): string[] {
    return this.skEnd!;
  }

  getOperator(): SortKeyOperator {
    return this.op;
  }

  getRecordTypeId(): string {
    return RECORD_TYPE_ID;
  }
}
