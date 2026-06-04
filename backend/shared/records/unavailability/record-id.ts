import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

const RECORD_TYPE_ID = 'UnavailabilityRecord';

function pad4(n: number): string {
  return String(n).padStart(4, '0');
}

/** Exact lookup for a single unavailability slot. */
export class UnavailabilityRecordId implements IRecordId {
  tenantId: string;
  workspaceId: string;
  ownerId: string;
  date: string;
  startMinute: number;
  endMinute: number;

  constructor(params: {
    tenantId: string;
    workspaceId: string;
    ownerId: string;
    date: string;
    startMinute: number;
    endMinute: number;
  }) {
    this.tenantId = params.tenantId;
    this.workspaceId = params.workspaceId;
    this.ownerId = params.ownerId;
    this.date = params.date;
    this.startMinute = params.startMinute;
    this.endMinute = params.endMinute;
  }

  static fromDynamoKey(item: DynamoItem): UnavailabilityRecordId {
    const pkParts = decomposeKey(item.PK);
    const skParts = decomposeKey(item.SK);
    return new UnavailabilityRecordId({
      tenantId: pkParts[0],
      workspaceId: pkParts[2],
      ownerId: pkParts[3],
      date: skParts[0],
      startMinute: parseInt(skParts[1], 10),
      endMinute: parseInt(skParts[2], 10),
    });
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'UnavailabilityRecord', this.workspaceId, this.ownerId];
  }

  getSortKeys(): string[] {
    return [this.date, pad4(this.startMinute), pad4(this.endMinute)];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return RECORD_TYPE_ID;
  }
}

/** Query unavailability slots for an owner within a week range. */
export class UnavailabilityQueryId implements IRecordId {
  private tenantId: string;
  private workspaceId: string;
  private ownerId: string;
  private weekStart: string;
  private weekEnd: string;

  constructor(
    tenantId: string,
    workspaceId: string,
    ownerId: string,
    weekStart: string,
    weekEnd: string,
  ) {
    this.tenantId = tenantId;
    this.workspaceId = workspaceId;
    this.ownerId = ownerId;
    this.weekStart = weekStart;
    this.weekEnd = weekEnd;
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'UnavailabilityRecord', this.workspaceId, this.ownerId];
  }

  getSortKeys(): string[] {
    return [this.weekStart];
  }

  getSortKeysEnd(): string[] {
    return [this.weekEnd + '\xff'];
  }

  getOperator(): SortKeyOperator {
    return 'between';
  }

  getRecordTypeId(): string {
    return RECORD_TYPE_ID;
  }
}
