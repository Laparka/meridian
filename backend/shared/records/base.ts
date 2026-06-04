export type SortKeyOperator = 'eq' | 'begins_with' | 'between';

export interface IRecordId {
  getPartitionKeys(): string[];
  getSortKeys(): string[];
  getSortKeysEnd?(): string[];
  getOperator(): SortKeyOperator;
  getRecordTypeId(): string;
}

export interface IRecord<TRecordId extends IRecordId> {
  getRecordId(): TRecordId;
}

export type DynamoItem = {
  PK: string;
  SK: string;
  record_data: Record<string, unknown>;
  owner_id?: string;
};

export interface IRecordMapper<TRecord> {
  toDynamo(record: TRecord): DynamoItem;
  fromDynamo(item: DynamoItem): TRecord;
}

export type PagedResult<TRecord> = {
  items: TRecord[];
  lastEvaluatedKey?: Record<string, unknown>;
};

export function composeKey(segments: string[]): string {
  return segments.join('#');
}

/** Compose the SK string from an IRecordId that must use the eq operator. */
export function exactSortKey(id: IRecordId): string {
  if (id.getOperator() !== 'eq') {
    throw new Error(`Expected eq operator, got ${id.getOperator()}`);
  }
  return composeKey(id.getSortKeys());
}

export function decomposeKey(key: string): string[] {
  return key.split('#');
}

export function requireField<T>(value: unknown, recordType: string, fieldName: string): T {
  if (value === undefined || value === null) {
    throw new Error(`[${recordType}] required field '${fieldName}' is missing`);
  }
  return value as T;
}
