/**
 * MemberProfileSync — DynamoDB Stream Processor
 *
 * Maintains `UserProfileRecord.availableWorkspaces` in response to
 * `WorkspaceMemberRecord` changes (INSERT, MODIFY, REMOVE).
 *
 * LOOP SAFETY: This processor writes to `UserProfileRecord`
 * (PK = `UserProfileRecord#{email}`). The `isMemberRecord()` guard only
 * passes records whose PK contains `#WorkspaceMemberRecord#`, so writes
 * to UserProfileRecord will never be re-processed by this handler.
 */
import type {
  DynamoDBStreamEvent,
  DynamoDBRecord,
  AttributeValue as StreamAttributeValue,
} from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  UpdateCommand,
  GetCommand,
  DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TABLE_NAME = process.env.TABLE_NAME!;

function attr(val: StreamAttributeValue | undefined): string | undefined {
  return val?.S;
}

function mapAttr(val: StreamAttributeValue | undefined): Record<string, StreamAttributeValue> | undefined {
  return val?.M;
}

function isMemberRecord(image: Record<string, StreamAttributeValue> | undefined): boolean {
  if (!image) return false;
  const pk = attr(image['PK']);
  return pk?.includes('#WorkspaceMemberRecord#') ?? false;
}

interface MemberInfo {
  tenantId: string;
  workspaceId: string;
  userId: string;
  email: string;
  status: string;
  role: string;
}

function extractMemberInfo(image: Record<string, StreamAttributeValue>): MemberInfo | undefined {
  const pk = attr(image['PK']);
  const sk = attr(image['SK']);
  if (!pk || !sk) return undefined;

  const pkParts = pk.split('#');
  const data = mapAttr(image['record_data']);
  if (!data) return undefined;

  const email = attr(data['email']);
  const status = attr(data['status']);
  const role = attr(data['role']);
  if (!email || !status || !role) return undefined;

  return {
    tenantId: pkParts[0],
    workspaceId: pkParts[2],
    userId: sk,
    email,
    status,
    role,
  };
}

interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
  status: string;
}

function getProfileKey(email: string, tenantId: string, userId: string) {
  return { PK: `UserProfileRecord#${email}`, SK: `${tenantId}#${userId}` };
}

async function getCurrentWorkspaces(profileKey: { PK: string; SK: string }): Promise<WorkspaceSummary[] | undefined> {
  const result = await client.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: profileKey,
    ProjectionExpression: 'record_data.availableWorkspaces',
  }));
  if (!result.Item) return undefined;
  return result.Item.record_data?.availableWorkspaces ?? [];
}

async function saveWorkspaces(profileKey: { PK: string; SK: string }, workspaces: WorkspaceSummary[]): Promise<void> {
  await client.send(new UpdateCommand({
    TableName: TABLE_NAME,
    Key: profileKey,
    UpdateExpression: 'SET record_data.#aw = :updated',
    ExpressionAttributeNames: { '#aw': 'availableWorkspaces' },
    ExpressionAttributeValues: { ':updated': workspaces },
    ConditionExpression: 'attribute_exists(PK)',
  })).catch(() => {});
}

async function removeWorkspaceFromProfile(
  email: string,
  tenantId: string,
  userId: string,
  workspaceId: string,
): Promise<void> {
  const key = getProfileKey(email, tenantId, userId);
  const current = await getCurrentWorkspaces(key);
  if (!current) return;

  const filtered = current.filter((ws) => ws.id !== workspaceId);
  if (filtered.length === current.length) return;

  await saveWorkspaces(key, filtered);
}

async function addWorkspaceToProfile(
  email: string,
  tenantId: string,
  userId: string,
  workspaceId: string,
  role: string,
  status: string,
): Promise<void> {
  const key = getProfileKey(email, tenantId, userId);
  const current = await getCurrentWorkspaces(key);
  if (!current) return;

  const wsResult = await client.send(new GetCommand({
    TableName: TABLE_NAME,
    Key: { PK: `${tenantId}#WorkspaceRecord`, SK: workspaceId },
    ProjectionExpression: 'record_data.#n, record_data.slug',
    ExpressionAttributeNames: { '#n': 'name' },
  }));
  if (!wsResult.Item) {
    console.error(`[member-profile-sync] WorkspaceRecord not found: ${tenantId}/${workspaceId}`);
    return;
  }
  const wsData = wsResult.Item.record_data;
  const wsName = wsData?.name as string | undefined;
  const wsSlug = wsData?.slug as string | undefined;
  if (!wsName || !wsSlug) {
    console.error(`[member-profile-sync] WorkspaceRecord missing name/slug: ${tenantId}/${workspaceId}`);
    return;
  }

  const entry: WorkspaceSummary = {
    id: workspaceId,
    name: wsName,
    slug: wsSlug,
    role,
    status,
  };

  const idx = current.findIndex((ws) => ws.id === workspaceId);
  const updated = idx >= 0
    ? current.map((ws, i) => i === idx ? entry : ws)
    : [...current, entry];

  await saveWorkspaces(key, updated);
}

async function processRecord(record: DynamoDBRecord): Promise<void> {
  const newImage = record.dynamodb?.NewImage;
  const oldImage = record.dynamodb?.OldImage;

  if (record.eventName === 'INSERT') {
    if (!isMemberRecord(newImage)) return;
    const info = extractMemberInfo(newImage!);
    if (!info || info.status !== 'active') return;

    await addWorkspaceToProfile(
      info.email, info.tenantId, info.userId, info.workspaceId,
      info.role, info.status,
    );
    return;
  }

  if (record.eventName === 'REMOVE') {
    if (!isMemberRecord(oldImage)) return;
    const info = extractMemberInfo(oldImage!);
    if (!info) return;

    await removeWorkspaceFromProfile(
      info.email, info.tenantId, info.userId, info.workspaceId,
    );
    return;
  }

  if (record.eventName === 'MODIFY') {
    if (!isMemberRecord(newImage)) return;
    const newInfo = extractMemberInfo(newImage!);
    const oldInfo = oldImage ? extractMemberInfo(oldImage) : undefined;
    if (!newInfo) return;

    const oldStatus = oldInfo?.status;
    const newStatus = newInfo.status;

    if (oldStatus !== newStatus) {
      if (newStatus === 'active') {
        await addWorkspaceToProfile(
          newInfo.email, newInfo.tenantId, newInfo.userId, newInfo.workspaceId,
          newInfo.role, newStatus,
        );
      } else if (newStatus === 'deleted') {
        await removeWorkspaceFromProfile(
          newInfo.email, newInfo.tenantId, newInfo.userId, newInfo.workspaceId,
        );
      }
    }
  }
}

export async function handler(event: DynamoDBStreamEvent): Promise<void> {
  await Promise.all(event.Records.map(processRecord));
}
