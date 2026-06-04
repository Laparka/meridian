import type { IInviteApi } from './types.ts';
import type { ApiMode } from '../resolve.ts';
import { resolveMode, createHttpClient } from '../resolve.ts';

export interface InviteApiContext {
  workspaceId: string;
  tenantId: string;
  workspaceSlug: string;
  workspaceName: string;
  workspaceDescription?: string;
  inviterName: string;
}

type InviteApiFactory = (context: InviteApiContext, userId?: string) => Promise<IInviteApi>;

const factories: Record<ApiMode, InviteApiFactory> = {
  prod: async (context) => {
    const http = createHttpClient();
    const { createRestInviteApi } = await import('./rest/RestInviteApi.ts');
    return createRestInviteApi(http, context.workspaceId);
  },
  local: async (context, userId) => {
    if (!userId) return factories.mock(context);
    const { createLocalInviteApi } = await import('./local/LocalInviteApi.ts');
    const { getLocalStore } = await import('../local/local-store.ts');
    const role = getLocalStore(userId).getMembership(context.workspaceId, userId)?.role ?? 'admin';
    return createLocalInviteApi(userId, context.workspaceId, context.tenantId, userId, role);
  },
  mock: async (context) => {
    const { createMockInviteApi } = await import('./mock/MockInviteApi.ts');
    const { DEMO_USER_ID } = await import('../mock/mock-store.ts');
    const { withSimulatedLatency } = await import('../mock/SimulatedNetworkProxy.ts');
    const { resolveLatencyPolicy } = await import('../mock/latency-policy.ts');
    const api = createMockInviteApi(context.workspaceId, context.tenantId, DEMO_USER_ID);
    return withSimulatedLatency(api, resolveLatencyPolicy());
  },
};

const cache = new Map<string, IInviteApi>();

export function clearInviteApiCache(): void {
  cache.clear();
}

export async function resolveInviteApi(
  context: InviteApiContext,
  mode?: ApiMode,
  userId?: string,
): Promise<IInviteApi> {
  const effective = mode ?? resolveMode();
  const cacheKey = userId ? `${effective}:${userId}:${context.workspaceId}` : `${effective}:${context.workspaceId}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const api = await factories[effective](context, userId);
  cache.set(cacheKey, api);
  return api;
}
