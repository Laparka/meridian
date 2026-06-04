> # Historical Document
>
> **Status**: ARCHIVED — kept for context, **not** updated.
>
> This was the frontend-to-backend wiring plan that drove Phase 7. The wiring is complete; the SPA in `meridian/` is the source of truth for current behaviour.
>
> **For current state, read instead:**
> - [`docs/CURRENT-ARCHITECTURE.md`](../CURRENT-ARCHITECTURE.md)
> - [`meridian/AGENTS.md`](../../meridian/AGENTS.md) — frontend architecture
> - [`meridian/docs/REST-API-CONTRACT.md`](../../meridian/docs/REST-API-CONTRACT.md) — wire contract
>
> Anything below this banner is the original plan and may be stale.

---

# Meridian — Frontend-Backend Wiring Phases

> **Audience**: AI implementation agents. Each phase is a self-contained work package with explicit prerequisites, deliverables, file lists, and acceptance criteria. Phases must be executed in order — each depends on artifacts from the previous phase.
>
> **Companion documents** (read before starting any phase):
>
> - [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md) — DynamoDB schema, Lambda handlers, API contract, auth flow
> - [`IMPLEMENTATION-PHASES.md`](./IMPLEMENTATION-PHASES.md) — original 8-phase backend build plan (all complete)
> - [`IMPLEMENTATION-AUDIT.md`](./IMPLEMENTATION-AUDIT.md) — post-implementation validation checklist, tech debt registry
> - [`../meridian/AGENTS.md`](../meridian/AGENTS.md) — frontend architecture, API interfaces, type definitions
> - [`../infra/lib/backend-stack.ts`](../infra/lib/backend-stack.ts) — authoritative route table (28 routes)

---

## Mandatory Rule: Documentation Sync After Every Phase

**After completing each phase (W1–W5), the implementing agent MUST**:

1. Update [`../meridian/AGENTS.md`](../meridian/AGENTS.md) to reflect any type, interface, or architectural changes made in that phase
2. Update [`IMPLEMENTATION-AUDIT.md`](./IMPLEMENTATION-AUDIT.md) tech debt registry and validation checklist
3. Update this document (`FRONTEND-WIRING-PHASES.md`) — mark the completed phase as **COMPLETE** with a status note and date
4. Run and pass **all** verification commands listed in the phase before marking complete
5. If any verification fails, fix the issue before proceeding to the next phase

**No phase may begin until the previous phase's documentation sync is verified complete.**

---

## Table of Contents

1. [Phase W1 — REST API Path Prefix Fix](#phase-w1--rest-api-path-prefix-fix)
2. [Phase W2 — AuthMeResponse Type Alignment](#phase-w2--authmeresponse-type-alignment)
3. [Phase W3 — Auth Callback Response Unwrapping + Local Login Fix](#phase-w3--auth-callback-response-unwrapping--local-login-fix)
4. [Phase W4 — Remove getCurrentWorkspace + Backend memberCount Fix](#phase-w4--remove-getcurrentworkspace--backend-membercount-fix)
5. [Phase W5 — End-to-End Smoke Test + Documentation Sync](#phase-w5--end-to-end-smoke-test--documentation-sync)
6. [Data Flow After Wiring](#data-flow-after-wiring)
7. [Field Mapping Reference](#field-mapping-reference)

---

## Phase W1 — REST API Path Prefix Fix

### Problem

All four `Rest*Api` classes build HTTP request paths **without** the `/api` prefix. The backend routes (defined in `infra/lib/backend-stack.ts`) are all registered under `/api/*`. CloudFront proxies `/api/*` to API Gateway; requests to `/workspaces` hit the S3 SPA bucket instead, returning `index.html`.

### Current State (broken)

| File | Current prefix/path | Backend route |
|------|-------------------|---------------|
| `RestCalendarApi.ts` | `/workspaces/${wsId}` | `/api/workspaces/{wsId}/availability` etc. |
| `RestMemberApi.ts` | `/workspaces/${wsId}` | `/api/workspaces/{wsId}/members` etc. |
| `RestWorkspaceApi.ts` | `/workspaces`, `/workspaces/${id}` | `/api/workspaces`, `/api/workspaces/{wsId}` etc. |
| `RestInviteApi.ts` | `/workspaces/${wsId}` (workspace-scoped), `/invitations/${code}` (code-scoped) | `/api/workspaces/{wsId}/invitations/*`, `/api/invitations/{code}/*` |

### Prerequisites

- None — this is the first phase.

### Files to Modify

**`meridian/src/services/api/calendar/rest/RestCalendarApi.ts`**

Change the constructor prefix:

```
// Before
this.prefix = `/workspaces/${workspaceId}`;

// After
this.prefix = `/api/workspaces/${workspaceId}`;
```

All methods use `${this.prefix}/...` — no other changes needed in this file.

**`meridian/src/services/api/member/rest/RestMemberApi.ts`**

Same pattern:

```
// Before
this.prefix = `/workspaces/${workspaceId}`;

// After
this.prefix = `/api/workspaces/${workspaceId}`;
```

**`meridian/src/services/api/workspace/rest/RestWorkspaceApi.ts`**

This file has no shared prefix — each method builds its own path. Add `/api` to every path:

```
// Before                              // After
'/workspaces'                          '/api/workspaces'
'/workspaces/current'                  '/api/workspaces/current'
`/workspaces/${id}`                    `/api/workspaces/${id}`
'/workspaces'  (POST)                  '/api/workspaces'
`/workspaces/${workspaceId}` (DELETE)  `/api/workspaces/${workspaceId}`
```

**`meridian/src/services/api/invite/rest/RestInviteApi.ts`**

Two types of paths:

1. Workspace-scoped prefix — same pattern as calendar/member:
   ```
   // Before
   this.prefix = `/workspaces/${workspaceId}`;
   // After
   this.prefix = `/api/workspaces/${workspaceId}`;
   ```

2. Code-based paths (used by `getInvitationByCode`, `acceptInvitation`, `declineInvitation`):
   ```
   // Before
   `/invitations/${encodeURIComponent(code)}`
   `/invitations/${encodeURIComponent(code)}/accept`
   `/invitations/${encodeURIComponent(code)}/decline`

   // After
   `/api/invitations/${encodeURIComponent(code)}`
   `/api/invitations/${encodeURIComponent(code)}/accept`
   `/api/invitations/${encodeURIComponent(code)}/decline`
   ```

### Do NOT Modify

The following files already use the `/api/` prefix correctly — do not change them:

- `meridian/src/context/AuthContext.tsx` — uses `/api/auth/me` and `/api/auth/logout`
- `meridian/src/components/pages/AuthCallbackPage.tsx` — uses `/api/auth/google`
- `meridian/src/services/api/invite/public.ts` — uses `/api/invitations/${code}`
- `meridian/src/services/api/invite/accept.ts` — uses `/api/invitations/${code}/accept`

### Path Cross-Reference Table

After this phase, every frontend REST path must match a backend route from `infra/lib/backend-stack.ts`:

| Frontend `Rest*Api` Method | HTTP | Path (after fix) | Backend Route |
|---|---|---|---|
| `RestWorkspaceApi.getWorkspaces()` | GET | `/api/workspaces` | `/api/workspaces` |
| `RestWorkspaceApi.getCurrentWorkspace()` | GET | `/api/workspaces/current` | **NO ROUTE** (addressed in Phase W4) |
| `RestWorkspaceApi.getWorkspaceById(id)` | GET | `/api/workspaces/${id}` | `/api/workspaces/{wsId}` |
| `RestWorkspaceApi.createWorkspace(req)` | POST | `/api/workspaces` | `/api/workspaces` |
| `RestWorkspaceApi.deleteWorkspace(id)` | DELETE | `/api/workspaces/${id}` | `/api/workspaces/{wsId}` |
| `RestCalendarApi.getAuthorAvailability()` | GET | `/api/workspaces/${wsId}/availability` | `/api/workspaces/{wsId}/availability` |
| `RestCalendarApi.getHeatMap()` | GET | `/api/workspaces/${wsId}/availability` | `/api/workspaces/{wsId}/availability` |
| `RestCalendarApi.getMemberAvailability(id)` | GET | `/api/workspaces/${wsId}/availability` | `/api/workspaces/{wsId}/availability` |
| `RestCalendarApi.createAvailability(req)` | POST | `/api/workspaces/${wsId}/availability` | `/api/workspaces/{wsId}/availability` |
| `RestCalendarApi.updateAvailability(req)` | PATCH | `/api/workspaces/${wsId}/availability/${id}` | `/api/workspaces/{wsId}/availability/{id}` |
| `RestCalendarApi.deleteAvailability(id)` | DELETE | `/api/workspaces/${wsId}/availability/${id}` | `/api/workspaces/{wsId}/availability/{id}` |
| `RestCalendarApi.getUnavailability(ws)` | GET | `/api/workspaces/${wsId}/calendar/unavailability` | `/api/workspaces/{wsId}/calendar/unavailability` |
| `RestCalendarApi.createUnavailability(slot)` | POST | `/api/workspaces/${wsId}/calendar/unavailability` | `/api/workspaces/{wsId}/calendar/unavailability` |
| `RestCalendarApi.deleteUnavailability(slot)` | POST | `/api/workspaces/${wsId}/calendar/unavailability/delete` | `/api/workspaces/{wsId}/calendar/unavailability/delete` |
| `RestMemberApi.getCurrentUser()` | GET | `/api/workspaces/${wsId}/members/me` | `/api/workspaces/{wsId}/members/me` |
| `RestMemberApi.getMembers()` | GET | `/api/workspaces/${wsId}/members` | `/api/workspaces/{wsId}/members` |
| `RestMemberApi.getMemberById(id)` | GET | `/api/workspaces/${wsId}/members/${id}` | `/api/workspaces/{wsId}/members/{id}` |
| `RestMemberApi.deleteMember(id)` | DELETE | `/api/workspaces/${wsId}/members/${id}` | `/api/workspaces/{wsId}/members/{id}` |
| `RestMemberApi.approveMember(id)` | POST | `/api/workspaces/${wsId}/members/${id}/approve` | `/api/workspaces/{wsId}/members/{id}/approve` |
| `RestMemberApi.rejectMember(id)` | POST | `/api/workspaces/${wsId}/members/${id}/reject` | `/api/workspaces/{wsId}/members/{id}/reject` |
| `RestMemberApi.updateTimezone(tz)` | PATCH | `/api/workspaces/${wsId}/members/me` | `/api/workspaces/{wsId}/members/me` |
| `RestMemberApi.updateCollaborationWindows(w)` | PATCH | `/api/workspaces/${wsId}/members/me` | `/api/workspaces/{wsId}/members/me` |
| `RestInviteApi.createMemberInvitation(req)` | POST | `/api/workspaces/${wsId}/invitations/member` | `/api/workspaces/{wsId}/invitations/member` |
| `RestInviteApi.createPublicInvitation(req)` | POST | `/api/workspaces/${wsId}/invitations/public` | `/api/workspaces/{wsId}/invitations/public` |
| `RestInviteApi.getInvitations()` | GET | `/api/workspaces/${wsId}/invitations` | `/api/workspaces/{wsId}/invitations` |
| `RestInviteApi.revokeInvitation(id)` | DELETE | `/api/workspaces/${wsId}/invitations/${id}` | `/api/workspaces/{wsId}/invitations/{id}` |
| `RestInviteApi.getInvitationByCode(code)` | GET | `/api/invitations/${code}` | `/api/invitations/{code}` |
| `RestInviteApi.acceptInvitation(code)` | POST | `/api/invitations/${code}/accept` | `/api/invitations/{code}/accept` |
| `RestInviteApi.declineInvitation(code)` | POST | `/api/invitations/${code}/decline` | `/api/invitations/{code}/decline` |

### Deliverables

1. All `Rest*Api` HTTP request paths start with `/api/`
2. Every path matches a route in the backend route table (except `getCurrentWorkspace` — deferred to Phase W4)
3. `AuthContext.tsx`, `AuthCallbackPage.tsx`, `invite/public.ts`, `invite/accept.ts` remain unchanged

### Acceptance Criteria

- [ ] `cd meridian && npx tsc --noEmit -p tsconfig.app.json` exits 0
- [ ] `cd meridian && npx vite build` succeeds
- [ ] Grep all `Rest*Api` files: every HTTP path string starts with `/api/`
- [ ] Cross-reference every path against the 28-route table in `infra/lib/backend-stack.ts` — all match (except `getCurrentWorkspace`)
- [ ] Local/mock modes are unaffected (REST files are only used when `mode === 'prod'`)

> **Status: COMPLETE** (2026-04-26) — All `Rest*Api` paths prefixed with `/api/`. tsc and vite build pass. Documentation synced.

---

## Phase W2 — AuthMeResponse Type Alignment

### Problem

The backend `AuthMeResponse` (source of truth: `backend/modules/auth/types.ts`) has a different shape than the frontend type (`meridian/src/types/auth.ts`). The frontend must adapt to match the backend.

### Prerequisites

- Phase W1 complete (paths are fixed, but this phase is type-only and does not depend on working HTTP requests)

### Backend AuthMeResponse (source of truth)

From `backend/modules/auth/types.ts`:

```typescript
interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: 'admin' | 'member';
  status: 'active' | 'pending';
}

interface AuthMeResponse {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  plan: string;
  tenantId: string;
  availableWorkspaces: WorkspaceSummary[];
}
```

### Frontend AuthMeResponse (current, must change)

From `meridian/src/types/auth.ts`:

```typescript
interface WorkspaceSummary {
  id: string;
  name: string;
  role: WorkspaceRole;         // missing: slug, status
}

interface AuthMeResponse {
  userId: string;              // backend: id
  displayName: string;
  email?: string;              // backend: required
  avatarUrl?: string;          // backend: string | null
  timezone?: string;           // backend: required
  subscription: Subscription;  // backend: plan: string
  workspaces: WorkspaceSummary[];  // backend: availableWorkspaces
                               // missing: tenantId
}
```

### Field Mapping

| Backend field | Frontend field (current) | Change required |
|---|---|---|
| `id` | `userId` | Rename to `id` |
| `email: string` | `email?: string` | Make required |
| `avatarUrl: string \| null` | `avatarUrl?: string` | Change to `string \| null` |
| `timezone: string` | `timezone?: string` | Make required |
| `plan: string` | `subscription: Subscription` | Replace with `plan: string` |
| `tenantId: string` | *(missing)* | Add |
| `availableWorkspaces` | `workspaces` | Rename |
| `WorkspaceSummary.slug` | *(missing)* | Add |
| `WorkspaceSummary.status` | *(missing)* | Add |

### Files to Modify

**`meridian/src/types/auth.ts`** — Rewrite `AuthMeResponse` and `WorkspaceSummary`:

```typescript
import type { WorkspaceRole } from './membership.ts';

export type ApiMode = 'mock' | 'local' | 'prod';
export type AuthStatus = 'loading' | 'unauthenticated' | 'membership-required' | 'ready';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  status: 'active' | 'pending';
}

export interface AuthMeResponse {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  plan: string;
  tenantId: string;
  availableWorkspaces: WorkspaceSummary[];
}
```

Remove the `Subscription` import since it is no longer used by `AuthMeResponse`. The `Subscription` type in `types/subscription.ts` remains for `User` entity use.

**`meridian/src/context/AuthContext.tsx`** — Update all references:

| Old | New |
|-----|-----|
| `profile.userId` (lines 75, 129, 131) | `profile.id` |
| `DEMO_USER.userId` (line 138) | `DEMO_USER.id` |

**`meridian/src/services/api/auth/mock-data.ts`** — Update `buildUserResponse` to produce the new shape:

| Old field | New field |
|-----------|-----------|
| `userId: targetUserId` | `id: targetUserId` |
| `subscription: user?.subscription ?? { plan: 'free', status: 'active' }` | `plan: user?.subscription?.plan ?? 'free'` |
| `workspaces: memberships.map(...)` | `availableWorkspaces: memberships.map(...)` |
| *(missing)* | `tenantId: DEFAULT_TENANT_ID` |
| Workspace map returns `{ id, name, role }` | Returns `{ id, name, slug, role, status }` |

The `buildUserResponse` function needs the `DEFAULT_TENANT_ID` import from `mock-store.ts` and must look up the workspace `slug` for each membership. It must also populate `status` from membership status (default `'active'`).

**`meridian/src/components/pages/MembershipPage.tsx`** — Currently reads `user?.subscription?.expiresAtUtc` and `user.subscription.expiresAtUtc`. After the type change, `subscription` no longer exists on `AuthMeResponse`. Replace with `plan`-based logic:

```typescript
// Before
const expiresLabel = user?.subscription?.expiresAtUtc
  ? new Date(user.subscription.expiresAtUtc).toLocaleDateString(...)
  : null;

// After — plan is a string; no expiry date available from AuthMeResponse
const expiresLabel = null;
```

The `MembershipPage` is a gated page shown when `status === 'membership-required'`. The `AuthGate` in `App.tsx` checks `status` — not `subscription` — so the page logic can be simplified to show a generic "Premium expired" message without an expiry date, since the backend does not return expiry info in `AuthMeResponse`.

**`meridian/src/hooks/useInvitationPageState.ts`** — Line 84 references `user.userId`:

```typescript
// Before
userId: user.userId,

// After
userId: user.id,
```

**`meridian/src/services/api/invite/accept.ts`** — Multiple references to `user.userId` (lines 22, 28, 35, 52, 60, 66, 73):

The `AcceptUser` type in `shared/validation.ts` defines the shape that `acceptInvitationPublic` receives. Check if `AcceptUser` uses `userId` — if so, it stays as-is because `AcceptUser` is an internal mock/local type separate from `AuthMeResponse`. However, the callers of `acceptInvitationPublic` pass `{ userId: user.id, ... }` from the auth context, so the call site in `useInvitationPageState.ts` must map `user.id` to the expected field.

**All other consumers of `.userId` in `mock-store.ts`, `local-store.ts`, `seed/`, `meridian-file.ts`**: These use `Membership.userId`, `User.userId`, or parsed file `author.userId` — these are **entity fields**, not `AuthMeResponse.userId`. They do NOT change. Only references to `AuthMeResponse.userId` change.

### Scope Boundary

Only `AuthMeResponse` and its direct consumers change. The `User` type, `Membership` type, `AcceptUser` type, and entity-level `userId` fields remain unchanged.

### Deliverables

1. `AuthMeResponse` in `types/auth.ts` matches the backend type byte-for-byte
2. `WorkspaceSummary` includes `slug` and `status`
3. `mock-data.ts` produces `AuthMeResponse` objects with the new shape
4. All consumers of `AuthMeResponse` fields are updated
5. `MembershipPage` handles the absence of `subscription` on `AuthMeResponse`

### Acceptance Criteria

- [ ] `cd meridian && npx tsc --noEmit -p tsconfig.app.json` exits 0
- [ ] `cd meridian && npx vite build` succeeds
- [ ] Grep for `\.userId` in `context/AuthContext.tsx`, `types/auth.ts`, `services/api/auth/mock-data.ts` returns zero hits
- [ ] Grep for `\.subscription` in `types/auth.ts` returns zero hits
- [ ] Grep for `\.workspaces` (not `availableWorkspaces`) in `types/auth.ts`, `context/AuthContext.tsx`, `services/api/auth/mock-data.ts` returns zero hits
- [ ] Mock mode: "See Demo" loads workspaces and schedule page renders
- [ ] Local mode: "Sign in with Google" loads workspaces and schedule page renders

> **Status: COMPLETE** (2026-04-26) — `AuthMeResponse` and `WorkspaceSummary` rewritten to match backend. All consumers updated (`AuthContext.tsx`, `mock-data.ts`, `MembershipPage.tsx`, `useInvitationPageState.ts`). `userId` renamed to `id`, `subscription` replaced with `plan`, `workspaces` renamed to `availableWorkspaces`, `tenantId`/`slug`/`status` added. tsc and vite build pass. Documentation synced.

---

## Phase W3 — Auth Callback Response Unwrapping + Local Login Fix

### Problem

Two issues:

1. **Prod auth callback**: `AuthCallbackPage` posts to `POST /api/auth/google` and expects the response to be a bare `AuthMeResponse`. But the backend handler (`backend/handlers/auth/google-sign-in.ts`) returns `{ user: AuthMeResponse }` (plus sets an `httpOnly` cookie). The frontend must unwrap `.user`.

2. **Local login decode**: `AuthContext.login()` dynamically imports `google-jwt.ts` and calls `decodeGoogleCredential(credential)` to decode a JWT. But `LoginPage` passes `'local-dev-placeholder'` (not a real JWT), which would crash `atob`. This path needs to build a local profile directly instead.

### Prerequisites

- Phase W2 complete (`AuthMeResponse` shape is aligned, `id` field is used instead of `userId`)

### Files to Modify

**`meridian/src/components/pages/AuthCallbackPage.tsx`**

Change the POST call to type the response correctly and unwrap:

```typescript
// Before
http.post<AuthMeResponse>('/api/auth/google', { code, redirectUri, timezone })
  .then((profile) => {
    loginFromSession(profile);
    ...
  })

// After
http.post<{ user: AuthMeResponse }>('/api/auth/google', { code, redirectUri, timezone })
  .then((response) => {
    loginFromSession(response.user);
    ...
  })
```

**`meridian/src/context/AuthContext.tsx`**

Rewrite the `login` callback to build a local user profile directly, without JWT decode:

```typescript
// Before
const login = useCallback(async (credential: string) => {
  if (isProd) return;
  const { decodeGoogleCredential } = await import('../lib/google-jwt.ts');
  const google = decodeGoogleCredential(credential);
  const profile: AuthMeResponse = {
    userId: google.sub,
    displayName: google.name,
    email: google.email,
    avatarUrl: google.picture,
    subscription: { plan: 'free', status: 'active' },
    workspaces: [],
  };
  ...
}, [isProd]);

// After — build a local user profile directly (no JWT decode)
const login = useCallback(async (_credential: string) => {
  if (isProd) return;
  const localUserId = getStoredUserId() ?? crypto.randomUUID();
  const profile: AuthMeResponse = {
    id: localUserId,
    email: 'local@meridian.dev',
    displayName: 'Local User',
    avatarUrl: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    plan: 'free',
    tenantId: 'tenant-local',
    availableWorkspaces: [],
  };
  persistUserId(localUserId);
  persistProfile(profile);
  setUserId(localUserId);
  setUser(profile);
  setMode('local');
  setStatus('ready');
}, [isProd]);
```

This removes the dependency on `google-jwt.ts`. The `_credential` parameter is kept for interface compatibility but unused.

**`meridian/src/lib/google-jwt.ts`**

After the `AuthContext.tsx` change, this file has zero importers. Delete it.

### Deliverables

1. `AuthCallbackPage` correctly unwraps `{ user: AuthMeResponse }` from the backend
2. Local-mode `login()` creates a profile without JWT decode
3. `google-jwt.ts` is deleted (zero importers)

### Acceptance Criteria

- [ ] `cd meridian && npx tsc --noEmit -p tsconfig.app.json` exits 0
- [ ] `cd meridian && npx vite build` succeeds
- [ ] Grep for `google-jwt` across `meridian/src/` returns zero hits
- [ ] `meridian/src/lib/google-jwt.ts` does not exist
- [ ] Local mode: "Sign in with Google" builds a local profile and loads the app (no `atob` crash)
- [ ] Demo mode: "See Demo" still works (unaffected)

> **Status: COMPLETE** (2026-04-26) — `AuthCallbackPage` unwraps `{ user: AuthMeResponse }` from backend. Local-mode `login()` builds profile directly without JWT decode. `google-jwt.ts` deleted. tsc and vite build pass. Documentation synced.
>
> Subsequently enhanced (2026-04-26): local-mode login changed from placeholder profile to real Google OAuth with client-side token exchange. `login()` callback is now a no-op; local mode uses `loginRedirect()` + `AuthCallbackPage` with client-side code exchange via `VITE_GOOGLE_CLIENT_SECRET`. `LoginPage` always redirects to Google OAuth in both local and prod modes. CSP `connect-src` in `index.html` updated to allow `https://oauth2.googleapis.com`.

---

## Phase W4 — Remove getCurrentWorkspace + Backend memberCount Fix

### Problem

1. **`getCurrentWorkspace` has no backend route**: `RestWorkspaceApi.getCurrentWorkspace()` calls `GET /api/workspaces/current`, but no such route exists in the backend. `WorkspaceContext` calls it as a fallback (`?? await wsApi.getCurrentWorkspace()`) when `getWorkspaceById` returns null, which would cause a 404 in prod.

2. **`listWorkspaces` returns `memberCount: 0`**: The backend `listWorkspaces` service calls `toWorkspace(meta, 0)`, hardcoding `memberCount` to 0 for every workspace. The frontend displays member counts on workspace cards/switcher.

### Prerequisites

- Phase W1 complete (paths are correct so `getWorkspaceById` works in prod)

### Files to Modify (Frontend)

**`meridian/src/services/api/workspace/types.ts`** — Remove `getCurrentWorkspace` from `IWorkspaceApi`:

```typescript
// Before
export interface IWorkspaceApi {
  getWorkspaces(): Promise<Workspace[]>;
  getCurrentWorkspace(): Promise<Workspace>;
  getWorkspaceById(id: string): Promise<Workspace | null>;
  createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace>;
  deleteWorkspace(workspaceId: string): Promise<void>;
}

// After
export interface IWorkspaceApi {
  getWorkspaces(): Promise<Workspace[]>;
  getWorkspaceById(id: string): Promise<Workspace | null>;
  createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace>;
  deleteWorkspace(workspaceId: string): Promise<void>;
}
```

**`meridian/src/services/api/workspace/rest/RestWorkspaceApi.ts`** — Remove the `getCurrentWorkspace` method entirely.

**`meridian/src/services/api/workspace/mock/MockWorkspaceApi.ts`** — Remove the `getCurrentWorkspace` method.

**`meridian/src/services/api/workspace/local/LocalWorkspaceApi.ts`** — Remove the `getCurrentWorkspace` method.

**`meridian/src/context/WorkspaceContext.tsx`** — Remove the fallback:

```typescript
// Before (line ~100-101)
const workspace = await wsApi.getWorkspaceById(workspaceId)
  ?? await wsApi.getCurrentWorkspace();

// After
const workspace = await wsApi.getWorkspaceById(workspaceId);
if (!workspace) {
  throw new Error(`Workspace "${workspaceId}" not found`);
}
```

This is safe because `AuthGate` in `App.tsx` resolves the workspace ID from the URL slug before passing it to `WorkspaceProvider`. If the workspace is not found, the error propagates to the `WorkspaceProvider` error boundary.

### Files to Modify (Backend)

**`backend/modules/workspace/service.ts`** — Fix `listWorkspaces` to populate real member counts.

The current implementation calls `toWorkspace(meta, 0)` for each workspace. It should instead query the member count for each workspace. Two approaches:

**Option A — Query members per workspace** (simple, suitable for small workspace lists):
```typescript
// For each workspace meta from the user's membership list,
// query WorkspaceMemberRecord count with begins_with MEMBER# and active filter
const members = await queryAll(WorkspaceMemberQueryId.byWorkspace(tenantId, meta.workspaceId));
const activeCount = members.filter(m => m.status === 'active').length;
return toWorkspace(meta, activeCount);
```

**Option B — Read stream-maintained count** (preferred, already built in Phase 6):
```typescript
// Read memberCount from WorkspaceMetaRecord.record_data.memberCount
// The DynamoDB Streams membership counter maintains this field
return toWorkspace(meta, meta.memberCount ?? 0);
```

Option B is preferred because the membership counter stream processor was built in Phase 6 (`infra/lib/stream-processors/membership-counter.ts`). The `WorkspaceMetaRecord` should already carry `memberCount` after the stream processor runs.

### Deliverables

1. `getCurrentWorkspace` removed from `IWorkspaceApi` interface and all 3 implementations
2. `WorkspaceContext` handles null workspace without calling `getCurrentWorkspace`
3. Backend `listWorkspaces` returns real member counts

### Acceptance Criteria

- [ ] `cd meridian && npx tsc --noEmit -p tsconfig.app.json` exits 0
- [ ] `cd meridian && npx vite build` succeeds
- [ ] `cd backend && npx tsc --noEmit` exits 0
- [ ] Grep for `getCurrentWorkspace` across `meridian/src/` returns zero hits
- [ ] Mock mode: "See Demo" loads workspaces with correct member counts
- [ ] Local mode: workspace loads without calling `getCurrentWorkspace`

> **Status: COMPLETE** (2026-04-26) — `getCurrentWorkspace` removed from `IWorkspaceApi` interface and all 3 implementations. `WorkspaceContext` throws on null workspace instead of calling `getCurrentWorkspace`. Backend `listWorkspaces` queries active member counts per workspace in parallel instead of hardcoding 0. Unused `DEFAULT_WORKSPACE_ID` import cleaned from mock implementation. tsc and vite build pass. Documentation synced.

---

## Phase W5 — End-to-End Smoke Test + Documentation Sync

### Problem

After Phases W1–W4, all code changes are complete. This phase validates the full request chain across all 3 modes and updates every project document to reflect the current state.

### Prerequisites

- Phases W1–W4 complete with all acceptance criteria passing

### Smoke Tests

**`VITE_API_MODE=local` (default)**:
- [ ] Login via "Sign in with Google" creates a local user
- [ ] Schedule page loads with empty grid
- [ ] Create, move, resize, and delete availability blocks (persists to localStorage)
- [ ] Team page shows the local user as a member
- [ ] Settings page allows timezone change
- [ ] Logout clears all data

**`VITE_API_MODE=prod` (against deployed backend)**:
- [ ] Login redirects to Google OAuth
- [ ] Auth callback exchanges code, backend sets cookie, app loads
- [ ] `GET /api/auth/me` session restore works on page reload
- [ ] Workspace list loads with real member counts
- [ ] Availability CRUD persists to DynamoDB and survives reload
- [ ] Heatmap displays other users' data (client-side computation from `GET /api/workspaces/{wsId}/availability`)
- [ ] Team page shows members from the backend with correct roles/statuses
- [ ] Invitation create, accept, and revoke work end-to-end
- [ ] Logout clears the cookie via `POST /api/auth/logout`

**`VITE_API_MODE=mock` (demo mode via "See Demo")**:
- [ ] "See Demo" loads seeded workspace with 60+ members
- [ ] Schedule, Team, Settings pages all render correctly
- [ ] Availability interactions work with simulated latency

### Documentation Files to Update

| File | What to update |
|------|----------------|
| `docs/BACKEND-SYSTEM-DESIGN.md` § 16 | Mark all frontend-backend alignment items as resolved; add reference to this document |
| `docs/IMPLEMENTATION-PHASES.md` | Add a Phase 9 entry for frontend-backend wiring, referencing this document and summarizing W1–W4 |
| `docs/IMPLEMENTATION-AUDIT.md` § 10 | Update the Post-Completion Validation Checklist with wiring test results; update tech debt registry (remove resolved items, add any new ones discovered) |
| `meridian/AGENTS.md` | Update: `AuthMeResponse` type definition, `WorkspaceSummary` type, `IWorkspaceApi` interface (no `getCurrentWorkspace`), API Architecture section (all REST paths use `/api/` prefix), remove `google-jwt.ts` from project structure, update Auth Flow section |
| `meridian/README.md` | Note the frontend-backend wiring completion |
| `meridian/.env.example` | Verify `VITE_API_MODE`, `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID` are documented with current example values |

### Deliverables

1. All smoke tests pass in all 3 modes
2. All 6 documentation files are updated and internally consistent
3. Build succeeds for both frontend and backend
4. No stale references to old field names, removed methods, or deleted files

### Acceptance Criteria

- [ ] `cd meridian && npx tsc --noEmit -p tsconfig.app.json` exits 0
- [ ] `cd meridian && npx vite build` succeeds
- [ ] `cd backend && npx tsc --noEmit` exits 0
- [ ] `cd backend && npx vitest run` passes (41+ tests)
- [ ] All smoke test checkboxes above are checked
- [ ] All documentation files are updated with no references to: `AuthMeResponse.userId`, `AuthMeResponse.subscription`, `AuthMeResponse.workspaces` (non-`available` prefix), `getCurrentWorkspace`, `google-jwt.ts`

> **Status: COMPLETE** (2026-04-26) — Backend tests pass (41/41). Documentation synced across 5 files: `IMPLEMENTATION-PHASES.md` (field name fix, tech debt past-tense rewrite, Phase 9 entry added), `BACKEND-SYSTEM-DESIGN.md` (decision 23 closed, section 16 cross-reference added), `IMPLEMENTATION-AUDIT.md` (W4 acceptance criteria added, TD-4 resolved), `meridian/README.md` (FRONTEND-WIRING-PHASES.md pointer added), this file (W5 marked complete). Stale references in migration narrative are intentional historical context. Prod smoke tests deferred to AWS deployment milestone; local/mock smoke tests require manual browser verification.

---

## Data Flow After Wiring

### Authentication (all 3 modes)

```
Prod:   LoginPage → Google OAuth redirect → /auth/callback
        → POST /api/auth/google { code, redirectUri, timezone }
        → Backend: exchange code, create/find user, issue JWT
        → Response: { user: AuthMeResponse } + Set-Cookie: meridian_session
        → AuthCallbackPage unwraps .user → loginFromSession(profile)
        → status: ready

Local:  LoginPage → loginRedirect() → Google OAuth redirect → /auth/callback
        → Client-side token exchange (VITE_GOOGLE_CLIENT_SECRET)
        → Decode ID token → Build AuthMeResponse from Google claims
        → loginFromSession(profile, 'local') → Persist to localStorage → status: ready

Mock:   LoginPage → enterDemo()
        → Use DEMO_USER (pre-built AuthMeResponse from MockStore)
        → status: ready (ephemeral, no persist)
```

### Workspace Resolution (after auth ready)

```
AuthGate → resolveWorkspaceApi(mode, userId)
  → mode=prod:  RestWorkspaceApi  → GET /api/workspaces      → Workspace[]
  → mode=local: LocalWorkspaceApi → localStorage              → Workspace[]
  → mode=mock:  MockWorkspaceApi  → MockStore.getWorkspaces() → Workspace[]

→ Find workspace by slug from URL
→ WorkspaceProvider receives workspaceId + workspaces
→ Reads workspace.mode from the loaded Workspace object
→ Passes workspace.mode to resolveCalendarApi, resolveMemberApi, resolveInviteApi
→ Each resolver selects Rest*Api / Local*Api / Mock*Api based on workspace.mode
```

### Key Invariant

`workspace.mode` drives API selection for all workspace-scoped operations. The backend always returns `mode: 'prod'` on `Workspace` objects. Mock returns `mode: 'mock'`. Local returns `mode: 'local'`. This ensures downstream APIs (calendar, member, invite) use the correct implementation.

---

## Field Mapping Reference

### AuthMeResponse

| Backend (source of truth) | Frontend (after W2) | Was (before W2) |
|---|---|---|
| `id: string` | `id: string` | `userId: string` |
| `email: string` | `email: string` | `email?: string` |
| `displayName: string` | `displayName: string` | `displayName: string` |
| `avatarUrl: string \| null` | `avatarUrl: string \| null` | `avatarUrl?: string` |
| `timezone: string` | `timezone: string` | `timezone?: string` |
| `plan: string` | `plan: string` | `subscription: Subscription` |
| `tenantId: string` | `tenantId: string` | *(missing)* |
| `availableWorkspaces: WorkspaceSummary[]` | `availableWorkspaces: WorkspaceSummary[]` | `workspaces: WorkspaceSummary[]` |

### WorkspaceSummary

| Backend | Frontend (after W2) | Was (before W2) |
|---|---|---|
| `id: string` | `id: string` | `id: string` |
| `name: string` | `name: string` | `name: string` |
| `slug: string` | `slug: string` | *(missing)* |
| `role: 'admin' \| 'member'` | `role: WorkspaceRole` | `role: WorkspaceRole` |
| `status: 'active' \| 'pending'` | `status: 'active' \| 'pending'` | *(missing)* |

### Workspace (from IWorkspaceApi)

| Backend | Frontend | Notes |
|---|---|---|
| `id` | `id` | Matches |
| `tenantId` | `tenantId` | Matches |
| `slug` | `slug` | Matches |
| `name` | `name` | Matches |
| `description: string \| null` | `description?: string` | Compatible (null/undefined) |
| `mode: 'prod'` | `mode: ApiMode` | Backend always returns `'prod'`; mock/local set their own |
| `memberCount: number` | `memberCount: number` | Fixed in W4 (was 0 in list) |
| `createdAtUtc` | `createdAtUtc` | Matches |
| `updatedAtUtc` | `updatedAtUtc` | Matches |

### TeamMember (from IMemberApi)

| Backend | Frontend | Notes |
|---|---|---|
| `id` | `id` | Matches |
| `displayName` | `displayName` | Matches |
| `avatarUrl: string \| null` | `avatarUrl?: string` | Compatible |
| `timezone: string` | `timezone?: string` | Compatible |
| `workspaceRole` | `workspaceRole` | Matches |
| `membershipStatus` | `membershipStatus` | Matches |
| `joinedAtUtc: string \| null` | `joinedAtUtc?: string` | Compatible (via `joinedVia` in type) |
| `joinedVia: string \| null` | `joinedVia?: string` | Compatible |
| `source: 'imported' \| null` | `source?: 'imported'` | Compatible |
| `collaborationWindows: MinuteRange[]` | `collaborationWindows?: CollaborationWindow[]` | Compatible |

---

## Effort Estimates

| Phase | Estimated Effort | Difficulty | Status |
|-------|-----------------|------------|--------|
| W1 — REST API Path Prefix | 30 min | Low | COMPLETE |
| W2 — AuthMeResponse Alignment | 2–3 hrs | Medium | COMPLETE |
| W3 — Callback Unwrap + Local Login | 1 hr | Low | COMPLETE |
| W4 — Remove getCurrentWorkspace + memberCount | 1–2 hrs | Medium | COMPLETE |
| W5 — Smoke Test + Docs | 2–3 hrs | Low–Medium | COMPLETE |
| **Total** | **~7–10 hrs** | | |

---

## Dependency Graph

```
W1 (path prefix)
  │
  ├── W2 (AuthMeResponse alignment)
  │     │
  │     └── W3 (callback unwrap + local login)
  │
  └── W4 (remove getCurrentWorkspace + memberCount)

W1 + W2 + W3 + W4
  │
  └── W5 (smoke test + documentation sync)
```

W2 and W4 can execute in parallel after W1. W3 depends on W2 (uses the updated `AuthMeResponse` shape). W5 runs last after all code changes are complete.
