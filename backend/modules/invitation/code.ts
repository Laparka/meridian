import { ValidationError } from '../../shared/errors';

export interface DecodedInvitationCode {
  tenantId: string;
  workspaceId: string;
  invitationId: string;
  signature: string;
}

export function encodeInvitationCode(
  tenantId: string,
  workspaceId: string,
  invitationId: string,
  signature: string,
): string {
  const payload = `${tenantId}:${workspaceId}:${invitationId}.${signature}`;
  return Buffer.from(payload, 'utf-8').toString('base64url');
}

export function decodeInvitationCode(code: string): DecodedInvitationCode {
  let decoded: string;
  try {
    decoded = Buffer.from(code, 'base64url').toString('utf-8');
    if (!decoded || decoded.lastIndexOf('.') === -1) {
      decoded = Buffer.from(code, 'base64').toString('utf-8');
    }
  } catch {
    throw new ValidationError('Invalid invitation code encoding');
  }

  const dotIndex = decoded.lastIndexOf('.');
  if (dotIndex === -1) {
    throw new ValidationError('Invalid invitation code format: missing signature');
  }

  const idPart = decoded.slice(0, dotIndex);
  const signature = decoded.slice(dotIndex + 1);

  if (!signature) {
    throw new ValidationError('Invalid invitation code format: empty signature');
  }

  const segments = idPart.split(':');
  if (segments.length !== 3) {
    throw new ValidationError('Invalid invitation code format: expected 3 segments');
  }

  const [tenantId, workspaceId, invitationId] = segments;
  if (!tenantId || !workspaceId || !invitationId) {
    throw new ValidationError('Invalid invitation code format: empty segment');
  }

  return { tenantId, workspaceId, invitationId, signature };
}
