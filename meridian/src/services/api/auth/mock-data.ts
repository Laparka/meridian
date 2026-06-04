import type { AuthMeResponse } from '../../../types/auth.ts';
import {
  getUserById, getMembershipsByUser, getWorkspaceById,
  CURRENT_USER_ID, DEMO_USER_ID, DEFAULT_WORKSPACE_ID, DEFAULT_TENANT_ID,
} from '../mock/mock-store.ts';

export { CURRENT_USER_ID, DEMO_USER_ID, DEFAULT_WORKSPACE_ID };

function buildUserResponse(targetUserId: string, fallbackName: string, email: string): AuthMeResponse {
  const user = getUserById(targetUserId);
  const memberships = getMembershipsByUser(targetUserId);

  return {
    id: targetUserId,
    email,
    displayName: user?.displayName ?? fallbackName,
    avatarUrl: user?.avatarUrl ?? null,
    timezone: user?.timezone ?? 'UTC',
    plan: user?.subscription?.plan ?? 'free',
    tenantId: DEFAULT_TENANT_ID,
    availableWorkspaces: memberships.map((m) => {
      const ws = getWorkspaceById(m.workspaceId);
      return {
        id: m.workspaceId,
        name: ws?.name ?? 'Unknown',
        slug: ws?.slug ?? m.workspaceId,
        role: m.role,
        status: (m.status ?? 'active') as 'active' | 'pending',
      };
    }),
  };
}

export const MOCK_USER: AuthMeResponse = buildUserResponse(CURRENT_USER_ID, 'Jordan Rivera', 'jordan@meridian.dev');
export const DEMO_USER: AuthMeResponse = buildUserResponse(DEMO_USER_ID, 'Alex Demo', 'alex@demo.meridian.dev');
