import type { ICalendarApi } from './types.ts';
import type { ApiMode } from '../resolve.ts';
import { resolveMode, createHttpClient } from '../resolve.ts';
import { createSaveGuardCalendarApi } from './SaveGuardCalendarApi.ts';

type CalendarApiFactory = (workspaceId: string, userId?: string) => Promise<ICalendarApi>;

const factories: Record<ApiMode, CalendarApiFactory> = {
  prod: async (workspaceId) => {
    const http = createHttpClient();
    const { createRestCalendarApi } = await import('./rest/RestCalendarApi.ts');
    return createRestCalendarApi(http, workspaceId);
  },
  local: async (workspaceId, userId) => {
    if (!userId) return factories.mock(workspaceId);
    const { createLocalCalendarApi } = await import('./local/LocalCalendarApi.ts');
    return createLocalCalendarApi(userId, workspaceId, userId);
  },
  mock: async (workspaceId) => {
    const { DEMO_USER_ID } = await import('../mock/mock-store.ts');
    const { createMockCalendarApi } = await import('./mock/MockCalendarApi.ts');
    const { withSimulatedLatency } = await import('../mock/SimulatedNetworkProxy.ts');
    const { resolveLatencyPolicy } = await import('../mock/latency-policy.ts');
    const api = createMockCalendarApi(workspaceId, DEMO_USER_ID);
    return withSimulatedLatency(api, resolveLatencyPolicy());
  },
};

const cache = new Map<string, ICalendarApi>();

export function clearCalendarApiCache(): void {
  cache.clear();
}

export async function resolveCalendarApi(
  workspaceId: string,
  mode?: ApiMode,
  userId?: string,
): Promise<ICalendarApi> {
  const effective = mode ?? resolveMode();
  const cacheKey = userId ? `${effective}:${userId}:${workspaceId}` : `${effective}:${workspaceId}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  let api = await factories[effective](workspaceId, userId);
  api = createSaveGuardCalendarApi(api);
  cache.set(cacheKey, api);
  return api;
}
