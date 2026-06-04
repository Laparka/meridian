import type { ApiMode } from '../types/auth.ts';

function toBase64Url(str: string): string {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  return atob(padded);
}

interface DecodedInviteLink {
  mode: ApiMode;
  tenantId: string;
  workspaceId: string;
  invitationId: string;
  signature: string;
}

const MODE_PREFIXES: ReadonlySet<ApiMode> = new Set<ApiMode>(['mock', 'local']);

function isModePrefix(s: string): s is ApiMode {
  return MODE_PREFIXES.has(s as ApiMode);
}

/**
 * SECURITY NOTE — Client-side UX hint only.
 *
 * The HMAC key is derived from the invitee's email (lowercased) or the
 * literal 'public'. Both are guessable, and the algorithm is shipped in
 * the client bundle.  This signature exists solely to detect email
 * mismatches in the UI (wrong-account warning) and must NEVER be treated
 * as an authorization gate.  The server must independently verify
 * invitation validity on the POST /invitations/:code/accept endpoint.
 */

async function hmacSha256(payload: string, key: string): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function encodeInviteLink(
  tenantId: string,
  workspaceId: string,
  invitationId: string,
  email?: string,
  mode?: ApiMode,
): Promise<string> {
  const sigPayload = `${tenantId}:${workspaceId}:${invitationId}`;
  const key = email ? email.toLowerCase() : 'public';
  const signature = await hmacSha256(sigPayload, key);
  const prefix = mode && mode !== 'prod' ? `${mode}:` : '';
  return toBase64Url(`${prefix}${sigPayload}.${signature}`);
}

export function decodeInviteLink(code: string): DecodedInviteLink | null {
  try {
    const decoded = fromBase64Url(code);
    const dotIdx = decoded.lastIndexOf('.');
    if (dotIdx === -1) return null;

    const rawPayload = decoded.slice(0, dotIdx);
    const signature = decoded.slice(dotIdx + 1);
    if (!rawPayload || !signature) return null;

    const segments = rawPayload.split(':');

    let mode: ApiMode = 'prod';
    let dataSegments = segments;

    if (segments.length >= 4 && isModePrefix(segments[0])) {
      mode = segments[0];
      dataSegments = segments.slice(1);
    }

    if (dataSegments.length !== 3) return null;

    const [tenantId, workspaceId, invitationId] = dataSegments;
    if (!tenantId || !workspaceId || !invitationId) return null;

    return { mode, tenantId, workspaceId, invitationId, signature };
  } catch {
    return null;
  }
}

/**
 * Verifies the HMAC signature embedded in an invitation code.
 *
 * For email invitations, pass the invitee's email as `key`.
 * For public invitations, pass `'public'` as `key`.
 */
export async function verifyInviteSignature(code: string, key: string): Promise<boolean> {
  const decoded = decodeInviteLink(code);
  if (!decoded) return false;

  const sigPayload = `${decoded.tenantId}:${decoded.workspaceId}:${decoded.invitationId}`;
  const hmacKey = key === 'public' ? key : key.toLowerCase();
  const expected = await hmacSha256(sigPayload, hmacKey);
  return expected === decoded.signature;
}

export function buildInviteUrl(code: string): string {
  return `${window.location.origin}/invite/${encodeURIComponent(code)}`;
}
