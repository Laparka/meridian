# Meridian — Auth Module Developer Guide

> **Phase 2 deliverable.** This document covers the authentication and authorization system: how it works, how to configure it for production, and how to extend it.

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Components](#components)
4. [Authentication Flows](#authentication-flows)
5. [Session Management](#session-management)
6. [Configuration](#configuration)
7. [CDK Wiring (Phase 6 Preview)](#cdk-wiring-phase-6-preview)
8. [Extension Points](#extension-points)

---

## Overview

The auth module provides three capabilities:

- **Google Sign-In** — exchange a Google OAuth authorization code for tokens server-side, create or update the user, and issue a Meridian JWT
- **Session retrieval** — return the authenticated user's profile and workspace list
- **Logout** — clear the session cookie

Every other API endpoint is protected by a **Lambda Authorizer** that validates the Meridian JWT and injects `tenantId`, `userId`, `email`, and `plan` into the request context. Handlers access these fields via `extractAuthContext(event)` from the shared layer.

---

## Architecture

```
Browser
  │
  │  1. User clicks "Sign in with Google"
  │  2. Browser redirects to Google authorization endpoint
  │  3. Google authenticates user → redirects back to /auth/callback?code=XXXX
  │  4. Frontend extracts authorization code from URL
  │
  ▼
CloudFront
  │
  └── /api/auth/google ──────────────► google-sign-in Lambda
        (no authorizer)                  │
                                         ├── Exchange code for tokens with Google
                                         │   (server-to-server, uses client secret)
                                         ├── Verify returned ID token (JWKS)
                                         ├── Upsert UserProfileRecord
                                         ├── Issue Meridian JWT (HS256)
                                         └── Set httpOnly cookie
                                               │
  ◄────────────────────────────────────────────┘
  │  { user } + Set-Cookie
  │
  │  All subsequent requests carry the cookie automatically
  │
  └── /api/* ─────────────► Lambda Authorizer
                              │
                              ├── Extract token from Bearer header or cookie
                              ├── Verify JWT signature + expiry (jose)
                              └── Return { isAuthorized, context }
                                    │
                                    ▼
                              Target Lambda
                                    │
                                    └── extractAuthContext(event)
                                          → { tenantId, userId, email, plan }
```

### Key Principles

- The authorizer never issues tokens — it only validates them
- JWT issuance happens exclusively in the `google-sign-in` handler
- `google-sign-in` and `logout` are unauthenticated auth endpoints
- `get-me` requires a valid JWT

---

## Components

### `modules/auth/jwt.ts` — JWT Utilities

| Function | Purpose |
|----------|---------|
| `signJwt(payload)` | Issue a Meridian JWT with HS256, 1-hour expiry, `iss: 'meridian'` |
| `verifyJwt(token)` | Verify signature + expiry, return `{ sub, tid, email, plan }` |

The secret is loaded from `process.env.JWT_SECRET` and encoded as `Uint8Array` for `jose`. Both functions are async (jose's API is promise-based).

**JWT Claims:**

```json
{
  "sub": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "tid": "tenant-public",
  "email": "user@example.com",
  "plan": "free",
  "iss": "meridian",
  "iat": 1745000000,
  "exp": 1745003600
}
```

### `authorizer/jwt-authorizer.ts` — Lambda Authorizer

- **Event type:** `APIGatewayRequestAuthorizerEventV2` (HTTP API v2 simple response format)
- **Token extraction order:** `Authorization: Bearer <token>` header first, then `meridian_session` cookie
- **On success:** `{ isAuthorized: true, context: { tenantId, userId, email, plan } }`
- **On failure:** `{ isAuthorized: false, context: {} }`

The authorizer is stateless — no database calls, no external API calls. It only needs the `JWT_SECRET` environment variable.

### `modules/auth/service.ts` — Auth Service

The service implements `IAuthService` with two methods:

**`googleSignIn(request)`** — the most complex operation:

1. Exchange the authorization `code` with Google's token endpoint (`https://oauth2.googleapis.com/token`) using the `client_id`, `client_secret`, and `redirect_uri` — this is a server-to-server call, the client secret never leaves the backend
2. Verify the returned ID token against Google's JWKS endpoint using `jose.createRemoteJWKSet` (keys are cached in Lambda memory across warm starts)
3. Validate `iss` (accounts.google.com) and `aud` (matches `GOOGLE_CLIENT_ID`)
4. Generate a random user ID via `crypto.randomUUID()`
5. Look up the user by email in tenant `tenant-public` using `UserProfileQueryId`
6. **New user:** create a single `UserProfileRecord` via `put()` with Google name, email, avatar, and timezone from the request body
7. **Existing user:** update `displayName` and `avatarUrl` if they changed since last login
8. Issue a Meridian JWT and set it as an httpOnly cookie; return `{ user: AuthMeResponse }`

**`getMe(tenantId, userId, email)`** — session retrieval:

1. Fetch `UserProfileRecord` via `get()` using `UserProfileRecordId(email, tenantId, userId)`
2. Return `AuthMeResponse` with `availableWorkspaces` from the profile record

### Handlers

| Handler | Method + Path | Auth | Description |
|---------|--------------|------|-------------|
| `google-sign-in.ts` | `POST /api/auth/google` | None | Exchange Google auth code, upsert user, return JWT + set cookie |
| `get-me.ts` | `GET /api/auth/me` | Required | Return user profile + workspace list |
| `logout.ts` | `POST /api/auth/logout` | None (`noAuth: true`) | Clear session cookie (Max-Age=0). Anonymous-callable by design — see [Logout Endpoint Note](#logout-endpoint-note) below |

All handlers follow the project conventions in `backend/.cursor/rules/lambda-function.md`:
- Export a single `handler` function
- Validate input, call one service method, return response
- Use `success()` and `error()` from `shared/http-response.ts`
- Authenticated handlers use `extractAuthContext(event)` to get context

#### Logout Endpoint Note

`POST /api/auth/logout` is configured with `noAuth: true` in `infra/lib/backend-stack.ts`, meaning the Lambda Authorizer does **not** run for this route. This is deliberate:

- The handler's only effect is to send a `Set-Cookie: meridian_session=; Max-Age=0` response that clears the cookie in the caller's browser. It performs no DynamoDB writes and never reads `tenantId`/`userId`.
- There is currently **no server-side session blocklist**, so there is no token to invalidate even if we knew who the caller was.
- Requiring auth would mean an expired-token caller cannot clear their own (already-stale) cookie, which is the opposite of what we want during a token-expiry-driven logout flow.

**Risk assessment**: The endpoint accepts anonymous calls but only ever returns a `Set-Cookie` header that wipes the cookie of the caller. There is no exposed user data, no state mutation, and no way to use it to log out other users (cookies are per-browser).

**When this should change**: If a server-side session/token blocklist is introduced (so logout must mark a token as revoked), the route should switch to authenticated and include the JWT in the body or use the cookie-based authorizer. See [SYSTEM-OF-RECORDS.md](./SYSTEM-OF-RECORDS.md) P19 for the open ticket.

---

## Authentication Flows

### New User Sign-In

```
1. User clicks "Sign in with Google"
2. Browser redirects to Google authorization endpoint with:
   client_id, redirect_uri, response_type=code, scope=openid email profile, state
3. Google authenticates user and redirects back to /auth/callback?code=XXXX&state=YYYY
4. Frontend callback page extracts code, verifies state (CSRF protection)
5. Frontend POSTs { code, redirectUri, timezone } to /api/auth/google
6. Backend exchanges code for tokens with Google (server-to-server, uses client_secret)
7. Backend verifies returned ID token against Google JWKS
8. Backend creates UserProfileRecord via put()
9. Backend issues Meridian JWT (HS256, 1h expiry)
10. Response: { user: AuthMeResponse }
    + Set-Cookie: meridian_session=<jwt>; HttpOnly; Secure; SameSite=Strict
11. Frontend stores userId, subsequent requests carry cookie automatically
```

### Returning User Sign-In

```
1–7. Same as new user
8. Backend finds existing UserProfileRecord
9. Backend updates displayName/avatarUrl if changed (UpdateItem)
10–11. Same as new user (fresh JWT issued)
```

### Why Authorization Code Flow (Not Popup)

The backend uses the OAuth 2.0 **Authorization Code** flow instead of the implicit/popup flow:

- **No popup:** The user is redirected to Google in the same tab, avoiding popup blockers and providing a cleaner UX
- **Client secret stays server-side:** The Google client secret is only used in the backend's server-to-server token exchange — it is never exposed to the browser
- **Standard OAuth 2.0:** The authorization code flow is the recommended approach for applications with a backend server

The frontend must:
1. Redirect to Google's authorization endpoint (not use the Google JS SDK popup)
2. Handle the callback at `/auth/callback` by extracting the `code` query parameter
3. POST `{ code, redirectUri, timezone }` to the backend, where `redirectUri` must exactly match the one used in step 1

### Session Restoration (Page Refresh)

```
1. Browser sends GET /api/auth/me with cookie
2. Lambda Authorizer extracts JWT from cookie, verifies it
3. Authorizer injects { tenantId, userId, email, plan } into context
4. get-me handler loads UserProfileRecord + UserMembershipRecords
5. Returns AuthMeResponse with workspace list
6. If 401 → frontend redirects to login
```

---

## Session Management

### Cookie-Only Token Delivery

The `google-sign-in` handler delivers the JWT exclusively via httpOnly cookie:

- **httpOnly cookie:** `meridian_session=<jwt>` — invisible to JavaScript, automatically sent by the browser
- **Response body:** `{ user: AuthMeResponse }` — contains the user profile only; no token in the body

### Cookie Attributes

| Attribute | Value | Purpose |
|-----------|-------|---------|
| `HttpOnly` | yes | Prevents JavaScript access (XSS protection) |
| `Secure` | yes | Cookie only sent over HTTPS |
| `SameSite` | Strict | No cross-origin cookie sending (CSRF protection) |
| `Path` | `/` | Available on all routes |
| `Max-Age` | 3600 (sign-in) / 0 (logout) | 1-hour lifetime, or immediate expiry on logout |

### Token Lifetime

- JWTs expire after 1 hour (`exp` claim)
- No refresh token flow in v1 — user must re-authenticate after expiry
- Logout clears the cookie client-side; no server-side token blocklist

---

## Configuration

### Environment Variables

| Variable | Required | Description | Where to Set |
|----------|----------|-------------|--------------|
| `JWT_SECRET` | Yes | HMAC secret for signing/verifying Meridian JWTs | Lambda env + Authorizer env |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth 2.0 client ID | Auth handler env only |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth 2.0 client secret for code exchange | Auth handler env only |
| `INVITATION_HMAC_SECRET` | Yes | HMAC secret for signing/verifying invitation codes | Invitation handler env only |
| `TABLE_NAME` | Yes | DynamoDB table name | All Lambda envs |

### Production Recommendations

**JWT Secret:**
- Use a cryptographically random string of at least 32 bytes
- Store in AWS Secrets Manager, not in plain text env vars
- Rotate by deploying a new secret and redeploying all Lambdas + Authorizer
- In Phase 6 CDK, reference via `Secret.fromSecretNameV2()` and pass to Lambda env

**Google OAuth Credentials:**
- Create in the [Google Cloud Console](https://console.cloud.google.com/apis/credentials) under "OAuth 2.0 Client IDs"
- Application type: **Web application**
- Set authorized redirect URIs to `https://yourdomain.com/auth/callback`
- The **client ID** can be stored as a plain env var (it is public — embedded in the redirect URL)
- The **client secret** must be stored in AWS Secrets Manager — it is used only in the backend's server-to-server token exchange and must never be exposed to the browser

**Secret Generation Example:**

```bash
# Generate a 64-byte random secret
node -e "console.log(require('crypto').randomBytes(64).toString('base64url'))"
```

---

## CDK Wiring (Phase 6 Preview)

When the CDK `BackendStack` is implemented in Phase 6, the auth components wire in as follows:

```typescript
// Lambda Authorizer
const authorizer = new HttpLambdaAuthorizer('MeridianAuthorizer', authorizerFn, {
  responseTypes: [HttpLambdaResponseType.SIMPLE],
  identitySource: ['$request.header.Authorization', '$request.header.Cookie'],
});

// HTTP API with default authorizer
const httpApi = new HttpApi(this, 'MeridianApi', {
  defaultAuthorization: { authorizer },
});

// Auth routes — google-sign-in has NO authorizer
httpApi.addRoutes({
  path: '/api/auth/google',
  methods: [HttpMethod.POST],
  integration: new HttpLambdaIntegration('GoogleSignIn', googleSignInFn),
  authorizer: new HttpNoneAuthorizer(),  // unauthenticated
});

// Authenticated routes use the default authorizer
httpApi.addRoutes({
  path: '/api/auth/me',
  methods: [HttpMethod.GET],
  integration: new HttpLambdaIntegration('GetMe', getMeFn),
});
```

Each handler is a `NodejsFunction` with esbuild bundling (ESM, minify, sourceMap, external `@aws-sdk/*`). The authorizer is bundled separately with the same settings.

---

## Extension Points

### Switching from HS256 to RS256

1. Generate an RSA key pair (or use AWS KMS)
2. Modify `modules/auth/jwt.ts`:
   - `signJwt()`: use `new SignJWT(payload).setProtectedHeader({ alg: 'RS256' }).sign(privateKey)`
   - `verifyJwt()`: use `jwtVerify(token, publicKey, { algorithms: ['RS256'] })`
3. Store the private key in AWS Secrets Manager; expose the public key at a JWKS endpoint
4. The authorizer only needs the public key — it can fetch from the JWKS endpoint and cache in memory

### Adding Refresh Tokens

1. Add a `refreshToken` field to the `google-sign-in` response
2. Store refresh tokens in a new `RefreshTokenRecord` in DynamoDB (PK: `{t}#USER#{userId}`, SK: `REFRESH#{tokenId}`)
3. Add a `POST /api/auth/refresh` handler that validates the refresh token and issues a new JWT
4. Set the refresh token as a separate httpOnly cookie with a longer `Max-Age` (e.g., 30 days)
5. The authorizer does not change — it still only validates access JWTs

### Adding Multi-Tenant Switching

1. Add a `POST /api/auth/switch-tenant` handler
2. The handler verifies the user has a `UserProfileRecord` in the target tenant
3. Issues a new JWT with the updated `tid` claim
4. Returns the new token + sets cookie
5. The `getMe` response should include a `tenants: [{ id, name }]` array (requires querying `PlatformTenantRecord` or a user-level tenant index)

### Adding New Auth Providers (GitHub, Microsoft, etc.)

1. Create a new handler (e.g., `handlers/auth/github-sign-in.ts`)
2. In the auth service, add a new method (e.g., `githubSignIn(code)`) that:
   - Exchanges the OAuth code for an access token with the provider
   - Fetches user info (email, name, avatar) from the provider API
   - Uses the same user upsert logic as `googleSignIn` with a provider-specific user ID (e.g., `github-{id}`)
3. The JWT and authorizer are provider-agnostic — once a Meridian JWT is issued, all downstream code is identical
4. Add the new route to CDK without the authorizer (pre-auth endpoint)

### Adding Authorization Scopes

The authorizer currently injects `plan` into the context. To add fine-grained permissions:

1. Add a `permissions` or `scopes` claim to the JWT
2. Extend `AuthContext` in `shared/auth-context.ts` to include the new field
3. Update the authorizer to pass it through in the context
4. Handlers can check `authContext.scopes.includes('workspace:admin')` before proceeding
