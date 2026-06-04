import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSecret } from '../../shared/secrets';

async function getHmacSecret(): Promise<string> {
  return getSecret('INVITATION_HMAC_SECRET', 'INVITATION_HMAC_SECRET_ARN');
}

export async function generateHmac(
  tenantId: string,
  workspaceId: string,
  invitationId: string,
): Promise<string> {
  const message = `${tenantId}:${workspaceId}:${invitationId}`;
  return createHmac('sha256', await getHmacSecret()).update(message).digest('hex');
}

export async function verifyHmac(
  tenantId: string,
  workspaceId: string,
  invitationId: string,
  signature: string,
): Promise<boolean> {
  const expected = await generateHmac(tenantId, workspaceId, invitationId);
  const expectedBuf = Buffer.from(expected, 'utf-8');
  const actualBuf = Buffer.from(signature, 'utf-8');

  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}
