import type { WorkspaceInvitationInfo } from '../../../types/invitation.ts';
import type { ApiMode } from '../../../types/auth.ts';
import { STORAGE_KEYS } from '../../../lib/storage-keys.ts';
import { ApiError } from '../http.ts';
import { createHttpClient } from '../resolve.ts';

async function fetchFromLocalStore(code: string): Promise<WorkspaceInvitationInfo | null> {
  const userId = localStorage.getItem(STORAGE_KEYS.LOCAL_USER_ID);
  if (!userId) return null;
  const { getLocalStore } = await import('../local/local-store.ts');
  const store = getLocalStore(userId);
  const inv = store.getInvitationByCode(code);
  return inv ? store.resolveWorkspaceInvitationInfo(inv) : null;
}

async function fetchFromMockStore(code: string): Promise<WorkspaceInvitationInfo | null> {
  const { getInvitationByCode, resolveWorkspaceInvitationInfo } = await import('../mock/mock-store.ts');
  const inv = getInvitationByCode(code);
  return inv ? resolveWorkspaceInvitationInfo(inv) : null;
}

async function fetchFromProd(code: string): Promise<WorkspaceInvitationInfo | null> {
  const http = createHttpClient();
  try {
    return await http.get<WorkspaceInvitationInfo>(`/api/invitations/${encodeURIComponent(code)}`);
  } catch (err) {
    if (err instanceof ApiError && err.isNotFound) return null;
    throw err;
  }
}

export async function fetchWorkspaceInvitationInfo(
  code: string,
  mode: ApiMode,
): Promise<WorkspaceInvitationInfo | null> {
  if (mode === 'local') return fetchFromLocalStore(code);
  if (mode === 'prod') return fetchFromProd(code);
  return fetchFromMockStore(code);
}
