import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { composeKey, exactSortKey } from '../records/base';
import { mapperRegistry } from '../records/mapper-registry';
import { WorkspaceMemberRecord } from '../records/workspace-member/record';
import { WorkspaceMemberRecordId } from '../records/workspace-member/record-id';

type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

function toDynamoItem(record: { getRecordId(): { getRecordTypeId(): string } }): Record<string, unknown> {
  const id = record.getRecordId();
  const mapper = mapperRegistry.resolve(id.getRecordTypeId());
  return (mapper as { toDynamo(r: unknown): Record<string, unknown> }).toDynamo(record);
}

export function buildCreateMembershipItems(
  table: string,
  member: WorkspaceMemberRecord,
): TransactItem[] {
  return [
    {
      Put: {
        TableName: table,
        Item: toDynamoItem(member),
        ConditionExpression: 'attribute_not_exists(PK)',
      },
    },
  ];
}

export function buildStatusChangeItems(
  table: string,
  tenantId: string,
  workspaceId: string,
  userId: string,
  newStatus: 'active' | 'pending' | 'deleted',
): TransactItem[] {
  const memberRecordId = new WorkspaceMemberRecordId(tenantId, workspaceId, userId);

  return [
    {
      Update: {
        TableName: table,
        Key: {
          PK: composeKey(memberRecordId.getPartitionKeys()),
          SK: exactSortKey(memberRecordId),
        },
        UpdateExpression: 'SET record_data.#status = :newStatus',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':newStatus': newStatus },
        ConditionExpression: 'attribute_exists(PK)',
      },
    },
  ];
}
