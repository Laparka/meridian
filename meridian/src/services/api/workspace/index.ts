import type { IWorkspaceApi } from './types.ts';
import type { ApiMode } from '../resolve.ts';
import { resolveMode, createHttpClient } from '../resolve.ts';

type WorkspaceApiFactory = (userId?: string) => Promise<IWorkspaceApi>;

const factories: Record<ApiMode, WorkspaceApiFactory> = {
  prod: async () => {
    const http = createHttpClient();
    const { createRestWorkspaceApi } = await import('./rest/RestWorkspaceApi.ts');
    return createRestWorkspaceApi(http);
  },
  local: async (userId) => {
    if (!userId) return factories.mock();
    const { createLocalWorkspaceApi } = await import('./local/LocalWorkspaceApi.ts');
    return createLocalWorkspaceApi(userId);
  },
  mock: async () => {
    const { createMockWorkspaceApi } = await import('./mock/MockWorkspaceApi.ts');
    const { withSimulatedLatency } = await import('../mock/SimulatedNetworkProxy.ts');
    const { resolveLatencyPolicy } = await import('../mock/latency-policy.ts');
    const api = createMockWorkspaceApi();
    return withSimulatedLatency(api, resolveLatencyPolicy());
  },
};

const cache = new Map<string, IWorkspaceApi>();

export function clearWorkspaceApiCache(): void {
  cache.clear();
}

export async function resolveWorkspaceApi(mode?: ApiMode, userId?: string): Promise<IWorkspaceApi> {
  const effective = mode ?? resolveMode();
  const cacheKey = `${effective}:${userId ?? '__default__'}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const api = await factories[effective](userId);
  cache.set(cacheKey, api);
  return api;
}
