import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { composeKey, exactSortKey } from '../records/base';
import { mapperRegistry } from '../records/mapper-registry';
import { InvitationRecordId } from '../records/invitation/record-id';
import { WorkspaceMemberRecord } from '../records/workspace-member/record';

type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

function toDynamoItem(record: { getRecordId(): { getRecordTypeId(): string } }): Record<string, unknown> {
  const id = record.getRecordId();
  const mapper = mapperRegistry.resolve(id.getRecordTypeId());
  return (mapper as { toDynamo(r: unknown): Record<string, unknown> }).toDynamo(record);
}

export interface AcceptInvitationTransactionParams {
  table: string;
  invitationRecordId: InvitationRecordId;
  invitationUpdate: {
    useCount: number;
    acceptedBy: string | null;
    acceptedAtUtc: string | null;
    status?: 'accepted';
  };
  member: WorkspaceMemberRecord;
}

export function buildAcceptInvitationItems(
  params: AcceptInvitationTransactionParams,
): TransactItem[] {
  const { table, invitationRecordId, invitationUpdate, member } = params;

  const updateParts: string[] = [
    'record_data.#useCount = :useCount',
    'record_data.#acceptedBy = :acceptedBy',
    'record_data.#acceptedAtUtc = :acceptedAtUtc',
  ];
  const exprNames: Record<string, string> = {
    '#useCount': 'useCount',
    '#acceptedBy': 'acceptedBy',
    '#acceptedAtUtc': 'acceptedAtUtc',
  };
  const exprValues: Record<string, unknown> = {
    ':useCount': invitationUpdate.useCount,
    ':acceptedBy': invitationUpdate.acceptedBy,
    ':acceptedAtUtc': invitationUpdate.acceptedAtUtc,
  };

  if (invitationUpdate.status) {
    updateParts.push('record_data.#status = :status');
    exprNames['#status'] = 'status';
    exprValues[':status'] = invitationUpdate.status;
  }

  const memberItem = toDynamoItem(member);

  return [
    {
      Update: {
        TableName: table,
        Key: {
          PK: composeKey(invitationRecordId.getPartitionKeys()),
          SK: exactSortKey(invitationRecordId),
        },
        UpdateExpression: `SET ${updateParts.join(', ')}`,
        ExpressionAttributeNames: exprNames,
        ExpressionAttributeValues: exprValues,
        ConditionExpression: 'attribute_exists(PK)',
      },
    },
    {
      Put: {
        TableName: table,
        Item: memberItem,
        ConditionExpression: 'attribute_not_exists(PK)',
      },
    },
  ];
}
