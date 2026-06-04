# Workspace Identity & Invitation System — Phased Plan

> **Historical document.** All phases below are complete (✅). The data model and file structure described in Post-Phase 4 have since been refactored:
>
> - `TenantData` / `WorkspaceData` / `MemberEntry` shared types → replaced by `MockStore` (flat `Map` collections) and `LocalStore` (per-collection localStorage keys). See `AGENTS.md` for current architecture.
> - `mock/tenant.ts` and `mock/workspaces/*.ts` → replaced by `mock-store.ts` + `mock/seed/*.ts` (isolated seed files per entity).
> - `local/local-tenant.ts` → replaced by `local/local-store.ts` (same interface as MockStore).
> - `hash-routing.ts` → replaced by modular routing system in `lib/routing/`.
> - `Invitation.workspaceName`, `inviterName`, `acceptedMembers` denormalized fields → removed from the type; the store provides them via `resolveWorkspaceInvitationInfo()` joins.
>
> This document is preserved for architectural decision context and lessons learned. For the current state, see [`AGENTS.md`](../../AGENTS.md).

This plan covers the evolution from the current flat workspace model to a
tenant-aware, slug-routed workspace with a full invitation system. Each phase
produces a working, testable state and clear deliverables that subsequent
phases depend on.

---

## Table of Contents

0. [Architecture Principles](#architecture-principles)
1. [Phase 1 — Workspace Identity Model](#phase-1--workspace-identity-model) ✓
2. [Phase 2 — Slug-Based URL Routing](#phase-2--slug-based-url-routing) ✓
3. [Phase 3 — Invitation Data Model & API](#phase-3--invitation-data-model--api) ✓
4. [Phase 4 — Public Route Support & Invitation Landing](#phase-4--public-route-support--invitation-landing) ✓
5. [Post-Phase 4 — Unified Data Store](#post-phase-4--unified-data-store) ✓
6. [Phase 5 — Admin Invitation UI](#phase-5--admin-invitation-ui) ✓
7. [Phase 6 — Accept / Decline Flow](#phase-6--accept--decline-flow) ✓
8. [Appendix — Invitation Link Encoding](#appendix--invitation-link-encoding)

---

## Architecture Principles

All code across every phase must follow these principles. They were
established during Phase 1 and validated across all completed phases.

### SOLID

- **Single Responsibility**: Each function and module does one thing.
  `toSlug()` only converts names to slugs. `LocalWorkspaceApi` only manages
  workspace persistence. No utility function should know about UI concerns
  or vice versa.
- **Open/Closed**: Type extensions are additive — new fields are added, no
  existing fields are removed or renamed. Downstream code that only reads
  existing fields continues to work without modification.
- **Liskov Substitution**: All implementations of the same interface (local,
  mock, REST) must return objects with the same shape and obey the same
  behavioral contract. Any code consuming the interface must work identically
  regardless of which implementation is behind it.
- **Interface Segregation**: Interfaces remain stable within a phase — no
  unnecessary methods are added. Consumers only depend on the methods they use.
- **Dependency Inversion**: Concrete implementations depend on abstractions
  (interfaces, types), not the other way around. Core modules (context, lib)
  never import from implementation layers.

### Object-Oriented Design

- **Encapsulation**: API classes keep storage keys and internal state
  `private readonly`. External code interacts only through the interface.
- **Cohesion**: Each class groups related data and behavior. Shared logic
  is delegated to pure functions (e.g., `toSlug`), keeping classes focused.
- **Favor composition over inheritance**: Implementations are independent
  classes satisfying a shared interface. No base classes.
- **Information hiding**: Constructors are the only configuration entry point.
  No public setters, no mutable shared state. Factory functions are the only
  exports — classes remain unexported.

### Data Ownership & Dependency Direction

These rules prevent the architectural violations discovered during Phase 1:

- **Implementation data stays in the implementation layer.** Mock seed data,
  local defaults, and hardcoded IDs live inside `services/api/`. They never
  leak into `lib/`, `context/`, or `types/`.
- **Core modules discover data from APIs, never define it.** Tenant IDs,
  workspace IDs, and user data come from API responses. Core code reads
  values from `Workspace.tenantId`, not from a `DEFAULT_TENANT_ID` constant.
- **No shared identity constants in core.** Each implementation defines its
  own defaults internally. The local layer uses `'public'` as its tenant ID;
  the mock layer defines `MOCK_TENANT_ID`. These are private to their layer.
  If the real backend uses a different value, nothing in core needs to change.
- **Mock/auth data is owned by the API layer.** `MOCK_USER` lives in
  `services/api/auth/mock-data.ts`, not in `AuthContext`. Auth context
  imports from the auth API layer. Impl-to-impl references within the API
  layer (e.g., auth mock data importing workspace mock data) are correct.
- **The resolver is the only switch point.** `resolveXxxApi()` is the single
  place where the implementation is chosen. All consumer code is unaware of
  which implementation is active. Adding a new implementation means adding
  one branch to the resolver — zero changes to UI, context, or hooks.

### Production-Readiness of Mock & Local APIs

Mock and local implementations are production code, not throwaway stubs:

- **Same data shape**: Mock and local both use the shared `TenantData` model
  (`services/api/shared/types.ts`). The same `TenantData > WorkspaceData >
  MemberEntry` hierarchy is used in both providers. Mock populates it from
  seed files in memory; local persists it as a single JSON object in
  localStorage.
- **Same behavioral contract**: If `getWorkspaceById(id)` returns `null` for
  an unknown ID in REST, local and mock do the same. Error cases, edge cases,
  and return types are consistent across all implementations.
- **Seamless backend transition**: When the real backend arrives, the only new
  file is the REST implementation. The interface, types, resolver, context
  wiring, and all UI code remain unchanged.
- **Export/import ready**: The local `TenantData` object can be exported via
  `JSON.stringify(getLocalTenant(userId))` and restored with
  `setLocalTenant(userId, JSON.parse(blob))`, enabling state transfer between
  sessions or devices.

### Additional Standards

- No magic strings — hardcoded values are replaced with named constants or
  computed values, but those constants live in the implementation layer.
- Pure functions (`toSlug`, `encodeInviteLink`, `verifyInviteSignature`) must
  have no side effects and be trivially testable.
- The TypeScript compiler (`npx tsc --noEmit`) is the primary correctness
  check — intentional type changes surface all affected sites at compile time.

---

## Phase 1 — Workspace Identity Model

### Goal

Every workspace has a UUID `id`, a `tenantId`, and a human-readable `slug`.
All existing code continues to work with the new model. Data migration handles
the transition from the legacy `'default'` ID.

### Depends on

Nothing — this is the foundation.

### Design Decisions

- `tenantId` is always `'public'` for now. Future iterations introduce
  org-scoped tenants with GUID IDs.
- `slug` is auto-generated from workspace name on creation
  (`"My Workspace"` → `"my-workspace"`). Editing the slug is deferred.
- Slug uniqueness within a tenant is enforced at creation time. In local mode
  this is best-effort (no backend to check against); in prod mode the backend
  enforces it.
- `id` is a UUID generated via `crypto.randomUUID()`.

### Type Change

```typescript
// types/workspace.ts
interface Workspace {
  id: string;            // UUID — globally unique
  tenantId: string;      // 'public' for now, GUID for org tenants
  slug: string;          // URL-safe, unique within tenant
  name: string;
  description?: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}
```

### Files Changed

| File | Change |
|------|--------|
| `types/workspace.ts` | Add `tenantId`, `slug` fields |
| `lib/slug.ts` | **New** — `toSlug()` pure utility |
| `lib/storage-keys.ts` | Bump `LOCAL_SCHEMA_VERSION` to trigger migration |
| `services/api/workspace/local/LocalWorkspaceApi.ts` | Generate UUID `id`, derive `slug` from name, set `tenantId: 'public'` (inlined, not from core). Replace hardcoded `'default'`. |
| `services/api/workspace/mock/data.ts` | Update seed workspaces with UUID ids, slugs. Define `MOCK_TENANT_ID = 'public'` locally — not imported from core. |
| `services/api/calendar/mock/data.ts` | Replace hardcoded `'default'` with `DEFAULT_WORKSPACE_ID` imported from workspace mock data |
| `services/api/calendar/local/LocalCalendarApi.ts` | Use `private readonly workspaceId` from constructor instead of hardcoded `'default'` |
| `services/api/auth/mock-data.ts` | **New** — `MOCK_USER` constant, imports `DEFAULT_WORKSPACE_ID` from workspace mock data (impl-to-impl reference) |
| `context/AuthContext.tsx` | Import `MOCK_USER` from `services/api/auth/mock-data.ts`. No longer references workspace mock data directly. |
| `services/api/local/storage.ts` | No code changes — existing `ensureSchemaVersion` handles migration via version bump |

### Phase 1 Lessons Learned

These issues were identified and corrected during implementation. They are
documented here to prevent the same patterns in future phases.

1. **Core must not import from implementation layers.** The initial
   implementation had `AuthContext` (a core module in `context/`) importing
   `DEFAULT_WORKSPACE_ID` from `services/api/workspace/mock/data.ts`. This
   was corrected by creating `services/api/auth/mock-data.ts` to hold
   `MOCK_USER` — keeping the dependency within the API layer.

2. **No shared identity constants in core.** `DEFAULT_TENANT_ID = 'public'`
   was initially placed in `lib/storage-keys.ts`. This assumed the frontend
   owns the tenant ID, which is a backend concern. The fix was to remove it
   from core and inline `'public'` in each implementation that needs it.
   When the real backend arrives, it returns tenant IDs in API responses —
   core code never hardcodes them.

3. **Impl-to-impl references are acceptable.** Auth mock data importing
   workspace mock data (`DEFAULT_WORKSPACE_ID`) is correct: both live in
   `services/api/` and both are mock-mode-specific. The boundary is
   core vs. implementation, not between implementations.

### Slug Generation Utility

New pure function in `lib/slug.ts`:

```typescript
function toSlug(name: string): string
// "My Workspace"    → "my-workspace"
// "Acme Engineering" → "acme-engineering"
// "  Héllo Wörld  " → "hello-world"
// Strips non-alphanumeric, lowercases, collapses hyphens, trims
```

### Deliverables

- [x] `Workspace` type has `id` (UUID), `tenantId`, `slug`
- [x] `toSlug()` utility
- [x] Local mode creates workspaces with UUID + auto-slug
- [x] Mock seed data uses UUID ids + slugs + `tenantId: 'public'`
- [x] Schema version bump migrates localStorage cleanly
- [x] `npx tsc --noEmit` passes — all consumers of `Workspace` compile
- [x] `MOCK_USER` extracted to `services/api/auth/mock-data.ts`
- [x] No core-to-implementation imports — dependency direction enforced
- [x] No shared identity constants in core — tenant ID is an implementation detail

### What still works after this phase

Everything compiles and runs. URLs still use the `id` field (now a UUID
instead of `'default'`), which is ugly but functional. Phase 2 fixes the URLs.

---

## Phase 2 — Slug-Based URL Routing

### Goal

Browser URLs use the workspace slug (`/workspaces/my-workspace/schedule`).
`AuthGate` resolves the slug to a `Workspace` object and passes the UUID `id`
downstream. All code below `AuthGate` — contexts, hooks, API calls — continues
to use UUIDs. The slug ↔ UUID translation is confined to two files.

### Depends on

Phase 1 (workspaces have slugs).

### Design

```
URL: /workspaces/{slug}/{tab}
                   │
          AuthGate resolves slug → Workspace
                   │
          WorkspaceProvider receives workspace.id (UUID)
                   │
          All downstream code uses UUID
```

Only two files know about slugs:
1. `lib/hash-routing.ts` — builds and parses slug-based URLs
2. `App.tsx` (`AuthGate`) — resolves slug to workspace

### Files Changed

| File | Change |
|------|--------|
| `lib/hash-routing.ts` | `AppRoute.workspaceId` renamed to `workspaceSlug`. `parseRoute()` returns `workspaceSlug`. `navigateTo(slug, tab)` and `replaceTo(slug, tab)` accept slug parameter. |
| `App.tsx` (`AuthGate`) | Added `useRef<Workspace[]>` for workspace lookup. Resolve effect matches by `w.slug`. `handleSwitchWorkspace` looks up slug via ref. localStorage stores slug. |
| `components/layout/AppShell.tsx` | `navigateTo(workspace.id, tab)` changed to `navigateTo(workspace.slug, tab)`. Dependency updated to `[workspace.slug]`. |
| `context/WorkspaceContext.tsx` | `replaceTo(workspace.id, tab)` changed to `replaceTo(workspace.slug, tab)`. The full `Workspace` object was already available — no new context fields needed. |
| `components/layout/TopNavBar.tsx` | **No changes.** Workspace switcher still passes UUID via `onSwitch(ws.id)`. AuthGate handles the slug translation via the ref. |

### `AppRoute` type change

```typescript
// Before
interface AppRoute {
  workspaceId: string | null;
  tab: NavTab;
  invalid: boolean;
}

// After
interface AppRoute {
  workspaceSlug: string | null;
  tab: NavTab;
  invalid: boolean;
}
```

### Last-workspace persistence

Currently stores `workspace.id` in localStorage. Change to store `slug`
(since the URL is slug-based and this value is used to build the redirect URL
on `/`). Key: `LOCAL_KEYS.lastWorkspace(userId)`.

### Design Decisions (refined during implementation)

- **Slug is always required for workspace URLs.** If the URL has a slug
  that doesn't match any workspace in the user's list within the current
  tenant, it is a hard `NotFoundError` — no fallback to a default workspace.
- **`/workspaces/` without a slug** is not an error. It means "no workspace
  selected" — AuthGate loads the user's workspaces, tries the last-used slug
  from localStorage, and falls back to `workspaces[0].slug`. Same as `/`.
- **No workspaces at all** still redirects to `/create-workspace` (unchanged
  from the existing `no-workspaces` step in `WsPhase`).
- **`useRef` pattern for workspace lookup.** `handleSwitchWorkspace` receives
  a UUID from `TopNavBar` but needs the slug for the URL. A
  `useRef<Workspace[]>` holds the current workspace list (updated in the
  resolve effect), avoiding `wsPhase` as a `useCallback` dependency and
  preventing unnecessary `WorkspaceProvider` re-renders.
- **No schema version bump needed.** localStorage stores a slug now instead
  of a UUID. A stale UUID from before Phase 2 simply won't match any slug,
  so the fallback to `workspaces[0].slug` applies on the root `/` route.

### Deliverables

- [x] URLs are `/workspaces/{slug}/{tab}`
- [x] `parseRoute()` returns `workspaceSlug`
- [x] `AuthGate` resolves slug → UUID via workspace list
- [x] `navigateTo` / `replaceTo` accept slug
- [x] All downstream code still receives UUID — no API changes
- [x] Last-workspace localStorage stores slug
- [x] Invalid slug → `NotFoundError` (existing 404 flow)
- [x] `npx tsc --noEmit` passes

### Phase 2 Lessons Learned

1. **Slug confinement held as designed.** Only `hash-routing.ts` and
   `App.tsx` (AuthGate) know about slugs. Every other file — contexts,
   hooks, API calls, TopNavBar — continues to operate on UUIDs without
   modification. This validates the design principle of confining URL
   concerns to the routing boundary.

2. **Existing context already had the data.** `WorkspaceContext` exposes the
   full `Workspace` object (including `.slug`), so `WorkspaceProvider` and
   `AppShell` needed only a one-line change from `.id` to `.slug`. No new
   context fields or prop threading was required.

3. **Ref pattern avoids cascading re-renders.** Using `useRef<Workspace[]>`
   instead of adding `wsPhase` to `handleSwitchWorkspace`'s dependency array
   keeps the callback identity stable. Since `WorkspaceProvider` receives
   `onSwitchWorkspace` as a prop and includes it in its `useEffect`
   dependency list, a changing callback identity would cause full workspace
   re-initialization on every workspace list change.

4. **TopNavBar required zero changes.** The switcher passes UUIDs to
   `switchWorkspace`, and AuthGate translates to slugs internally. This
   confirms the pattern: UI components identify objects by UUID, and the
   routing boundary translates.

### What still works after this phase

Full app works with human-readable URLs. Schedule, Team, and all other pages
function identically. The workspace switcher, back/forward navigation, and
deep links all use slugs.

> **Note**: `hash-routing.ts` was replaced by the modular routing system in
> Phase 4. See Phase 4 for the current routing architecture.

---

## Phase 3 — Invitation Data Model & API

### Goal

The `Invitation` type and `IInviteApi` interface exist with local and mock
implementations. Invitations can be created, listed, revoked, and resolved
by code programmatically. No UI yet — this phase builds the data layer.

### Depends on

Phase 1 (workspaces have UUID ids and tenantId).

### Types (as implemented)

```typescript
// types/invitation.ts

type InvitationStatus = 'active' | 'accepted' | 'revoked' | 'expired';

interface Invitation {
  id: string;                // UUID
  workspaceId: string;       // UUID
  tenantId: string;          // 'public' for now
  workspaceName: string;     // denormalized for landing page
  workspaceDescription?: string;
  inviterName: string;       // denormalized for landing page
  email?: string;            // if set, email-targeted; if absent, public link
  description?: string;      // greeting/description text
  code: string;              // encoded link token (see Appendix)
  status: InvitationStatus;
  createdBy: string;         // admin userId
  createdAtUtc: string;      // all datetimes use UTC suffix
  expiresAtUtc?: string;
  acceptedBy?: string;       // userId who accepted
  acceptedAtUtc?: string;
}

interface WorkspaceInvitationInfo {
  workspaceName: string;
  workspaceDescription?: string;
  inviterName: string;
  description?: string;
  status: InvitationStatus;
  email?: string;
  expiresAtUtc?: string;
}
```

### Design Decisions (refined during implementation)

1. **UTC datetime naming**: All datetime fields end with `Utc` suffix
   (`createdAtUtc`, `expiresAtUtc`, `acceptedAtUtc`). The real backend will
   always store UTC; naming makes this explicit.

2. **Denormalized invitation data**: `workspaceName`, `workspaceDescription`,
   and `inviterName` are stored directly on the `Invitation` record. This
   makes the public landing page self-contained — no extra fetch needed to
   display workspace details.

3. **Two distinct creation methods**: `createMemberInvitation` (email
   required, HMAC signed with email) and `createPublicInvitation` (no email,
   HMAC signed with `'public'`). These are semantically different operations
   with different security properties.

4. **Workspace context implicit in API instance**: `workspaceId` and
   `tenantId` are captured at API construction time (same pattern as
   calendar/member APIs). The caller does not pass them per-call.

### API Interface (as implemented)

```typescript
// services/api/invite/types.ts

interface IInviteApi {
  createMemberInvitation(request: { email: string; description?: string }): Promise<Invitation>;
  createPublicInvitation(request: { description?: string }): Promise<Invitation>;
  getInvitations(): Promise<Invitation[]>;
  revokeInvitation(id: string): Promise<void>;
  getInvitationByCode(code: string): Promise<Invitation | null>;
  acceptInvitation(code: string): Promise<{ workspaceId: string; slug: string }>;
  declineInvitation(code: string): Promise<void>;
}
```

### Invitation Link Encoding

See [Appendix](#appendix--invitation-link-encoding) for the full
`btoa(tenantId:workspaceId:invitationId.signature)` scheme.

Utility in `lib/invite-link.ts`:

```typescript
function encodeInviteLink(tenantId, workspaceId, invitationId, email?): string;
function decodeInviteLink(code): DecodedInviteLink | null;
function verifyInviteSignature(code, email): boolean;
```

### Resolver (as implemented)

```typescript
// services/api/invite/index.ts

interface InviteApiContext {
  workspaceId: string;
  tenantId: string;
  workspaceSlug: string;
  workspaceName: string;
  workspaceDescription?: string;
  inviterName: string;
}

async function resolveInviteApi(
  context: InviteApiContext, mode?: ApiMode, userId?: string
): Promise<IInviteApi>;
```

The resolver accepts an `InviteApiContext` that bundles the denormalized
fields required by the API constructors.

### Files Changed / Created

| File | Change |
|------|--------|
| `types/invitation.ts` | **New** — `Invitation`, `InvitationStatus`, `WorkspaceInvitationInfo` |
| `lib/invite-link.ts` | **New** — encode, decode, verify (HMAC-SHA256 via Web Crypto API) |
| `services/api/invite/types.ts` | **New** — `IInviteApi` |
| `services/api/invite/index.ts` | **New** — resolver with `InviteApiContext` |
| `services/api/invite/local/LocalInviteApi.ts` | **New** — localStorage implementation |
| `services/api/invite/mock/MockInviteApi.ts` | **New** — in-memory, reads from tenant store |
| `services/api/invite/rest/RestInviteApi.ts` | **New** — HTTP stub |
| `context/WorkspaceContext.tsx` | Resolve `inviteApi`, add to context value |
| `hooks/useInviteApi.ts` | **New** — `useInviteApi()` hook |

### Phase 3 Lessons Learned

1. **Separate creation APIs for different security models.** A single
   `createInvitation(email?)` method obscured the fundamental difference
   between email-targeted and public invitations. Separate methods make the
   intent explicit and allow different HMAC signing strategies.

2. **Denormalize early.** Storing workspace name and inviter name on the
   invitation record eliminates a join at read time. The public landing page
   can display all details from a single record.

3. **API interfaces stay abstract.** Implementation-specific helpers like
   `clearInviteApiCache` live in the resolver module, not on `IInviteApi`.
   The interface defines what a real backend would expose.

### Deliverables

- [x] `Invitation` type with denormalized fields and UTC datetime naming
- [x] `WorkspaceInvitationInfo` projection type
- [x] `IInviteApi` interface with `createMemberInvitation` / `createPublicInvitation`
- [x] `encodeInviteLink` / `decodeInviteLink` / `verifyInviteSignature`
- [x] Local, Mock, REST implementations
- [x] Resolver with `InviteApiContext` and caching
- [x] `inviteApi` available via `WorkspaceContext`
- [x] `useInviteApi()` hook
- [x] Mock seed data includes invitations across all 3 workspaces
- [x] `npx tsc --noEmit` passes

### What still works after this phase

No user-facing changes. The invitation API is wired up and accessible from
context, but no UI consumes it yet.

---

## Phase 4 — Public Route Support & Invitation Landing

### Goal

The URL `/invite/{code}` is accessible without authentication. It shows a
landing page with workspace details and the invitation status. This is the
first public (unauthenticated) page in the app.

Additionally, this phase replaced the monolithic `hash-routing.ts` with a
modular routing system.

### Depends on

Phase 3 (invitation API exists to fetch invitation details by code).

### Modular Routing System (replaces `hash-routing.ts`)

The old `parseRoute()` function was a single monolithic switch that knew
about all routes. It was replaced with a distributed registration system
inspired by ASP.NET MVC routing:

```
lib/routing/
  types.ts           -- IRouteDefinition, RouteParams, ResolvedRoute
  router.ts          -- Router class: register, resolve, navigate, replace
  index.ts           -- singleton Router instance, registers all routes
  routes/
    login.ts         -- /login (public)
    create-workspace.ts -- /create-workspace (private)
    invite.ts        -- /invite/{code} (public)
    workspace.ts     -- /, /workspaces/{slug?}/{tab?} (private)
```

Each route is a class implementing `IRouteDefinition`:

```typescript
interface IRouteDefinition {
  readonly name: string;
  readonly isPublic: boolean;
  match(segments: string[]): RouteParams | null;
  buildPath(params: RouteParams): string;
}
```

Routes are registered in priority order on a singleton `Router`. The router
exports convenience functions: `resolve(pathname)`, `navigate(name, params)`,
`replace(name, params)`, `buildPath(name, params)`.

### AuthGate Changes (as implemented)

`AuthGate` uses `resolve(pathname)` from the router. Invite routes are
detected via the `isPublic` flag and `name === 'invite'`:

```typescript
const currentRoute = resolve(pathname);
if (currentRoute.name === 'invite' && currentRoute.params.code) {
  return <InvitationPage code={currentRoute.params.code} />;
}
```

This renders before any auth check, so it works for both authenticated
and unauthenticated users.

### InvitationPage Component

`components/pages/InvitationPage.tsx` — handles multiple states:

- **Local mode**: Shows "invite links not supported in local mode" message
- **Loading**: Fetches `WorkspaceInvitationInfo` via standalone function
- **Error/Not found**: Shows appropriate message
- **Inactive** (revoked/expired): Shows status
- **Ready** (unauthenticated): Shows details + "Accept" redirects to
  `/login?returnUrl=/invite/{code}`
- **Ready** (authenticated): Shows details + accept/decline buttons
  (full flow wired in Phase 6)

### Standalone Invitation Fetch (as implemented)

```typescript
// services/api/invite/public.ts
async function fetchWorkspaceInvitationInfo(code: string): Promise<WorkspaceInvitationInfo | null>;
```

- **Local mode**: returns `null` (invite links disabled)
- **Mock mode**: reads from the tenant store (`getMockTenant()`)
- **Prod mode**: `GET /invitations/{code}` (public endpoint)

### Files Changed / Created

| File | Change |
|------|--------|
| `lib/hash-routing.ts` | **Deleted** — replaced by modular routing |
| `lib/routing/types.ts` | **New** — `IRouteDefinition`, `RouteParams`, `ResolvedRoute` |
| `lib/routing/router.ts` | **New** — `Router` class |
| `lib/routing/index.ts` | **New** — singleton, route registration, convenience exports |
| `lib/routing/routes/login.ts` | **New** — login route definition |
| `lib/routing/routes/create-workspace.ts` | **New** — create workspace route |
| `lib/routing/routes/invite.ts` | **New** — invite route (public) |
| `lib/routing/routes/workspace.ts` | **New** — workspace route |
| `App.tsx` | Migrated to modular router, early return for invite routes |
| `components/layout/AppShell.tsx` | Migrated to modular router |
| `context/WorkspaceContext.tsx` | Migrated to modular router |
| `components/pages/InvitationPage.tsx` | **New** — public invitation landing page |
| `services/api/invite/public.ts` | **New** — standalone fetch |

### Phase 4 Lessons Learned

1. **Modular routing scales.** Adding a new route means creating one class
   file and one `.register()` call. No monolithic function to modify.

2. **`isPublic` flag on route definitions** cleanly separates auth concerns
   from routing logic. `AuthGate` checks the flag rather than maintaining
   a hardcoded allowlist.

3. **Denormalized data pays off.** The invitation landing page displays all
   details from the `WorkspaceInvitationInfo` projection without extra API
   calls. The mock store provides this directly from the `Invitation` record.

4. **Local mode disables invite links explicitly.** Rather than faking invite
   link resolution in local mode, we return `null` and show a clear message.

### Deliverables

- [x] Modular routing system replaces `hash-routing.ts`
- [x] `/invite/{code}` recognized via `InviteRouteDefinition`
- [x] `AuthGate` renders `InvitationPage` without requiring auth
- [x] `InvitationPage` displays workspace info, inviter, status
- [x] Standalone public fetch works in mock/prod modes; local returns null
- [x] "Accept" button for unauthenticated users redirects to login with return URL
- [x] Page handles edge cases: expired, revoked, invalid code, local mode
- [x] All navigation calls migrated to modular router
- [x] `npx tsc --noEmit` passes

### What still works after this phase

All existing pages work with the new routing system. A new public route
exists at `/invite/{code}`. The "Accept" button redirects to login
(unauthenticated) or is a placeholder (authenticated) until Phase 6.

---

## Post-Phase 4 — Unified Data Store

### Goal

Restructure mock and local data into a shared tenant-rooted object model.
Each workspace is a self-contained unit with its own members, availability,
unavailability, and invitations. Both mock and local providers operate on
the same `TenantData` shape, making DynamoDB schema planning possible and
enabling future export/import.

### What was done

**Shared types** (`services/api/shared/types.ts`):

```typescript
interface MemberEntry {
  member: TeamMember;
  availability: Availability[];
  unavailability: UnavailableSlot[];  // populated only for current user
}

interface WorkspaceData {
  workspace: Workspace;
  members: MemberEntry[];
  invitations: Invitation[];
}

interface TenantData {
  id: string;            // 'public'
  currentUserId: string; // session-level identity
  workspaces: WorkspaceData[];
}
```

**Mock data architecture** (`services/api/mock/`):

```
mock/
  tenant.ts                        -- in-memory TenantData, deep-cloned from seed
  availability-generator.ts        -- deterministic pseudo-random availability
  workspaces/
    demo-workspace.ts              -- 48 active + 2 pending members, 3 invitations
    acme-engineering.ts            -- 13 members (incl. Jordan as member), 2 invitations
    side-project.ts                -- 5 members (incl. Jordan as member), 1 invitation
```

**Key design decisions**:

- **Jordan Rivera (current user) appears in all 3 workspaces** with different
  roles: admin on Demo Workspace, regular member on Acme and Side Project.
  This exercises the permission model — admin functions only on Demo.
- **Member overlap allowed**: Same person can appear in multiple workspaces
  with different roles.
- **`null` over `undefined`** for finder functions (`findWorkspace`,
  `findMember`) to explicitly denote "not found".
- **Calendar utilities extracted** to `calendar/utils.ts`: `buildHeatMap`
  and `computePreferredSlots` are pure functions, shared by both mock and
  local calendar APIs.

**Local storage restructured** — single key per user:

```
Before: 5+ scattered keys per workspace
  meridian:local:{userId}:workspaces
  meridian:local:{userId}:{wsId}:members
  meridian:local:{userId}:{wsId}:availability
  meridian:local:{userId}:{wsId}:unavailability
  meridian:local:{userId}:{wsId}:invitations

After: 1 tenant key
  meridian:local:{userId}:tenant  → TenantData (same shape as mock)
```

`local/local-tenant.ts` provides `getLocalTenant`, `setLocalTenant`,
`findWorkspaceIn`, `findMemberIn`. On first access, seeds a default
tenant with one workspace and one admin member.

**Critical bug found and fixed**: `getLocalTenant()` deserializes from
localStorage each call, creating a new object tree. Mutation methods that
called `getLocalTenant()` then `findLocalMember()` separately operated on
two different object trees — mutations were lost on persist. Fixed by
making finders accept a `TenantData` parameter (`findWorkspaceIn`,
`findMemberIn`) so mutations and persistence operate on the same tree.

**All 4 Mock APIs and all 4 Local APIs** rewritten to use their respective
tenant stores. The code structure is nearly identical between mock and local.

**`auth/mock-data.ts`** derives `MOCK_USER` from the tenant store — filters
workspaces by current user membership and reads actual `workspaceRole` per
workspace.

**Files deleted**: `workspace/mock/data.ts`, `member/mock/data.ts`,
`calendar/mock/data.ts`, `invite/mock/data.ts`, `invite/mock/store.ts`.

**Schema version bumped to 3** — auto-wipes old flat-key localStorage data.

### Deliverables

- [x] `TenantData` / `WorkspaceData` / `MemberEntry` shared types
- [x] Per-workspace mock data files with full structured data
- [x] Centralized mock tenant store (`mock/tenant.ts`)
- [x] Local tenant store (`local/local-tenant.ts`) with same shape
- [x] All Mock APIs read/write from tenant store
- [x] All Local APIs read/write from local tenant store
- [x] `auth/mock-data.ts` derives from tenant (role-aware)
- [x] Calendar utilities extracted to `calendar/utils.ts`
- [x] Old scattered data files deleted
- [x] `npx tsc --noEmit` passes

---

## Phase 5 — Admin Invitation UI

### Goal

Admins can create invitations, see the invitation list, copy links, and
revoke invitations — all from the Team page.

### Depends on

Phase 3 (invitation API for CRUD operations).

### Team Page Changes

Add a new section to `TeamPage.tsx` between the header and the members list,
visible only to admins:

```
┌──────────────────────────────────────┐
│ Team                            [12] │  ← TeamHeader (existing)
│ [Search members...]                  │
├──────────────────────────────────────┤
│ ▼ Invitations                   [3]  │  ← NEW section (admin-only)
│ ┌──────────────────────────────────┐ │
│ │ [ Invite Member ]               │ │  ← Create button
│ ├──────────────────────────────────┤ │
│ │ alice@acme.com     Active  [⋮]  │ │  ← InvitationCard
│ │ (public link)      Active  [⋮]  │ │  ← InvitationCard (no email)
│ │ bob@acme.com       Accepted     │ │  ← InvitationCard (no actions)
│ └──────────────────────────────────┘ │
├──────────────────────────────────────┤
│ ▼ Members                            │  ← Existing member list
│ ...                                  │
└──────────────────────────────────────┘
```

### Type Changes (added during implementation)

The `Invitation` type was extended with fields to support usage caps,
expiration, admin approval, and tracking who joined:

```typescript
interface AcceptedMember {
  userId: string;
  displayName: string;
  acceptedAtUtc: string;
}

// Fields added to Invitation:
maxUses?: number;              // public: cap (undefined = unlimited)
useCount: number;              // how many accepted (default 0)
requiresApproval: boolean;     // joiners need admin approval
acceptedMembers: AcceptedMember[]; // who joined via this link
```

The `IInviteApi` create methods were extended with `expiresAtUtc`,
`maxUses`, and `requiresApproval` parameters via named request types
(`CreateMemberInvitationRequest`, `CreatePublicInvitationRequest`).

### New Components

| Component | Purpose |
|-----------|---------|
| `InvitationSection` | Container: title, count badge, "Create Invitation" button, invitation list. Filters out accepted email invitations. |
| `CreateInvitationModal` | Modal form: public/email toggle, optional email input, expiration (never/date), max uses (public only), admin approval checkbox |
| `InvitationCard` | Single invitation: stats line (join count, capacity, expiration, approval badge), copy-link button, revoke menu, expandable accepted members list (public) |
| `RevokeInvitationModal` | Confirmation modal for revocation |

### InvitationCard Details

- **Active public link**: shows "Public link", usage count / max,
  expiration date, approval badge if set, copy-link icon button, 3-dot
  menu with "Revoke", expandable chevron to show who joined
- **Active email invitation**: shows email address, expiration date,
  approval badge if set, copy-link button, 3-dot menu with "Revoke"
- **Revoked/Expired**: dimmed, status badge, no actions
- **Accepted email invitations**: hidden (filtered out in section)

### Copy Link

When admin clicks the copy icon, the app:
1. Reads `invitation.code` (the encoded token from Phase 3)
2. Builds the full URL: `${window.location.origin}/invite/${code}`
3. Copies to clipboard via `navigator.clipboard.writeText()`
4. Shows a toast: "Invitation link copied"

### useInvitations Hook

Hook encapsulating invitation list state:

```typescript
function useInvitations(): {
  invitations: Invitation[];
  loading: boolean;
  creating: boolean;
  createMember: (params: CreateMemberInvitationRequest) => Promise<void>;
  createPublic: (params: CreatePublicInvitationRequest) => Promise<void>;
  revoke: (id: string) => Promise<void>;
  refresh: () => void;
}
```

### Files Changed / Created

| File | Change |
|------|--------|
| `types/invitation.ts` | Add `AcceptedMember`, extend `Invitation` with `maxUses`, `useCount`, `requiresApproval`, `acceptedMembers`; extend `WorkspaceInvitationInfo` |
| `services/api/invite/types.ts` | Add `CreateMemberInvitationRequest`, `CreatePublicInvitationRequest` named types; update `IInviteApi` |
| `services/api/invite/local/LocalInviteApi.ts` | Populate new fields on create; increment `useCount` + push `acceptedMembers` on accept; `declineInvitation` is no-op |
| `services/api/invite/mock/MockInviteApi.ts` | Same changes as local |
| `services/api/invite/rest/RestInviteApi.ts` | Pass new fields in POST bodies |
| `services/api/invite/public.ts` | Include `maxUses`, `requiresApproval` in `toPublicInfo` |
| `services/api/mock/workspaces/demo-workspace.ts` | Add new fields to seed invitations |
| `services/api/mock/workspaces/acme-engineering.ts` | Add new fields to seed invitations |
| `services/api/mock/workspaces/side-project.ts` | Add new fields to seed invitations |
| `components/pages/TeamPage.tsx` | Import `useWorkspace`, pass `workspace.name` to `InvitationSection` |
| `components/team/InvitationSection.tsx` | Rewritten — button opens modal, filters accepted email invitations |
| `components/team/CreateInvitationForm.tsx` | **Deleted** — replaced by modal |
| `components/team/CreateInvitationModal.tsx` | **New** — public/email toggle, expiration, max uses, approval |
| `components/team/InvitationCard.tsx` | Rewritten — stats line, expandable accepted members |
| `components/team/RevokeInvitationModal.tsx` | Unchanged |
| `hooks/useInvitations.ts` | Create signatures updated to use named request types |

### Deliverables

- [x] Admin sees "Invitations" section on Team page
- [x] Admin can create invitation with or without email via modal
- [x] Create modal has public/email toggle, expiration, max uses, approval
- [x] Invitation list shows all invitations with status and stats
- [x] Public cards show join count / capacity + expandable member list
- [x] Copy-link button builds full URL and copies to clipboard
- [x] Revoke button with confirmation modal
- [x] Non-admin users do not see the invitation section
- [x] Accepted email invitations hidden from admin view
- [x] Declined invitations stay visible as pending (decline is no-op)
- [x] `npx tsc --noEmit` passes

### Phase 5 Lessons Learned

1. **Named request types improve clarity.** Extracting
   `CreateMemberInvitationRequest` and `CreatePublicInvitationRequest` as
   named interfaces in `invite/types.ts` (instead of inline object types)
   makes the API boundary clearer and allows the hook, modal, and
   implementations to all reference the same shape.

2. **Filtering in the section, not the API.** Accepted email invitations
   are hidden from admin view by filtering in `InvitationSection` before
   rendering. The API still returns all invitations — the data is
   available if other consumers need it (e.g., analytics).

3. **Decline as no-op is the simplest correct behavior.** Rather than
   adding a `declined` status (which the admin would see) or a separate
   `declinedBy` field, `declineInvitation` simply does nothing to the
   invitation record. The admin sees the invitation as still pending. The
   invitee can change their mind later.

4. **Public links stay 'active' with computed fullness.** Rather than
   changing status to 'accepted' when `useCount >= maxUses`, fullness is
   computed dynamically. The card shows "Full" as a badge variant. This
   avoids conflating "link used up" with "single-user acceptance".

### What still works after this phase

Full invitation management for admins with enhanced controls. Links can
be created with expiration, usage caps, and approval requirements. The
expandable card shows who joined via public links. The invitation landing
page (Phase 4) displays details when someone opens the link.

---

## Phase 6 — Accept / Decline Flow

### Goal

Users can accept or decline invitations end-to-end. The invitation code
is self-sufficient: it encodes the API mode (`mock`, `local`, or prod by
default) so `InvitationPage` knows which data store to query. Email-targeted
invitations verify the recipient's email via frontend signature check.
Successful acceptance adds the user to the workspace (immediately or as
a pending request when admin approval is required) and redirects them.

### Depends on

Phase 2 (slug-based URLs for post-accept redirect), Phase 4 (invitation
landing page with buttons), Phase 5 (invitations exist to accept, with
`requiresApproval`, `maxUses`, `useCount`, `acceptedMembers`).

### Key constraint

`InvitationPage` renders **outside** `WorkspaceProvider` (App.tsx line 148).
It cannot use `useInviteApi()`. Accept/decline use standalone functions
(`accept.ts`) similar to `fetchWorkspaceInvitationInfo` in `public.ts`.

### Mode-Aware Invitation Codes

The code payload now includes an optional mode prefix:

```
Prod (default):   btoa("tenantId:workspaceId:invitationId.signature")
Mock:             btoa("mock:tenantId:workspaceId:invitationId.signature")
Local:            btoa("local:tenantId:workspaceId:invitationId.signature")
```

No mode prefix → prod. `decodeInviteLink` extracts the mode and strips it
before returning the standard fields. The HMAC signature is computed over
`tenantId:workspaceId:invitationId` only (mode excluded from signing).

### Data Model Changes

```typescript
// types/auth.ts — add email
interface AuthMeResponse {
  // ... existing fields ...
  email?: string;
}

// types/member.ts — add joinedVia
interface TeamMember {
  // ... existing fields ...
  joinedVia?: string;     // invitation ID for audit
}

// types/invitation.ts — add AcceptResult
interface AcceptResult {
  workspaceId: string;
  slug: string;
  status: 'joined' | 'pending_approval';
}
```

`IInviteApi.acceptInvitation` return type updated to `AcceptResult`.

### Demo Mode Guest Identity

Mock mode uses a hardcoded guest identity (`DEMO_GUEST`) for the accept
call so the accepting user is not the same person who created the invite:

```typescript
// services/api/invite/demo-guest.ts
const DEMO_GUEST = {
  userId: 'user-guest-001',
  displayName: 'Alex Guest',
  email: 'alex@example.com',
};
```

### Standalone Accept / Decline

```typescript
// services/api/invite/accept.ts
async function acceptInvitation(
  code: string,
  mode: ApiMode,
  user: { userId: string; displayName: string; email?: string },
): Promise<AcceptResult>

async function declineInvitation(
  code: string,
  mode: ApiMode,
): Promise<void>   // no-op — navigates home
```

**Mock mode**: look up invitation in `getMockTenant()`, validate, create
`TeamMember` in `ws.members`, update invitation stats.

**Local mode**: not called (buttons disabled).

**Prod mode**: POST to `/invitations/{code}/accept` with auth token.

### Validation Guards (Accept)

Checked in order:

1. Invitation exists and status is `'active'`
2. Not expired: `expiresAtUtc` is set and `< now` → reject "expired"
3. Not full: `maxUses` set and `useCount >= maxUses` → reject "full"
4. Email signature match (email-targeted only): frontend calls
   `verifyInviteSignature(code, email)` before the API call. Mismatch
   renders `EmailMismatchView` without calling accept.
5. Not already a member: user ID already in `ws.members` with
   `membershipStatus: 'active'` → reject "already a member"

### Member Creation on Accept

The standalone mock accept pushes a `TeamMember` into `ws.members`:

```typescript
{
  id: user.userId,
  displayName: user.displayName,
  workspaceRole: 'member',
  membershipStatus: requiresApproval ? 'pending' : 'active',
  joinedVia: invitation.id,
  joinedAt: new Date().toISOString(),
}
```

Invitation is updated: `useCount += 1`, push to `acceptedMembers`,
set `status: 'accepted'` if email-targeted.

Returns `{ workspaceId, slug, status: requiresApproval ? 'pending_approval' : 'joined' }`.

### Flow: Unauthenticated User

```
1. User clicks invitation link → /invite/{code}
2. InvitationPage decodes code → extracts mode
3. Fetches invitation info using that mode
4. User clicks "Accept"
5. Redirect to /login?returnUrl=%2Finvite%2F{code}
6. User authenticates → return URL restores /invite/{code}
7. InvitationPage renders again, authenticated
8. → continues to Authenticated Accept below
```

The mode is inside the code, so no extra query params needed on returnUrl.

### Flow: Authenticated User — Accept

```
1. InvitationPage detects user is authenticated
2. If email-targeted invitation:
   a. verifyInviteSignature(code, user.email)
   b. MISMATCH → EmailMismatchView
   c. MATCH → proceed
3. Call standalone acceptInvitation(code, decodedMode, user)
4. If status === 'joined' → redirect to /workspaces/{slug}/schedule
5. If status === 'pending_approval' → show "request submitted" message
```

### Flow: Authenticated User — Decline

```
1. User clicks "Decline"
2. Call standalone declineInvitation (no-op)
3. Navigate home — no confirmation needed
```

Admin still sees the invitation as active. The invitee can return later.

### Email Mismatch View

```
┌─────────────────────────────────────┐
│         ⚠ Wrong Account             │
│                                     │
│  This invitation was sent to a      │
│  different email address.           │
│                                     │
│  You're signed in as                │
│  jordan@example.com                 │
│                                     │
│  Please sign in with the email      │
│  that received this invitation.     │
│                                     │
│  [ Sign out & try again ]  [ Home ] │
└─────────────────────────────────────┘
```

"Sign out & try again" calls `logout()` and redirects to
`/login?returnUrl=/invite/{code}`.

### InvitationPage State Machine

```
loading (decode code → extract mode → fetch info)
  │
  ├→ error (invalid code, network error)
  ├→ inactive (expired / revoked status)
  └→ ready (valid invitation)
       │
       ├→ preview (decoded mode is 'local' — buttons disabled)
       ├→ unauthenticated
       │     Accept → redirect to login with returnUrl
       │     Decline → navigate home
       │
       └→ authenticated
             │
             ├→ email_mismatch (signature check failed)
             ├→ accepting (API in flight)
             │     → joined → redirect to workspace
             │     → pending_approval → show confirmation
             │     → accept_error (full / expired / already member)
             └→ declining → navigate home
```

### Mode Handling Summary

| Mode | Code prefix | Behavior |
|------|-------------|----------|
| prod | (none) | Full flow — real API calls, real auth |
| mock | `mock:` | Full flow — DEMO_GUEST identity, in-memory tenant |
| local | `local:` | Preview only — details shown, buttons disabled |

### Files Changed / Created

| File | Change |
|------|--------|
| `types/auth.ts` | Add `email?` to `AuthMeResponse` |
| `types/member.ts` | Add `joinedVia?` to `TeamMember` |
| `types/invitation.ts` | Add `AcceptResult` type |
| `services/api/invite/types.ts` | Update `acceptInvitation` return type |
| `services/api/invite/accept.ts` | **New** — standalone accept/decline |
| `services/api/invite/demo-guest.ts` | **New** — guest identity constant |
| `services/api/invite/mock/MockInviteApi.ts` | Update return type |
| `services/api/invite/local/LocalInviteApi.ts` | Update return type |
| `services/api/invite/rest/RestInviteApi.ts` | Update return type |
| `services/api/auth/mock-data.ts` | Add email to MOCK_USER |
| `lib/invite-link.ts` | Mode prefix in encode/decode, `buildInviteUrl` |
| `services/api/invite/public.ts` | Accept explicit mode param |
| `components/team/InvitationCard.tsx` | Use `buildInviteUrl` for copy-link |
| `components/pages/InvitationPage.tsx` | Full state machine rewrite |
| Mock seed data (3 files) | Add `mock:` prefix to seed codes |

### Deliverables

- [x] Invitation code encodes API mode (mock/local prefix, prod = no prefix)
- [x] Unauthenticated accept → login → return to invite → complete accept
- [x] Authenticated accept → join workspace → redirect to workspace URL
- [x] `requiresApproval` accept → pending member → confirmation message
- [x] Email-targeted invitation verifies signature on frontend
- [x] Email mismatch shows clear error with sign-out option
- [x] Decline navigates home (no-op server-side)
- [x] Accepted invitation updates status / useCount / acceptedMembers
- [x] New member appears in Team page (active or pending)
- [x] Validation: expired, full, already-member guards
- [x] Public (no-email) invitations skip signature check
- [x] Demo mode uses DEMO_GUEST identity for accept
- [x] `npx tsc --noEmit` passes

### Phase 6 Lessons Learned

1. **Self-sufficient invitation codes.** Encoding the API mode (`mock:`,
   `local:`) as a prefix inside the base64 payload means the code alone
   determines which data store to query. No query parameters, no ambient
   state — the URL stays clean and survives copy-paste across browsers.

2. **Standalone accept outside WorkspaceProvider.** Because
   `InvitationPage` renders before workspace resolution (it's a public
   route), accept/decline needed standalone functions (`accept.ts`) that
   directly import mock/prod data layers. This mirrors the existing
   `fetchWorkspaceInvitationInfo` pattern in `public.ts`.

3. **Validation on the client for mock, on the server for prod.** The
   standalone mock accept checks expiry, capacity, and duplicate membership
   locally. For prod, these checks happen server-side — the frontend just
   sends the request and handles error responses.

4. **DEMO_GUEST avoids self-accept.** In demo mode, the logged-in user
   (Jordan Rivera) is the admin who created invitations. Using a hardcoded
   guest identity for the accept call prevents the admin from accepting
   their own invite, and the new member correctly appears in the Team page.

5. **Decline stays a no-op with no confirmation.** Phase 5 established
   that decline does nothing server-side. Phase 6 follows through: clicking
   Decline just navigates home. The invitation stays active and the admin
   sees no change — the invitee can return later.

### What works after this phase

The full invitation lifecycle is complete: admin creates → shares link
(with embedded mode) → recipient opens → authenticates → accepts →
becomes workspace member (immediately or pending approval).

---

## Appendix — Invitation Link Encoding

### Format

```
Prod:   code = btoa(tenantId:workspaceId:invitationId.signature)
Mock:   code = btoa(mock:tenantId:workspaceId:invitationId.signature)
Local:  code = btoa(local:tenantId:workspaceId:invitationId.signature)
```

No mode prefix means prod. The full shareable URL is `{origin}/invite/{code}`.

### Signature Variants

**Email-targeted invitation** (email is set):

```
payload   = tenantId:workspaceId:invitationId
signature = HMAC-SHA256(payload, lowercase(email))
```

The email acts as a symmetric key. Only someone who knows the email can
produce the same signature — and the frontend can verify by recomputing
with the logged-in user's email.

**Public invitation** (no email):

```
payload   = tenantId:workspaceId:invitationId
signature = HMAC-SHA256(payload, "public")
```

No email verification. Anyone with the link can accept.

### Mode Prefix

The mode prefix (`mock:` or `local:`) is prepended to the payload
**before** base64 encoding but **after** signature computation:

```
signedPayload = tenantId:workspaceId:invitationId
fullPayload   = mode + ":" + signedPayload   (if mode != prod)
code          = btoa(fullPayload + "." + signature)
```

This means the same invitation produces different codes in different
modes (the base64 differs) but the signature is mode-independent.

### Decode Flow (Frontend)

```
1. code = URL parameter from /invite/{code}
2. decoded = atob(code)
3. [rawPayload, signature] = decoded.split('.')
4. Check if first segment is 'mock' or 'local' → extract mode, strip prefix
5. [tenantId, workspaceId, invitationId] = strippedPayload.split(':')
6. Use mode to select data store
7. If email-targeted:
     expected = HMAC-SHA256(strippedPayload, lowercase(user.email))
     valid = expected === signature
8. Use invitationId to fetch full details from API
```

### Why Frontend Verification Matters

The frontend signature check is a **resource-saving pre-filter**, not a
security boundary. If the signature doesn't match the current user's email,
the frontend shows the mismatch page immediately without making a backend
API call. The backend still performs its own independent verification on
`acceptInvitation`.

### HMAC Implementation Note

`crypto.subtle.importKey` + `crypto.subtle.sign` (Web Crypto API) provides
HMAC-SHA256 in all modern browsers. For local/mock mode, a simpler hash
(or even a placeholder) is acceptable since there's no real adversary.
