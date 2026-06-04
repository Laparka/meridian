# Meridian — Product Roadmap

> **Status**: Phases A–C complete. Backend implementation (B1–B12) complete. Frontend production wiring (F1–F6) complete. Remaining: Calendar Sync and Data Migration.

---

## Table of Contents

1. [Completed Work](#1-completed-work)
2. [Remaining: Backend Implementation](#2-remaining-backend-implementation)
3. [Remaining: Frontend Production Wiring](#3-remaining-frontend-production-wiring)
4. [Remaining: Calendar Sync](#4-remaining-calendar-sync)
5. [Remaining: Data Migration](#5-remaining-data-migration)
6. [Build Order](#6-build-order)
7. [Tier Feature Matrix](#7-tier-feature-matrix)

---

## 1. Completed Work

The following phases from the original roadmap are fully implemented and tested:

### Phase A: Foundation ✅

- `AuthProvider` context + `useAuth()` hook with `status`, `mode`, `userId`, `user`
- `LoginPage` with "Sign in with Google" (mock provider) and "See Demo"
- `MembershipPage` for expired premium gate
- Runtime tier resolution: `'mock'` (in-memory demo), `'local'` (localStorage-backed), `'prod'` (REST)
- `resolveMode()` in `services/api/resolve.ts` reads `VITE_API_MODE` (default `'local'`)
- All four API resolvers support `mock`, `local`, and `prod` branches
- `HttpClient` with Bearer token injection and global error handling

### Phase B: Offline Free Tier ✅

- `LocalStore` class with localStorage persistence, LRU eviction, schema versioning
- `LocalCalendarApi`, `LocalMemberApi`, `LocalWorkspaceApi`, `LocalInviteApi`
- `.meridian` file export/import with multi-file batch support
- Import conflict classification (`replace_own`, `replace_other`, `new_member`)
- `ImportConfirmModal` with "Yes for all" batch option
- Data sanitization (string length limits, numeric validation, color allowlist)

### Phase C: Workspaces, Routing & Invitations ✅

- Modular routing system (`lib/routing/`) with `IRouteDefinition` classes
- Slug-based URLs: `/workspaces/{slug}/{tab}`
- `Workspace` type with `id`, `tenantId`, `slug`, `name`, `mode`, `memberCount`
- `Membership` type with `userId`, `workspaceId`, `role`, `status`, `joinedVia`, `source`
- `Invitation` type with full lifecycle: `active`, `accepted`, `revoked`, `expired`
- `IInviteApi` with `createMemberInvitation`, `createPublicInvitation`, `getInvitations`, `revokeInvitation`, `acceptInvitation`, `declineInvitation`
- Admin invitation UI: `InvitationSection`, `CreateInvitationModal`, `InvitationCard`
- Public invitation landing: `InvitationPage` with multi-phase state machine
- Accept flow with validation guards (expiry, capacity, email match, already-member)
- Mode-aware invitation codes (base64 payload with `mock:`/`local:` prefix)
- `MockStore` (flat `Map` collections mirroring DynamoDB access patterns)
- Three seeded demo workspaces with 60+ members, cross-workspace user membership
- Team management: approve/reject pending members, remove members, role display
- `SaveGuardCalendarApi` decorator (debounce, abort, poll suppression)
- `SimulatedNetworkProxy` (JS Proxy-based latency decorator for mocks)

---

## 2. Remaining: Backend Implementation

> **Status: COMPLETE** — All 12 work packages (B1–B12) implemented across 7 phases. See [`docs/IMPLEMENTATION-PHASES.md`](../../../docs/IMPLEMENTATION-PHASES.md) for full details. 28 Lambda handlers, 3-stack CDK infrastructure, 41 unit tests.

All 12 work packages (B1–B12) were implemented across 7 phases. See [`docs/BACKEND-SYSTEM-DESIGN.md`](../../../docs/BACKEND-SYSTEM-DESIGN.md) for the specification and [`docs/IMPLEMENTATION-PHASES.md`](../../../docs/IMPLEMENTATION-PHASES.md) for implementation details.

### Work Packages

| # | Package | Effort | Difficulty | Key Deliverables |
|---|---------|--------|------------|------------------|
| B1 | Project scaffolding | 1–2h | Low | `package.json`, tsconfig, esbuild config |
| B2 | Shared layer | 1–2d | Medium | `db.ts` (key composer, record serializer), `auth-context.ts`, `errors.ts`, `validation.ts` |
| B3 | Record classes | 1d | Low–Medium | 8 `IRecordId` implementations (TenantRecord through InvitationRecord) |
| B4 | Lambda Authorizer | 0.5–1d | Medium | JWT verification, context injection (`tenantId`, `userId`, `email`, `plan`) |
| B5 | Auth module | 2–3d | **High** | Google Sign-In verification, JWT issuance (RS256), `/auth/me`, `/auth/switch-tenant` |
| B6 | Workspace module | 1d | Low | 4 handlers: create, list, get, delete |
| B7 | Availability module | 2–3d | **Medium–High** | 10 handlers including heatmap computation and preferred slots |
| B8 | Team Management module | 1–2d | Medium | 7 handlers with `BatchGetItem` for member+user joins |
| B9 | Invitation module | 1–2d | Medium | 7 handlers, server-side HMAC, `TransactWriteItems` for accept |
| B10 | CDK infrastructure | 1–2d | Medium | 3 stacks (Platform, Backend, Frontend), ~31 Lambda functions |
| B11 | DynamoDB Streams | 0.5d | Low | Membership counter (optional for v1 — can compute at query time) |
| B12 | Integration testing | 2–3d | Medium | End-to-end API tests against deployed stack |

**Total: ~15–25 developer-days**

### Critical Path

```
B1 → B2 → B3 → B4 → B5 (auth unblocks everything)
                  └→ B6, B7, B8, B9 (parallel after shared layer)
                       └→ B10 (CDK wiring after handlers exist)
                            └→ B12 (integration tests after deploy)
```

---

## 3. Remaining: Frontend Production Wiring

> **Status: COMPLETE** — All 6 tasks (F1–F6) resolved in Phase 7. `resolveMode()` reads `VITE_API_MODE`, OAuth redirect flow replaced popup, cookie-based auth in prod, `weekStart` parameter added, error response handling implemented. See [`docs/IMPLEMENTATION-PHASES.md`](../../../docs/IMPLEMENTATION-PHASES.md) Phase 7.

All 6 tasks (F1–F6) were resolved in Phase 7, wiring the frontend to the real backend.

| # | Task | Effort | Details |
|---|------|--------|---------|
| F1 | `resolveMode()` reads `VITE_API_MODE` | 15min | Done — reads env var, defaults to `'local'`. |
| F2 | Auth flow for production | 1–2d | `POST /api/auth/google` (send Google ID token), store JWT via httpOnly cookie (not localStorage), `GET /api/auth/me` on startup, tenant switching |
| F3 | `weekStart` on author availability | 30min | `RestCalendarApi.getAuthorAvailability()` must pass `weekStart` query param (required by backend for once-availability date filtering) |
| F4 | Cookie vs Bearer alignment | 1h | Production should use httpOnly cookies; `HttpClient` may need `credentials: 'include'` for same-origin cookie flow |
| F5 | `Workspace.mode` alignment | 1h | Backend must return `mode: 'prod'` on workspace objects; `WorkspaceContext` uses `workspace.mode` for API factory selection |
| F6 | Error response handling | 2h | `HttpClient` should parse the documented error format (`{ error, message }`) and surface structured errors |

**Total: ~2–3 developer-days** (after backend is deployed)

---

## 4. Remaining: Calendar Sync

Premium-tier feature. Separate OAuth flow from login — calendar access is never requested at signup.

### Design

Two independent OAuth flows per provider:

| Provider | Scope | Endpoint |
|----------|-------|----------|
| Google Calendar | `calendar.events.readonly` | `GET /auth/calendar/google/connect` |
| Microsoft Outlook | `Calendars.Read` | `GET /auth/calendar/outlook/connect` |

### Privacy Pipeline

Backend fetches calendar events, strips all identifying information, stores as `UnavailableSlot`:

```
Calendar API → Raw events → Deface (keep only date + startMinute + endMinute + slotType) → Store
```

The existing `UnavailableSlot` type already supports this — `slotType: 'meeting'` carries optional `title` and `participantCount` for locally-created meetings; calendar-synced entries would use the same type with those fields absent.

### Frontend Impact

Minimal — the existing `useUnavailability` hook and `UnavailableOverlay` component work unchanged. New UI needed:

| Component | Purpose |
|-----------|---------|
| `CalendarSettingsPanel` | List connected calendars, connect/disconnect, sync status |
| `ConnectCalendarButton` | Triggers OAuth popup per provider |
| `CalendarSyncStatus` | Badge showing last sync time, error state |

### Backend Work

| Task | Effort |
|------|--------|
| Google Calendar OAuth flow + token storage | 2d |
| Microsoft Graph OAuth flow + token storage | 2d |
| Calendar event fetch + deface pipeline | 1d |
| Periodic sync (webhooks or cron) | 2d |
| Merge calendar + local unavailability in `GET /calendar/unavailability` | 1d |
| Backend-computed heatmap using effective availability per member | 2d |

**Total: ~10 developer-days** (frontend: 2d, backend: 8d)

---

## 5. Remaining: Data Migration

When a free-tier user upgrades to premium, their localStorage data must migrate to the backend.

| Task | Effort | Details |
|------|--------|---------|
| Export local data as structured payload | 1d | Read from `LocalStore`, construct bulk-insert payload |
| Backend import endpoint | 1d | `POST /api/migrate` accepts the payload, writes to DynamoDB |
| Frontend migration flow | 1d | Post-upgrade prompt → export → upload → confirm → switch to prod mode |

**Total: ~3 developer-days**

---

## 6. Build Order

```
Phase 1: Backend (B1–B12)                           COMPLETE
  └─ Produces a deployed API at /api/*

Phase 2: Frontend Wiring (F1–F6)                     COMPLETE
  └─ Depends on: Phase 1 deployed
  └─ Produces: working prod mode end-to-end

Phase 3: Calendar Sync                               ~10 days
  └─ Depends on: Phase 1 (auth + workspace APIs)
  └─ Produces: Google/Outlook calendar integration

Phase 4: Data Migration                              ~3 days
  └─ Depends on: Phase 2 (prod mode working)
  └─ Produces: localStorage → backend upgrade path
```

---

## 7. Tier Feature Matrix

| Feature | Local (free, no login) | Demo (mock, ephemeral) | Premium (prod backend) |
|---------|----------------------|----------------------|----------------------|
| Create availability on grid | ✅ | ✅ | ✅ |
| Export `.meridian` file | ✅ | ✅ | ✅ |
| Import `.meridian` files | ✅ | ✅ | ✅ |
| Data persistence | localStorage | In-memory (lost on reload) | DynamoDB |
| Multiple workspaces | ✅ (local) | ✅ (3 seeded) | ✅ (unlimited) |
| Invite links | Preview only | ✅ (demo guest) | ✅ |
| Team management (approve/reject) | — | ✅ (admin on demo-workspace) | ✅ |
| Real-time collaboration | — | — | ✅ (polling, future WebSocket) |
| Calendar sync (Google/Outlook) | — | — | Future |
| Backend-computed heatmap | — | — | Future |
