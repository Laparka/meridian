import type { ApiMode } from '../../types/auth.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly statusText: string;
  readonly body?: unknown;

  constructor(status: number, statusText: string, body?: unknown) {
    super(`API error ${status}: ${statusText}`);
    this.name = 'ApiError';
    this.status = status;
    this.statusText = statusText;
    this.body = body;
  }

  get isNotFound() { return this.status === 404; }
  get isUnauthorized() { return this.status === 401; }
  get isServerError() { return this.status >= 500; }

  get serverMessage(): string | undefined {
    if (this.body && typeof this.body === 'object' && 'message' in this.body) {
      return (this.body as { message: string }).message;
    }
    return undefined;
  }

  get serverErrorCode(): string | undefined {
    if (this.body && typeof this.body === 'object' && 'error' in this.body) {
      return (this.body as { error: string }).error;
    }
    return undefined;
  }
}

export type HttpErrorHandler = (error: ApiError) => void;

export class HttpClient {
  private readonly baseUrl: string;
  private readonly getAuthToken?: () => string | null;
  private readonly onError?: HttpErrorHandler;
  private readonly mode: ApiMode;

  constructor(
    baseUrl: string,
    getAuthToken?: () => string | null,
    onError?: HttpErrorHandler,
    mode: ApiMode = 'local',
  ) {
    this.baseUrl = baseUrl;
    this.getAuthToken = getAuthToken;
    this.onError = onError;
    this.mode = mode;
  }

  private buildHeaders(): HeadersInit {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.mode !== 'prod') {
      const token = this.getAuthToken?.();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
    return headers;
  }

  private fetchOptions(): RequestInit {
    if (this.mode === 'prod') {
      return { credentials: 'include' };
    }
    return {};
  }

  private buildUrl(path: string, params?: Record<string, string>): string {
    const url = new URL(path, this.baseUrl);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v);
      }
    }
    return url.toString();
  }

  private async handleResponse<T>(res: Response): Promise<T> {
    if (!res.ok) {
      let body: unknown;
      try { body = await res.json(); } catch { /* empty */ }
      const error = new ApiError(res.status, res.statusText, body);
      this.onError?.(error);
      throw error;
    }
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  async get<T>(path: string, params?: Record<string, string>, signal?: AbortSignal): Promise<T> {
    const res = await fetch(this.buildUrl(path, params), {
      method: 'GET',
      headers: this.buildHeaders(),
      signal,
      ...this.fetchOptions(),
    });
    return this.handleResponse<T>(res);
  }

  async post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const res = await fetch(this.buildUrl(path), {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify(body),
      signal,
      ...this.fetchOptions(),
    });
    return this.handleResponse<T>(res);
  }

  async patch<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const res = await fetch(this.buildUrl(path), {
      method: 'PATCH',
      headers: this.buildHeaders(),
      body: JSON.stringify(body),
      signal,
      ...this.fetchOptions(),
    });
    return this.handleResponse<T>(res);
  }

  async delete(path: string, signal?: AbortSignal): Promise<void> {
    const res = await fetch(this.buildUrl(path), {
      method: 'DELETE',
      headers: this.buildHeaders(),
      signal,
      ...this.fetchOptions(),
    });
    await this.handleResponse<void>(res);
  }
}
