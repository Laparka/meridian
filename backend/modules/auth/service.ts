import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTPayload } from 'jose';
import { signJwt } from './jwt';
import type {
  IAuthService,
  GoogleSignInRequest,
  GoogleSignInResult,
  AuthMeResponse,
} from './types';
import { get, put, queryAll } from '../../shared/db';
import { UserProfileRecordId, UserProfileQueryId } from '../../shared/records/user-profile/record-id';
import { UserProfileRecord } from '../../shared/records/user-profile/record';
import { UserProfileUpdateBuilder } from '../../shared/records/user-profile/mapper';
import { update } from '../../shared/db';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { getSecret } from '../../shared/secrets';

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);

const DEFAULT_TENANT_ID = 'tenant-public';

function googleClientId(): string {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) throw new Error('GOOGLE_CLIENT_ID environment variable is not set');
  return id;
}

async function googleClientSecret(): Promise<string> {
  return getSecret('GOOGLE_CLIENT_SECRET', 'GOOGLE_CLIENT_SECRET_ARN');
}

interface GoogleIdTokenClaims extends JWTPayload {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

interface GoogleTokenResponse {
  id_token: string;
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
}

async function exchangeGoogleCode(
  code: string,
  redirectUri: string,
): Promise<GoogleIdTokenClaims> {
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      client_id: googleClientId(),
      client_secret: await googleClientSecret(),
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new ValidationError(`Google token exchange failed: ${text}`);
  }

  const tokens = (await response.json()) as GoogleTokenResponse;

  const { payload } = await jwtVerify(tokens.id_token, GOOGLE_JWKS, {
    audience: googleClientId(),
    issuer: ['accounts.google.com', 'https://accounts.google.com'],
  });

  const sub = payload.sub;
  const email = payload.email as string | undefined;
  if (!sub || !email) {
    throw new ValidationError('Google ID token missing required claims');
  }

  return {
    ...payload,
    sub,
    email,
    name: payload.name as string | undefined,
    picture: payload.picture as string | undefined,
  };
}

function profileToAuthMe(profile: UserProfileRecord): AuthMeResponse {
  return {
    id: profile.userId,
    email: profile.email,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    timezone: profile.timezone,
    plan: profile.subscription.plan,
    tenantId: profile.tenantId,
    availableWorkspaces: profile.availableWorkspaces.map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      role: w.role,
      status: w.status,
    })),
  };
}

export function resolveAuthService(): IAuthService {
  return {
    async googleSignIn(request: GoogleSignInRequest): Promise<GoogleSignInResult> {
      const googleClaims = await exchangeGoogleCode(request.code, request.redirectUri);
      const email = googleClaims.email.toLowerCase();

      const existingProfiles = await queryAll<UserProfileRecord>(
        new UserProfileQueryId(email),
      );

      let profile: UserProfileRecord;
      let tenantId: string;

      if (existingProfiles.length === 0) {
        const now = new Date().toISOString();
        const userId = crypto.randomUUID();
        tenantId = DEFAULT_TENANT_ID;

        profile = new UserProfileRecord({
          tenantId,
          userId,
          email,
          displayName: googleClaims.name ?? email,
          avatarUrl: googleClaims.picture ?? null,
          timezone: request.timezone,
          collaborationWindows: [],
          subscription: { plan: 'free', status: 'active' },
          availableWorkspaces: [],
          status: 'active',
          createdAtUtc: now,
          updatedAtUtc: now,
        });

        await put(profile);
      } else {
        // For now, pick the first profile (single-tenant).
        // Foundation for multi-tenant: when N>1, return tenant selector.
        profile = existingProfiles[0];
        tenantId = profile.tenantId;

        const nameChanged = profile.displayName !== (googleClaims.name ?? email);
        const avatarChanged = profile.avatarUrl !== (googleClaims.picture ?? null);
        if (nameChanged || avatarChanged) {
          const attrs = new UserProfileUpdateBuilder()
            .displayName(googleClaims.name ?? email)
            .avatarUrl(googleClaims.picture ?? null)
            .updatedAtUtc(new Date().toISOString())
            .build();
          await update(
            new UserProfileRecordId(email, tenantId, profile.userId),
            attrs,
          );
          profile.displayName = googleClaims.name ?? email;
          profile.avatarUrl = googleClaims.picture ?? null;
        }
      }

      const token = await signJwt({
        sub: profile.userId,
        tid: tenantId,
        email: profile.email,
        plan: profile.subscription.plan,
      });

      return {
        token,
        user: profileToAuthMe(profile),
      };
    },

    async getMe(tenantId: string, userId: string, email: string): Promise<AuthMeResponse> {
      const profile = await get<UserProfileRecord>(
        new UserProfileRecordId(email, tenantId, userId),
      );

      if (!profile) {
        throw new NotFoundError(`User ${userId} not found`);
      }

      return profileToAuthMe(profile);
    },
  };
}
