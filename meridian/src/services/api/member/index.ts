import type { IMemberApi } from './types.ts';
import type { ApiMode } from '../resolve.ts';
import { resolveMode, createHttpClient } from '../resolve.ts';

type MemberApiFactory = (workspaceId: string, userId?: string) => Promise<IMemberApi>;

const factories: Record<ApiMode, MemberApiFactory> = {
  prod: async (workspaceId) => {
    const http = createHttpClient();
    const { createRestMemberApi } = await import('./rest/RestMemberApi.ts');
    return createRestMemberApi(http, workspaceId);
  },
  local: async (workspaceId, userId) => {
    if (!userId) return factories.mock(workspaceId);
    const { createLocalMemberApi } = await import('./local/LocalMemberApi.ts');
    const { getLocalStore } = await import('../local/local-store.ts');
    const role = getLocalStore(userId).getMembership(workspaceId, userId)?.role ?? 'admin';
    return createLocalMemberApi(userId, workspaceId, userId, role);
  },
  mock: async (workspaceId) => {
    const { createMockMemberApi } = await import('./mock/MockMemberApi.ts');
    const { DEMO_USER_ID } = await import('../mock/mock-store.ts');
    const { withSimulatedLatency } = await import('../mock/SimulatedNetworkProxy.ts');
    const { resolveLatencyPolicy } = await import('../mock/latency-policy.ts');
    const api = createMockMemberApi(workspaceId, DEMO_USER_ID);
    return withSimulatedLatency(api, resolveLatencyPolicy());
  },
};

const cache = new Map<string, IMemberApi>();

export function clearMemberApiCache(): void {
  cache.clear();
}

export async function resolveMemberApi(
  workspaceId: string,
  mode?: ApiMode,
  userId?: string,
): Promise<IMemberApi> {
  const effective = mode ?? resolveMode();
  const cacheKey = userId ? `${effective}:${userId}:${workspaceId}` : `${effective}:${workspaceId}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const api = await factories[effective](workspaceId, userId);
  cache.set(cacheKey, api);
  return api;
}
