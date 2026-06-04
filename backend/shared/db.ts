import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
  UpdateCommand,
  QueryCommand,
  BatchGetCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { IRecordId, IRecord, DynamoItem, PagedResult } from './records/base';
import { composeKey, exactSortKey } from './records/base';
import { mapperRegistry } from './records/mapper-registry';

export interface QueryFilter {
  filterExpression: string;
  expressionAttributeNames?: Record<string, string>;
  expressionAttributeValues?: Record<string, unknown>;
}

export const ACTIVE_ONLY_FILTER: QueryFilter = {
  filterExpression: 'record_data.#status <> :deletedStatus',
  expressionAttributeNames: { '#status': 'status' },
  expressionAttributeValues: { ':deletedStatus': 'deleted' },
};

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client, {
  marshallOptions: { removeUndefinedValues: true },
});

function tableName(): string {
  return process.env.TABLE_NAME!;
}

function buildPK(recordId: IRecordId): string {
  return composeKey(recordId.getPartitionKeys());
}

function buildKeyCondition(
  recordId: IRecordId,
  sortKeyAttr: string = 'SK',
): {
  keyCondition: string;
  exprValues: Record<string, unknown>;
} {
  const operator = recordId.getOperator();
  const sk = recordId.getSortKeys();
  const pk = buildPK(recordId);
  const exprValues: Record<string, unknown> = { ':pk': pk };

  let keyCondition: string;
  switch (operator) {
    case 'eq': {
      keyCondition = `PK = :pk AND ${sortKeyAttr} = :sk`;
      exprValues[':sk'] = composeKey(sk);
      break;
    }
    case 'begins_with': {
      if (sk.length === 0) {
        keyCondition = 'PK = :pk';
      } else {
        keyCondition = `PK = :pk AND begins_with(${sortKeyAttr}, :sk)`;
        exprValues[':sk'] = composeKey(sk) + '#';
      }
      break;
    }
    case 'between': {
      keyCondition = `PK = :pk AND ${sortKeyAttr} BETWEEN :skLo AND :skHi`;
      exprValues[':skLo'] = composeKey(sk);
      exprValues[':skHi'] = composeKey(recordId.getSortKeysEnd!());
      break;
    }
  }

  return { keyCondition, exprValues };
}

export async function get<TRecord>(recordId: IRecordId): Promise<TRecord | null> {
  const result = await docClient.send(
    new GetCommand({
      TableName: tableName(),
      Key: { PK: buildPK(recordId), SK: exactSortKey(recordId) },
      ReturnConsumedCapacity: 'TOTAL',
    }),
  );

  if (!result.Item) return null;

  const mapper = mapperRegistry.resolve<TRecord>(recordId.getRecordTypeId());
  return mapper.fromDynamo(result.Item as DynamoItem);
}

export interface PutOptions {
  conditionExpression?: string;
}

export async function put<TRecordId extends IRecordId>(
  record: IRecord<TRecordId>,
  options?: PutOptions,
): Promise<void> {
  const recordId = record.getRecordId();
  const mapper = mapperRegistry.resolve(recordId.getRecordTypeId());
  const item = mapper.toDynamo(record);

  await docClient.send(
    new PutCommand({
      TableName: tableName(),
      Item: item,
      ConditionExpression: options?.conditionExpression,
      ReturnConsumedCapacity: 'TOTAL',
    }),
  );
}

export async function del(recordId: IRecordId): Promise<void> {
  await docClient.send(
    new DeleteCommand({
      TableName: tableName(),
      Key: { PK: buildPK(recordId), SK: exactSortKey(recordId) },
      ReturnConsumedCapacity: 'TOTAL',
    }),
  );
}

export async function queryAll<TRecord>(
  recordId: IRecordId,
  filter?: QueryFilter,
  indexName?: string,
): Promise<TRecord[]> {
  const sortKeyAttr = indexName ? 'owner_id' : 'SK';
  const { keyCondition, exprValues } = buildKeyCondition(recordId, sortKeyAttr);
  const mapper = mapperRegistry.resolve<TRecord>(recordId.getRecordTypeId());
  const items: TRecord[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  const mergedValues = filter?.expressionAttributeValues
    ? { ...exprValues, ...filter.expressionAttributeValues }
    : exprValues;

  do {
    const result = await docClient.send(
      new QueryCommand({
        TableName: tableName(),
        IndexName: indexName,
        KeyConditionExpression: keyCondition,
        ExpressionAttributeValues: mergedValues,
        ExpressionAttributeNames: filter?.expressionAttributeNames,
        FilterExpression: filter?.filterExpression,
        ExclusiveStartKey: exclusiveStartKey,
        ReturnConsumedCapacity: 'TOTAL',
      }),
    );
    if (result.Items) {
      for (const item of result.Items) {
        items.push(mapper.fromDynamo(item as DynamoItem));
      }
    }
    exclusiveStartKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (exclusiveStartKey);

  return items;
}

export async function queryPaged<TRecord>(
  recordId: IRecordId,
  pageSize: number,
  startKey?: Record<string, unknown>,
  filter?: QueryFilter,
  indexName?: string,
): Promise<PagedResult<TRecord>> {
  const sortKeyAttr = indexName ? 'owner_id' : 'SK';
  const { keyCondition, exprValues } = buildKeyCondition(recordId, sortKeyAttr);
  const mapper = mapperRegistry.resolve<TRecord>(recordId.getRecordTypeId());

  const mergedValues = filter?.expressionAttributeValues
    ? { ...exprValues, ...filter.expressionAttributeValues }
    : exprValues;

  const result = await docClient.send(
    new QueryCommand({
      TableName: tableName(),
      IndexName: indexName,
      KeyConditionExpression: keyCondition,
      ExpressionAttributeValues: mergedValues,
      ExpressionAttributeNames: filter?.expressionAttributeNames,
      FilterExpression: filter?.filterExpression,
      Limit: pageSize,
      ExclusiveStartKey: startKey,
      ReturnConsumedCapacity: 'TOTAL',
    }),
  );

  const items: TRecord[] = [];
  if (result.Items) {
    for (const item of result.Items) {
      items.push(mapper.fromDynamo(item as DynamoItem));
    }
  }

  return {
    items,
    lastEvaluatedKey: result.LastEvaluatedKey as Record<string, unknown> | undefined,
  };
}

export interface UpdateOptions {
  conditionExpression?: string;
  conditionNames?: Record<string, string>;
  conditionValues?: Record<string, unknown>;
}

export async function update(
  recordId: IRecordId,
  attributes: Record<string, unknown>,
  options?: UpdateOptions,
): Promise<void> {
  const updateParts: string[] = [];
  const exprNames: Record<string, string> = {};
  const exprValues: Record<string, unknown> = {};

  let i = 0;
  for (const [field, value] of Object.entries(attributes)) {
    const fieldAlias = `#f${i}`;
    const valueAlias = `:v${i}`;
    updateParts.push(`record_data.${fieldAlias} = ${valueAlias}`);
    exprNames[fieldAlias] = field;
    exprValues[valueAlias] = value;
    i++;
  }

  const mergedNames = options?.conditionNames
    ? { ...exprNames, ...options.conditionNames }
    : exprNames;
  const mergedValues = options?.conditionValues
    ? { ...exprValues, ...options.conditionValues }
    : exprValues;

  await docClient.send(
    new UpdateCommand({
      TableName: tableName(),
      Key: { PK: buildPK(recordId), SK: exactSortKey(recordId) },
      UpdateExpression: `SET ${updateParts.join(', ')}`,
      ExpressionAttributeNames: mergedNames,
      ExpressionAttributeValues: mergedValues,
      ConditionExpression: options?.conditionExpression,
      ReturnConsumedCapacity: 'TOTAL',
    }),
  );
}

export async function transactWrite(
  items: NonNullable<TransactWriteCommandInput['TransactItems']>,
): Promise<void> {
  await docClient.send(
    new TransactWriteCommand({
      TransactItems: items,
      ReturnConsumedCapacity: 'TOTAL',
    }),
  );
}

export async function batchGet(
  keys: { PK: string; SK: string }[],
): Promise<DynamoItem[]> {
  if (keys.length === 0) return [];

  const table = tableName();
  const items: DynamoItem[] = [];
  let unprocessed = keys.map((k) => ({ PK: k.PK, SK: k.SK }));

  while (unprocessed.length > 0) {
    const batch = unprocessed.slice(0, 100);
    unprocessed = unprocessed.slice(100);

    const result = await docClient.send(
      new BatchGetCommand({
        RequestItems: {
          [table]: { Keys: batch },
        },
        ReturnConsumedCapacity: 'TOTAL',
      }),
    );

    if (result.Responses?.[table]) {
      items.push(...(result.Responses[table] as DynamoItem[]));
    }

    const retryKeys = result.UnprocessedKeys?.[table]?.Keys;
    if (retryKeys && retryKeys.length > 0) {
      unprocessed.push(...(retryKeys as { PK: string; SK: string }[]));
    }
  }

  return items;
}

export { composeKey, decomposeKey } from './records/base';
