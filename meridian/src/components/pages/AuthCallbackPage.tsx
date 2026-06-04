import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../../context/AuthContext.tsx';
import { resolveMode, createHttpClient } from '../../services/api/resolve.ts';
import type { AuthMeResponse } from '../../types/auth.ts';

const CSRF_STATE_KEY = 'meridian_oauth_state';
const RETURN_URL_KEY = 'meridian_return_url';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string;
const GOOGLE_CLIENT_SECRET = import.meta.env.VITE_GOOGLE_CLIENT_SECRET as string | undefined;

interface GoogleTokenResponse {
  id_token: string;
}

interface GoogleIdTokenPayload {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

function decodeIdTokenPayload(idToken: string): GoogleIdTokenPayload {
  const payload = idToken.split('.')[1];
  return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
}

async function exchangeCodeLocally(code: string, redirectUri: string): Promise<AuthMeResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET ?? '',
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google token exchange failed: ${body}`);
  }

  const data: GoogleTokenResponse = await res.json();
  const claims = decodeIdTokenPayload(data.id_token);

  return {
    id: claims.sub,
    email: claims.email,
    displayName: claims.name ?? claims.email,
    avatarUrl: claims.picture ?? null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    plan: 'free',
    tenantId: 'tenant-local',
    availableWorkspaces: [],
  };
}

export function AuthCallbackPage() {
  const { loginFromSession } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const exchanged = useRef(false);

  useEffect(() => {
    if (exchanged.current) return;
    exchanged.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');

    if (!code) {
      setError('Missing authorization code from Google.');
      return;
    }

    const storedState = sessionStorage.getItem(CSRF_STATE_KEY);
    sessionStorage.removeItem(CSRF_STATE_KEY);

    if (!state || state !== storedState) {
      setError('Invalid state parameter. Please try signing in again.');
      return;
    }

    const redirectUri = `${window.location.origin}/auth/callback`;
    const envMode = resolveMode();

    const profilePromise: Promise<AuthMeResponse> =
      envMode === 'local'
        ? exchangeCodeLocally(code, redirectUri)
        : createHttpClient()
            .post<{ user: AuthMeResponse }>('/api/auth/google', {
              code,
              redirectUri,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            })
            .then((response) => response.user);

    profilePromise
      .then((profile) => {
        loginFromSession(profile, envMode);
        const returnUrl = sessionStorage.getItem(RETURN_URL_KEY);
        sessionStorage.removeItem(RETURN_URL_KEY);
        const target = returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/';
        navigate(target, { replace: true });
      })
      .catch(() => {
        setError('Sign-in failed. Please try again.');
      });
  }, [loginFromSession, navigate]);

  if (error) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-surface" style={{ paddingBottom: 'var(--footer-h)' }}>
        <div className="flex flex-col items-center gap-4">
          <p className="text-sm text-error">{error}</p>
          <a href="/login" className="text-sm font-medium text-primary hover:text-primary/80 transition-colors">
            Back to Sign In
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full items-center justify-center bg-surface" style={{ paddingBottom: 'var(--footer-h)' }}>
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <span className="font-label text-sm text-on-surface-variant">Signing you in…</span>
      </div>
    </div>
  );
}
