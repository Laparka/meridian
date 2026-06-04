/**
 * MembershipCounter — DynamoDB Stream Processor
 *
 * Maintains `record_data.memberCount` on `WorkspaceRecord` by tracking
 * `WorkspaceMemberRecord` status transitions. Only `active` members are counted.
 *
 * LOOP SAFETY: This processor writes to `WorkspaceRecord`
 * (PK = `{tenantId}#WorkspaceRecord`). The `isMemberRecord()` guard only
 * passes records whose PK contains `#WorkspaceMemberRecord#`, so writes
 * to WorkspaceRecord will never be re-processed by this handler.
 */
import type {
  DynamoDBStreamEvent,
  DynamoDBRecord,
  AttributeValue as StreamAttributeValue,
} from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { UpdateCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE_NAME = process.env.TABLE_NAME!;

function attr(val: StreamAttributeValue | undefined): string | undefined {
  return val?.S;
}

function isMemberRecord(image: Record<string, StreamAttributeValue> | undefined): boolean {
  if (!image) return false;
  const pk = attr(image['PK']);
  return pk?.includes('#WorkspaceMemberRecord#') ?? false;
}

function isActive(image: Record<string, StreamAttributeValue> | undefined): boolean {
  const status = image?.['record_data']?.M?.['status']?.S;
  return status === 'active';
}

function extractWorkspaceKey(image: Record<string, StreamAttributeValue>): { tenantId: string; workspaceId: string } | undefined {
  const pk = attr(image['PK']);
  if (!pk) return undefined;
  const parts = pk.split('#');
  return { tenantId: parts[0], workspaceId: parts[2] };
}

async function adjustMemberCount(tenantId: string, workspaceId: string, delta: number): Promise<void> {
  await client.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: { PK: `${tenantId}#WorkspaceRecord`, SK: workspaceId },
    UpdateExpression: 'ADD record_data.#mc :delta',
    ExpressionAttributeNames: { '#mc': 'memberCount' },
    ExpressionAttributeValues: { ':delta': delta },
  }));
}

async function processRecord(record: DynamoDBRecord): Promise<void> {
  const newImage = record.dynamodb?.NewImage;
  const oldImage = record.dynamodb?.OldImage;

  if (record.eventName === 'INSERT') {
    if (!isMemberRecord(newImage) || !isActive(newImage)) return;
    const key = extractWorkspaceKey(newImage!);
    if (key) await adjustMemberCount(key.tenantId, key.workspaceId, 1);
    return;
  }

  if (record.eventName === 'REMOVE') {
    if (!isMemberRecord(oldImage) || !isActive(oldImage)) return;
    const key = extractWorkspaceKey(oldImage!);
    if (key) await adjustMemberCount(key.tenantId, key.workspaceId, -1);
    return;
  }

  if (record.eventName === 'MODIFY') {
    if (!isMemberRecord(newImage)) return;
    const wasActive = isActive(oldImage);
    const nowActive = isActive(newImage);
    if (wasActive === nowActive) return;

    const key = extractWorkspaceKey(newImage!);
    if (!key) return;
    await adjustMemberCount(key.tenantId, key.workspaceId, nowActive ? 1 : -1);
  }
}

export async function handler(event: DynamoDBStreamEvent): Promise<void> {
  await Promise.all(event.Records.map(processRecord));
}
