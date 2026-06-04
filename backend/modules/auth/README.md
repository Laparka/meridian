# Auth Module

Authentication via Google OAuth 2.0 Authorization Code flow + Meridian-issued JWT.

## Service

```ts
interface IAuthService {
  googleSignIn(request: GoogleSignInRequest): Promise<GoogleSignInResult>;
  getMe(tenantId: string, userId: string, email: string): Promise<AuthMeResponse>;
}
```

There is **no `logout` service method** — `handlers/auth/logout.ts` simply returns a `Set-Cookie` header that clears `meridian_session=`. The route is configured `noAuth: true` in `infra/lib/backend-stack.ts`.

## Handlers

| Handler | Method | Path | Auth | Service Call |
|---|---|---|---|---|
| `google-sign-in.ts` | POST | `/api/auth/google` | None | `googleSignIn(request)` |
| `get-me.ts` | GET | `/api/auth/me` | Required | `getMe(tenantId, userId, email)` |
| `logout.ts` | POST | `/api/auth/logout` | None (clears cookie regardless of caller) | — |

## Sign-In Flow (Authorization Code)

1. Frontend redirects browser to Google's `/o/oauth2/v2/auth` endpoint with `response_type=code`.
2. Google authenticates user and redirects back to `/auth/callback?code=...&state=...`.
3. Frontend `AuthCallbackPage` POSTs `{ code, redirectUri, timezone }` to `POST /api/auth/google`.
4. Backend `googleSignIn`:
   - Calls `https://oauth2.googleapis.com/token` with client_id + client_secret + code + redirect_uri to exchange the code for tokens.
   - Verifies the returned ID token against Google's JWKS (`https://www.googleapis.com/oauth2/v3/certs`) via `jose.createRemoteJWKSet` (cached across warm starts).
   - Extracts `sub`, `email`, `name`, `picture` from the verified token.
   - Queries `UserProfileQueryId(email)` (LSI on `owner_id`) to find existing profiles across tenants.
   - **New user**: creates `UserProfileRecord` in `tenant-public` with a fresh UUID `userId`.
   - **Existing user**: picks the first profile (single-tenant for v1). Updates `displayName`/`avatarUrl` if Google's values changed.
5. Backend signs a Meridian JWT via `signJwt({ sub: userId, tid: tenantId, email, plan })` (HS256, 1h expiry, `iss: 'meridian'`).
6. Backend returns `{ user: AuthMeResponse }` body and `Set-Cookie: meridian_session=<jwt>; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=3600`.

## Get-Me Flow

1. Authorizer extracts JWT from cookie or Bearer header, verifies it, returns context `{ tenantId, userId, email, plan }`.
2. Handler calls `getMe(tenantId, userId, email)`.
3. Service `GetItem`s `UserProfileRecord` at PK `UserProfileRecord#{email}`, SK `{tenantId}#{userId}`.
4. Returns `AuthMeResponse` shape (id, email, displayName, avatarUrl, timezone, plan, tenantId, availableWorkspaces[]).

`availableWorkspaces` is maintained by the `MemberProfileSync` stream processor — see [`infra/lib/stream-processors/README.md`](../../../infra/lib/stream-processors/README.md).

## See Also

- [`docs/AUTH-MODULE.md`](../../../docs/AUTH-MODULE.md) — full developer guide (architecture, config, extension points, RS256 migration)
- [`backend/authorizer/jwt-authorizer.ts`](../../authorizer/jwt-authorizer.ts) — Lambda Authorizer that validates the JWT on every authenticated route
- [`backend/modules/auth/jwt.ts`](./jwt.ts) — `signJwt` / `verifyJwt` utilities
