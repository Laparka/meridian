import { HttpClient } from './http.ts';
import { getAuthToken } from '../auth.ts';
import { handleHttpError } from './error-handler.ts';
import type { ApiMode } from '../../types/auth.ts';

export type { ApiMode };

export function resolveMode(): ApiMode {
  return (import.meta.env.VITE_API_MODE as ApiMode) ?? 'local';
}

export function createHttpClient(): HttpClient {
  const mode = resolveMode();
  return new HttpClient(import.meta.env.VITE_API_URL ?? '', getAuthToken, handleHttpError, mode);
}
