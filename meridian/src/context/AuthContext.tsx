import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { ApiMode, AuthMeResponse, AuthStatus } from '../types/auth.ts';
import { clearAuthToken } from '../services/auth.ts';
import { STORAGE_KEYS } from '../lib/storage-keys.ts';
import { DEMO_USER } from '../services/api/auth/mock-data.ts';
import { resolveMode, createHttpClient } from '../services/api/resolve.ts';
import { clearAllLocalData } from '../services/api/local/storage.ts';
import { resetLocalStore } from '../services/api/local/local-store.ts';

const CSRF_STATE_KEY = 'meridian_oauth_state';
const RETURN_URL_KEY = 'meridian_return_url';

interface AuthContextValue {
  status: AuthStatus;
  mode: ApiMode;
  userId: string | null;
  user: AuthMeResponse | null;
  login: (credential: string) => Promise<void>;
  loginRedirect: () => void;
  loginFromSession: (profile: AuthMeResponse, mode?: ApiMode) => void;
  enterDemo: () => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Stable ref for route loaders (which run outside React's render tree). */
export const authStateRef: { current: AuthContextValue | null } = { current: null };

/** Set by logout() so AuthLayout/authLoader skip returnUrl on the redirect to /login. */
export const logoutSignal: { current: boolean } = { current: false };

function getStoredUserId(): string | null {
  try { return localStorage.getItem(STORAGE_KEYS.LOCAL_USER_ID); } catch { return null; }
}

function getStoredProfile(): AuthMeResponse | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER_PROFILE);
    return raw ? JSON.parse(raw) as AuthMeResponse : null;
  } catch { return null; }
}

function persistUserId(id: string): void {
  try { localStorage.setItem(STORAGE_KEYS.LOCAL_USER_ID, id); } catch { /* quota */ }
}

function persistProfile(profile: AuthMeResponse): void {
  try { localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(profile)); } catch { /* quota */ }
}

function clearPersistedUserId(): void {
  try { localStorage.removeItem(STORAGE_KEYS.LOCAL_USER_ID); } catch { /* ignore */ }
}

function clearPersistedProfile(): void {
  try { localStorage.removeItem(STORAGE_KEYS.USER_PROFILE); } catch { /* ignore */ }
}

const envMode = resolveMode();

export function AuthProvider({ children }: { children: ReactNode }) {
  const isProd = envMode === 'prod';

  const [status, setStatus] = useState<AuthStatus>(() => {
    if (isProd) return 'loading';
    return getStoredUserId() && getStoredProfile() ? 'ready' : 'unauthenticated';
  });

  const [mode, setMode] = useState<ApiMode>(envMode);
  const [userId, setUserId] = useState<string | null>(() => isProd ? null : getStoredUserId());
  const [user, setUser] = useState<AuthMeResponse | null>(() => isProd ? null : getStoredProfile());

  useEffect(() => {
    if (!isProd) return;

    const apiBase = import.meta.env.VITE_API_URL ?? '';
    fetch(`${apiBase}/api/auth/me`, { credentials: 'include' })
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status}`);
        return res.json() as Promise<AuthMeResponse>;
      })
      .then((profile) => {
        setUserId(profile.id);
        setUser(profile);
        setMode('prod');
        setStatus('ready');
      })
      .catch(() => {
        setStatus('unauthenticated');
      });
  }, [isProd]);

  const login = useCallback(async (_credential: string) => {
    // No-op: local mode now uses loginRedirect() + AuthCallbackPage
  }, []);

  const loginRedirect = useCallback(() => {
    const state = crypto.randomUUID();
    sessionStorage.setItem(CSRF_STATE_KEY, state);

    const pathname = window.location.pathname;
    if (pathname !== '/login' && pathname !== '/auth/callback') {
      sessionStorage.setItem(RETURN_URL_KEY, pathname);
    } else {
      const qReturnUrl = new URLSearchParams(window.location.search).get('returnUrl');
      if (qReturnUrl && qReturnUrl.startsWith('/') && !qReturnUrl.startsWith('//')) {
        sessionStorage.setItem(RETURN_URL_KEY, qReturnUrl);
      }
    }

    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
    const redirectUri = `${window.location.origin}/auth/callback`;
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);

    window.location.href = url.toString();
  }, []);

  const loginFromSession = useCallback((profile: AuthMeResponse, targetMode?: ApiMode) => {
    logoutSignal.current = false;
    persistUserId(profile.id);
    persistProfile(profile);
    setUserId(profile.id);
    setUser(profile);
    setMode(targetMode ?? envMode);
    setStatus('ready');
  }, [envMode]);

  const enterDemo = useCallback(() => {
    logoutSignal.current = false;
    setUserId(DEMO_USER.id);
    setUser(DEMO_USER);
    setMode('mock');
    setStatus('ready');
  }, []);

  const logout = useCallback(() => {
    if (isProd) {
      const http = createHttpClient();
      http.post('/api/auth/logout', {}).catch(() => {});
    }
    clearAuthToken();
    clearPersistedUserId();
    clearPersistedProfile();
    localStorage.removeItem(STORAGE_KEYS.API_MODE);
    localStorage.removeItem(STORAGE_KEYS.PARTICIPANT_SELECTION);
    localStorage.removeItem(STORAGE_KEYS.SLOT_DEFAULTS);
    clearAllLocalData();
    resetLocalStore();
    logoutSignal.current = true;
    setUser(null);
    setUserId(null);
    setStatus('unauthenticated');
    setMode(envMode);
  }, [isProd]);

  const value: AuthContextValue = { status, mode, userId, user, login, loginRedirect, loginFromSession, enterDemo, logout };
  authStateRef.current = value;

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
