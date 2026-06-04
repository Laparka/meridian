> # Historical Document
>
> **Status**: ARCHIVED — kept for context, **not** updated.
>
> This was the post-implementation audit (dated 2026-04-26) that validated phase 1–7 deliverables and catalogued drift, breaking changes, and tech debt at that point in time. Several items have since been resolved or reclassified — the live record of issues lives in `docs/SYSTEM-OF-RECORDS.md`.
>
> **For current state, read instead:**
> - [`docs/CURRENT-ARCHITECTURE.md`](../CURRENT-ARCHITECTURE.md)
> - [`docs/SYSTEM-OF-RECORDS.md`](../SYSTEM-OF-RECORDS.md) §5 (current Identified Problems list)
> - [`docs/BACKEND-SYSTEM-DESIGN.md`](../BACKEND-SYSTEM-DESIGN.md)
>
> Anything below this banner reflects the state on the audit date and may be stale.

---

# Meridian — Implementation Audit

> **Purpose**: Post-implementation validation checklist. Verifies that each phase's deliverables match the design documents, catalogs drift, breaking changes, tech debt, and long-term risks. Re-run this audit after all 7 phases are complete.
>
> **Audit date**: 2026-04-26
>
> **Source documents**:
> - [`IMPLEMENTATION-PHASES.md`](./IMPLEMENTATION-PHASES.md)
> - [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md)
> - [`../meridian/AGENTS.md`](../meridian/AGENTS.md)
> - [`../meridian/README.md`](../meridian/README.md)

---

## Table of Contents

1. [Phase Completion Status](#1-phase-completion-status)
2. [Phase Delivery Verification](#2-phase-delivery-verification)
3. [Frontend Breaking Changes](#3-frontend-breaking-changes)
4. [Design Document Drift](#4-design-document-drift)
5. [Structural Tradeoffs](#5-structural-tradeoffs)
6. [Tech Debt Registry](#6-tech-debt-registry)
7. [Gaps and Long-Term Risks](#7-gaps-and-long-term-risks)
8. [Problems That Will Be Faced](#8-problems-that-will-be-faced)
9. [Phase Readiness Matrix](#9-phase-readiness-matrix)
10. [Post-Completion Validation Checklist](#10-post-completion-validation-checklist)

---

## 1. Phase Completion Status

| Phase | Documented Status | Verified (2026-04-26) | Handler Count | Notes |
|-------|------------------|-----------------------|---------------|-------|
| **1** — Scaffolding + Shared Layer | COMPLETE | **Confirmed** | 0 | All 9 record entities, db.ts, errors, validation, mapper registry, update builders |
| **2** — Auth + Lambda Authorizer | COMPLETE | **Confirmed** | 3 | JWT authorizer (Bearer + cookie), Google OAuth code exchange, getMe, logout |
| **3** — Workspace + Team Management | COMPLETE | **Confirmed** | 11 | 4 workspace + 7 team-management handlers, workspace-access helper, slug util, membership transactions |
| **4** — Availability | COMPLETE | **Confirmed** | 7 | 3-in-1 get-availability dispatcher, CRUD, unavailability with date-range queries |
| **5** — Invitation | COMPLETE | **Confirmed** | 7 | 1 service module, 7 handlers, HMAC code signing, atomic accept transaction |
| **6** — CDK Infrastructure | COMPLETE | **Confirmed** | 1 (stream processor) | 3-stack CDK, 28 handler routes, membership counter |
| **7** — Frontend Production Wiring | COMPLETE | **Confirmed** | 0 | All 7 gaps resolved, auth flow migrated, CSP updated |
| **8** — Hardening + Testing | COMPLETE | **Confirmed** | 0 | CDK ESM fix, workspace CRUD, GDPR logout, 41 unit tests, doc updates |

**Total handlers implemented**: 28 of ~28 planned.

---

## 2. Phase Delivery Verification

### Phase 1 — Backend Scaffolding + Shared Layer

| Deliverable | Status | Evidence |
|------------|--------|----------|
| Buildable `backend/` TypeScript project | [ ] Re-verify after all phases | `npm install && npx tsc --noEmit` |
| 9 record ID classes with correct PK/SK | Confirmed | `shared/records/{entity}/record-id.ts` × 9 |
| 9 typed domain record classes | Confirmed | `shared/records/{entity}/record.ts` × 9 |
| 9 record mappers + update builders | Confirmed | `shared/records/{entity}/mapper.ts` × 9, `update-builder.ts` |
| Mapper registry resolves by `getRecordTypeId()` | Confirmed | `shared/records/mapper-registry.ts` |
| `db.ts` with get, put, del, queryAll, queryPaged, update, transactWrite, batchGet | Confirmed | `shared/db.ts` |
| Typed error classes + HTTP response helpers | Confirmed | `shared/errors.ts`, `shared/http-response.ts` |
| Auth context extraction | Confirmed | `shared/auth-context.ts` |

**Post-Phase-4 additions to shared layer**: `IUpdateBuilder` interface, per-entity fluent builders, `OwnerIdIndex` LSI support, `QueryFilter` support in `db.ts`, `ACTIVE_ONLY_FILTER`.

### Phase 2 — Auth Module + Lambda Authorizer

| Deliverable | Status | Evidence |
|------------|--------|----------|
| Lambda Authorizer validates JWT, injects context | Confirmed | `authorizer/jwt-authorizer.ts` — reads Bearer header and `meridian_session` cookie |
| `POST /api/auth/google` handler | Confirmed | `handlers/auth/google-sign-in.ts` |
| `GET /api/auth/me` handler | Confirmed | `handlers/auth/get-me.ts` |
| `POST /api/auth/logout` handler | Confirmed | `handlers/auth/logout.ts` |
| JWT signing/verification utilities | Confirmed | `modules/auth/jwt.ts` |

**Post-Phase-4 changes**: Auth service rewritten for email-based user lookup via `UserProfileQueryId`, no tenant/workspace/membership creation, `timezone` required in request, httpOnly cookie only (no token in body), `userId` is `crypto.randomUUID()`.

### Phase 3 — Workspace + Team Management

| Deliverable | Status | Evidence |
|------------|--------|----------|
| Workspace CRUD (create, list, get, delete) | Confirmed | 4 handlers under `handlers/workspace/` |
| Team management (7 handlers) | Confirmed | `handlers/team-management/` — getCurrentMember, updateMemberProfile, listMembers, getMember, deleteMember, approveMember, rejectMember |
| Dual-write transaction templates | Confirmed | `shared/transactions/membership.ts` |
| Reusable workspace access verification | Confirmed | `shared/workspace-access.ts` |
| Slug generation | Confirmed | `shared/slug.ts` |

**Post-Phase-4 changes**: `listMembers` and `getMember` read from denormalized `WorkspaceMemberRecord` (no BatchGetItem). `createWorkspace` reads caller's `UserProfileRecord` to populate denormalized fields.

### Phase 4 — Availability Module

| Deliverable | Status | Evidence |
|------------|--------|----------|
| Author availability (two-query merge) | Confirmed | `get-availability.ts` with `?type=author&weekStart=` |
| Member availability with privacy stripping | Confirmed | `toPublicAvailability()` in service |
| All-workspace availability for client-side heatmap | Confirmed | `get-availability` with no params |
| Availability CRUD with SK-change handling | Confirmed | `create/update/delete-availability.ts` |
| Unavailability CRUD with date-range queries | Confirmed | `get/create/delete-unavailability.ts` |

**Design deviation**: Endpoints #18 (`/heatmap`) and #22 (`/preferred-slots`) intentionally dropped. Backend returns raw `Availability[]`; frontend computes client-side.

### Phase 5 — Invitation Module

| Deliverable | Status |
|------------|--------|
| `modules/invitation/service.ts` | **Present** |
| `modules/invitation/types.ts` | **Present** |
| `modules/invitation/hmac.ts` | **Present** |
| `modules/invitation/code.ts` | **Present** |
| `modules/invitation/index.ts` | **Present** |
| 7 invitation handlers | **Present** — `create-member-invitation`, `create-public-invitation`, `list-invitations`, `revoke-invitation`, `get-invitation-info`, `accept-invitation`, `decline-invitation` |
| `shared/transactions/accept-invitation.ts` | **Present** |

**Present from Phase 1**: `shared/records/invitation/` (record, record-id, mapper, index).

### Phase 6 — CDK Infrastructure

| Deliverable | Status |
|------------|--------|
| `infra/package.json` | **Present** |
| `infra/tsconfig.json` | **Present** |
| `infra/cdk.json` | **Present** |
| `infra/bin/infra.ts` | **Present** |
| `infra/lib/ssm-paths.ts` | **Present** |
| `infra/lib/platform-stack.ts` | **Present** — DynamoDB table with LSI (`OwnerIdIndex`) + Streams, S3 uploads bucket, SSM params, membership counter |
| `infra/lib/backend-stack.ts` | **Present** — HTTP API v2, Lambda Authorizer, 28 handler routes (3 unauthenticated), per-handler esbuild ESM bundling |
| `infra/lib/frontend-stack.ts` | **Present** — S3 + CloudFront with `/api/*` proxy, ACM + Route 53, BucketDeployment |
| `infra/lib/stream-processors/membership-counter.ts` | **Present** — DynamoDB Streams filter for `MEMBER#*`, atomic increment/decrement of `memberCount` |

`npx tsc --noEmit` passes clean. All Phase 6 deliverables present.

### Phase 7 — Frontend Production Wiring

| Gap | File(s) | Status |
|-----|---------|--------|
| Gap 1: `resolveMode()` hardcoded | `services/api/resolve.ts` | **Resolved** — reads `VITE_API_MODE` env var |
| Gap 2: `weekStart` on author availability | `ICalendarApi` + all 4 impls + hook | **Resolved** — optional `weekStart` param added |
| Gap 3: Auth flow for production | `AuthContext.tsx`, `LoginPage.tsx`, `AuthCallbackPage.tsx` | **Resolved** — OAuth redirect flow, `@react-oauth/google` removed |
| Gap 4: Cookie vs Bearer | `services/api/http.ts` | **Resolved** — `credentials: 'include'` in prod, Bearer in local/mock |
| Gap 5: Standalone invite functions | `invite/public.ts`, `invite/accept.ts` | **Resolved** — refactored to use `createHttpClient()` |
| Gap 6: Error response handling | `HttpClient` + `error-handler.ts` | **Resolved** — parses `{ error, message }` from backend |
| Gap 7: `RestCalendarApi` heatmap/preferred-slots | `RestCalendarApi.ts`, `types.ts`, all impls | **Resolved** — `getHeatMap()` fetches raw + computes client-side, `getPreferredSlots()` removed |

---

## 3. Frontend Breaking Changes

These would have caused failures when `VITE_API_MODE=prod` was activated; all were resolved in Phase 7.

| # | Issue | Severity | Symptom |
|---|-------|----------|---------|
| BC-1 | `RestCalendarApi.getHeatMap()` calls `GET /heatmap` (dropped) | **Critical** | 404 on every schedule page load |
| BC-2 | `RestCalendarApi.getPreferredSlots()` calls `GET /preferred-slots` (dropped) | **Critical** | 404, though currently unused by `useBestSlots` |
| BC-3 | `RestCalendarApi.getAuthorAvailability()` omits `weekStart` | **High** | Backend may return all once-entries or fail validation |
| BC-4 | `LoginPage` uses `@react-oauth/google` popup | **Critical** | Backend expects `{ code, redirectUri }`, not raw credential JWT |
| BC-5 | `HttpClient` missing `credentials: 'include'` | **Critical** | httpOnly cookie not sent; every authenticated request returns 401 |
| BC-6 | `AuthContext.login()` decodes Google JWT client-side | **Critical** | Bypasses server-side auth entirely |
| BC-7 | No `/auth/callback` route or page | **Critical** | After Google redirect, no handler for `?code=` param |
| BC-8 | `invite/public.ts` and `accept.ts` use raw `fetch` | **Medium** | Inconsistent error handling, no cookie auth in prod |

### Validation after Phase 7

- [x] BC-1: `RestCalendarApi.getHeatMap()` fetches `GET /availability` (no params) and calls `buildHeatMap()` client-side
- [x] BC-2: `getPreferredSlots()` removed from `ICalendarApi` interface and all implementations
- [x] BC-3: `getAuthorAvailability(weekStart?)` passes `weekStart` query param in REST implementation
- [x] BC-4: `LoginPage` uses Google OAuth redirect (no popup, no `@react-oauth/google`)
- [x] BC-5: `HttpClient` includes `credentials: 'include'` in prod mode
- [x] BC-6: `AuthContext` has `loginFromSession(profile)` for callback and session restore via `GET /api/auth/me`
- [x] BC-7: `/auth/callback` route exists with `AuthCallbackPage` component
- [x] BC-8: Standalone invite functions use `createHttpClient()` or equivalent

---

## 4. Design Document Drift

### `BACKEND-SYSTEM-DESIGN.md` inconsistencies

| Section | Issue | Action |
|---------|-------|--------|
| ~~§ 6 R1~~ | ~~Shows old PK scheme `{t}#USER#{u}, SK=PROFILE`~~ | **RESOLVED** — Updated to `USER#{email}, SK={tenantId}#{userId}` |
| ~~§ 6 R9~~ | ~~"Lambda queries, filters, buckets into HeatCell[]"~~ | **RESOLVED** — Updated to "Lambda returns raw Availability[], frontend buckets" |
| ~~§ 7 Route Table~~ | ~~Lists `get-heatmap.ts` and `get-preferred-slots.ts` handlers~~ | **RESOLVED** — Marked as dropped per Phase 4 decision |
| ~~§ 7 Route Table~~ | ~~Lists separate `get-author-availability.ts` and `get-member-availability.ts`~~ | **RESOLVED** — Updated to single `get-availability.ts` (3-in-1) |
| ~~§ 8~~ | ~~Heatmap materializer listed as future Stream processor~~ | **RESOLVED** — Removed; client-side computation is the chosen path |
| ~~§ 1 Principles~~ | ~~"Compute at query time for v1: Heatmap and preferred slots computed in Lambda"~~ | **RESOLVED** — Updated to "computed client-side" |

### `meridian/README.md` inconsistency

| Issue | Action |
|-------|--------|
| ~~Says "Phases 2–7 are pending"~~ | **RESOLVED** — README now states "All 7 phases are complete" |

### `IMPLEMENTATION-PHASES.md` internal issues

| Issue | Action |
|-------|--------|
| ~~Effort estimates total "~12-18 days"~~ | **RESOLVED** — Effort table updated with Status column and Phase 8 added |
| ~~Phase 4 status note references "Phase 7 tech debt section"~~ | **RESOLVED** — Phase 7 section accurately captures all carry-forward items |

---

## 5. Structural Tradeoffs

| Tradeoff | Chosen Approach | Alternative | Risk | Revisit When |
|----------|----------------|-------------|------|-------------|
| Heatmap computation | Client-side via `buildHeatMap()` | Server-side Lambda (original design) | Bandwidth: ~250 raw entries per workspace per request | Team size > 100 members |
| Member profile in listings | Denormalized on `WorkspaceMemberRecord` | `BatchGetItem` on `UserProfileRecord` | Stale data until DDB Streams fan-out | DDB Streams built |
| Tenant isolation | Application-level PK prefix check | IAM `LeadingKeys` condition | Code bug could leak cross-tenant data | Before real multi-tenant onboarding |
| `UserProfileRecord` PK | Cross-tenant `USER#{email}` | Tenant-scoped `{t}#USER#{userId}` | Widens IAM access needed for regular Lambdas | IAM hardening phase |
| Session management | httpOnly cookie, 1-hour JWT, no refresh | Refresh token flow | Users logged out every hour | Before production launch |
| Auth flow | OAuth Authorization Code redirect | ~~Google popup (ID token)~~ — replaced in Phase 7 | Redirect flow is now implemented | Done |
| Invitation HMAC | Server-side secret (backend) vs predictable key (frontend) | Single shared HMAC | Frontend HMAC is cosmetic only; server rejects mismatches | Never — by design |

---

## 6. Tech Debt Registry

### Pre-Streams (blocking on DDB Streams processors)

| ID | Item | Impact | Resolution |
|----|------|--------|------------|
| TD-1 | Profile fan-out: `UserProfileRecord` changes don't propagate to `WorkspaceMemberRecord` | `listMembers` shows stale displayName/avatarUrl/timezone/collaborationWindows | DDB Streams processor: on `UserProfileRecord` MODIFY → update all `WorkspaceMemberRecord` items |
| TD-2 | `availableWorkspaces` not maintained on `UserProfileRecord` | `getMe` returns empty `availableWorkspaces`; frontend must use `listWorkspaces` fallback | DDB Streams processor: on `WorkspaceMemberRecord` INSERT/MODIFY/DELETE → update user's array |
| TD-3 | Tenant provisioning not automated | `tenant-public` must exist before first sign-in | CDK custom resource or seed script |

### Review Items

| ID | Item | Priority | Notes |
|----|------|----------|-------|
| RV-1 | `getMember` double-read for self in `team-management/service.ts` (lines 96-111) | Low | When `userId === targetUserId`, `verifyWorkspaceAccess` performs a GetItem on `WorkspaceMemberRecord` and then `getMember` does another GetItem on the same record. Could reuse the member record returned from `verifyWorkspaceAccess` to skip the second read. |

### Post-Phase-4 (carry-forward)

| ID | Item | Impact | Resolution |
|----|------|--------|------------|
| ~~TD-4~~ | ~~`memberCount` not maintained on `WorkspaceMetaRecord`~~ | ~~Must compute at query time (count members per workspace)~~ | **RESOLVED** (Phase W4) — `listWorkspaces` queries active members per workspace in parallel; DDB Streams counter built in Phase 6 as future optimization |
| ~~TD-5~~ | ~~No unit/integration tests in backend~~ | ~~Regressions caught late~~ | **RESOLVED** (Phase 8) — vitest added with 41 unit tests: mapper roundtrips, JWT, HMAC, invitation code, key composition |
| TD-6 | No refresh token flow | Users forced to re-login every hour | Add refresh token endpoint + cookie rotation |
| ~~TD-7~~ | ~~`logout()` doesn't clear all localStorage data~~ | ~~Tenant blobs, participant selection, slot defaults persist~~ | **RESOLVED** (Phase 8) — `logout()` calls `clearAllLocalData()`, `resetLocalStore()`, clears participant selection and slot defaults |
| ~~TD-8~~ | ~~`IWorkspaceApi` missing `createWorkspace`/`deleteWorkspace`~~ | ~~`CreateWorkspacePage` is a dead placeholder~~ | **RESOLVED** (Phase 8) — Methods added to interface + all 3 implementations; `CreateWorkspacePage` is now a functional form |

---

## 7. Gaps and Long-Term Risks

### Critical Gaps

| # | Gap | Impact | Resolution Phase |
|---|-----|--------|-----------------|
| ~~G-1~~ | ~~No invitation system~~ | ~~Cannot invite users to workspaces; team growth blocked~~ | ~~Phase 5~~ **RESOLVED** |
| ~~G-2~~ | ~~No AWS infrastructure~~ | ~~Backend code is un-runnable in production~~ | ~~Phase 6~~ **RESOLVED** |
| ~~G-3~~ | ~~Frontend not wired to backend~~ | ~~App only works in local/mock mode~~ | ~~Phase 7~~ **RESOLVED** |
| G-4 | No profile fan-out or `availableWorkspaces` stream processors (membership counter exists) | Stale denormalized profile data until fan-out processor is built | Post-Phase-6 |
| ~~G-5~~ | ~~No tenant seed~~ | ~~First user cannot sign in~~ | ~~Phase 6 (CDK custom resource)~~ **RESOLVED** — PlatformStack deploys seed data |
| G-6 | No tenant-switch endpoint | Multi-tenant users cannot switch without re-auth | Post-v1 |
| ~~G-7~~ | ~~No workspace create/delete in frontend API~~ | ~~UI dead-end~~ | **RESOLVED** (Phase 8) |

### Long-Term Design Risks

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Cross-tenant data leak via application code bug | Medium | Critical | Enforce IAM `LeadingKeys` when multi-tenant is real |
| Session hijacking via cookie misconfiguration | Low | Critical | Validate `Secure`, `SameSite=Strict`, `httpOnly` flags; same-origin via CloudFront |
| DynamoDB hot partition on `USER#{email}` for popular email domains | Low | Medium | Monitor; consider email hash prefix if needed |
| Lambda cold starts degrading UX | Medium | Medium | Monitor p99 latency; consider provisioned concurrency for auth/availability handlers |
| Client-side heatmap bandwidth at scale | Low (v1) | Medium | Add server-side heatmap computation when team size > 100 |
| Single table becomes hard to reason about | Low | Low | Already well-documented; mapper pattern abstracts complexity |

---

## 8. Problems That Will Be Faced

### During Phase 5 (Invitation) — RESOLVED

1. **HMAC secret management**: ~~Must choose between environment variable and Secrets Manager.~~ **Resolved**: Uses `INVITATION_HMAC_SECRET` environment variable with `crypto.createHmac('sha256', ...)` and `timingSafeEqual` for constant-time verification.
2. **Unauthenticated route configuration**: ~~`GET /api/invitations/{code}` must bypass the Lambda Authorizer.~~ **Resolved**: Handler uses plain `APIGatewayProxyEventV2` without auth context extraction. CDK Phase 6 must configure route without authorizer attachment.

### During Phase 6 (CDK)

3. ~~**Chicken-and-egg with Phase 5**~~: **Resolved** — Phase 5 is complete; all 7 invitation handler entry points exist.
4. **Tenant seed script**: `tenant-public` and `PlatformTenantRecord` must be created on first deploy. CDK custom resource or a one-time Lambda is needed.
5. **Google OAuth redirect URI**: Must be registered in Google Cloud Console matching the CloudFront domain exactly. Mismatch = broken login.
6. **JWT secret provisioning**: Must be created in Secrets Manager or SSM before the first Lambda invocation.

### During Phase 7 (Frontend Wiring)

7. **Auth flow migration**: Removing `@react-oauth/google` and switching to redirect flow changes the entire login UX. Must ensure `GoogleOAuthProvider` removal doesn't break mock/local modes.
8. **Cookie domain alignment**: httpOnly cookies require CloudFront same-origin proxying to work. Any CORS misconfiguration silently drops cookies.
9. **`SaveGuardCalendarApi` + REST race conditions**: The decorator was tested against mock latency. Real network jitter may expose new edge cases.
10. **`RestCalendarApi.getHeatMap()` rewrite**: Must fetch raw availability and call `buildHeatMap()`. This changes the method from a simple HTTP GET to a fetch-then-compute pattern; the `ICalendarApi` return type stays the same but the implementation complexity increases.

### Post-Deployment

11. **No monitoring**: No CloudWatch alarms, no error rate tracking, no latency dashboards. First production issues will be discovered by users.
12. **No rate limiting per tenant**: Default API Gateway throttling (10K req/s) applies globally. A single tenant could starve others.
13. **No data backup**: DynamoDB table has RETAIN policy but no point-in-time recovery enabled by default in the CDK design.

---

## 9. Phase Readiness Matrix

| Phase | Prerequisites Met | Blocking Issues | Ready? |
|-------|------------------|-----------------|--------|
| ~~**5** (Invitation)~~ | ~~Phase 1 shared records: Yes. Phase 3 workspace-access: Yes. Phase 3 membership transactions: Yes.~~ | ~~None~~ | **COMPLETE** |
| ~~**6** (CDK)~~ | ~~Phase 5 handlers: Yes. All 28 handlers implemented.~~ | ~~None~~ | **COMPLETE** |
| ~~**7** (Frontend Wiring)~~ | ~~Phase 6 CDK: Yes. Backend deployable.~~ | ~~None~~ | **COMPLETE** |

**All phases complete (1–8).** Critical path: ~~Phase 5~~ → ~~Phase 6~~ → ~~Phase 7~~ → ~~Phase 8~~ (done)

**Next milestone**: AWS deployment (requires Docker for CDK synth bundling, domain registration, Google OAuth credentials). After deployment, remaining product roadmap items: Calendar Sync (~10 days) and Data Migration (~3 days).

---

## 10. Post-Completion Validation Checklist

Run this checklist after all 7 phases are complete.

### Backend Compilation

- [x] `cd backend && npm install && npx tsc --noEmit` exits 0
- [x] `cd backend && npx vitest run` — 41 tests pass (mapper roundtrips, JWT, HMAC, invitation code, key composition)
- [ ] No circular dependencies detected

### Phase 5 — Invitation Module

- [ ] `create-member-invitation` generates valid base64 code with server-side HMAC
- [ ] `create-public-invitation` generates code without email; `maxUses` is respected
- [ ] `list-invitations` returns all workspace invitations (admin only)
- [ ] `revoke-invitation` sets `status: 'revoked'`
- [ ] `get-invitation-info` works without authentication; returns workspace info
- [ ] `get-invitation-info` returns error for expired/revoked invitation
- [ ] `accept-invitation` creates membership records atomically, increments `useCount`
- [ ] `accept-invitation` rejects: expired (403), at-capacity (403), already-member (409), invalid HMAC (403)
- [ ] `decline-invitation` returns 204 with no side effects

### Phase 6 — CDK Infrastructure

- [x] `cd infra && npm install && npx tsc --noEmit` passes (CDK synth requires Docker for esbuild bundling)
- [ ] `MeridianPlatform` stack creates DynamoDB table + S3 bucket + SSM params
- [ ] `MeridianBackend` stack creates HTTP API + Lambda Authorizer + all handlers + SSM API URL
- [ ] `MeridianFrontend` stack creates S3 + CloudFront + `/api/*` proxy + ACM + Route 53
- [ ] `GET https://{domain}/api/auth/me` returns user profile through full stack
- [ ] `GET https://{domain}/workspaces/demo/schedule` returns `index.html` (SPA routing)
- [ ] Each Lambda bundle < 50KB (excluding SDK)
- [ ] `tenant-public` seed data exists after first deploy

### Phase 7 — Frontend Production Wiring

- [ ] `VITE_API_MODE=prod` activates REST API code path end-to-end
- [ ] Google Sign-In uses authorization code redirect flow (no popup)
- [ ] After login, `GET /api/auth/me` succeeds via httpOnly cookie
- [ ] Availability CRUD persists to DynamoDB and survives reload
- [ ] Heatmap displays other users' data (computed client-side from `GET /availability`)
- [ ] Team page shows members from backend with correct roles/statuses
- [ ] Invitation create → accept → workspace join works end-to-end
- [ ] `VITE_API_MODE=local` behavior completely unchanged
- [x] `npx tsc --noEmit -p tsconfig.app.json` passes with zero errors
- [x] `npx vite build` produces working production build

### Frontend-Backend Wiring — Phase W1 (REST API Path Prefix)

- [x] All `Rest*Api` HTTP request paths start with `/api/`
- [x] Every path matches a route in backend route table (`getCurrentWorkspace` removed in Phase W4)
- [x] `AuthContext.tsx`, `AuthCallbackPage.tsx`, `invite/public.ts`, `invite/accept.ts` unchanged (already correct)
- [x] `npx tsc --noEmit -p tsconfig.app.json` exits 0
- [x] `npx vite build` succeeds
- [x] Mock/local modes unaffected (REST files only used when `mode === 'prod'`)

### Frontend-Backend Wiring — Phase W2 (AuthMeResponse Type Alignment)

- [x] `AuthMeResponse` in `types/auth.ts` matches backend shape (`id`, `email`, `plan`, `tenantId`, `availableWorkspaces`)
- [x] `WorkspaceSummary` includes `slug` and `status`
- [x] `mock-data.ts` produces `AuthMeResponse` objects with the new shape
- [x] All consumers of `AuthMeResponse` fields updated (`AuthContext.tsx`, `useInvitationPageState.ts`, `MembershipPage.tsx`)
- [x] `MembershipPage` handles the absence of `subscription` on `AuthMeResponse`
- [x] Grep for `.userId` in `context/AuthContext.tsx`, `types/auth.ts`, `services/api/auth/mock-data.ts` returns zero hits
- [x] Grep for `.subscription` in `types/auth.ts` returns zero hits
- [x] `npx tsc --noEmit -p tsconfig.app.json` exits 0
- [x] `npx vite build` succeeds

### Frontend-Backend Wiring — Phase W3 (Auth Callback Unwrap + Local Login Fix)

- [x] `AuthCallbackPage` unwraps `{ user: AuthMeResponse }` from `POST /api/auth/google`
- [x] Local-mode `login()` builds profile directly without JWT decode (no `atob` crash)
- [x] `google-jwt.ts` deleted (zero importers)
- [x] Grep for `google-jwt` across `meridian/src/` returns zero hits
- [x] `npx tsc --noEmit -p tsconfig.app.json` exits 0
- [x] `npx vite build` succeeds

### Local-Mode Google OAuth (Client-Side Token Exchange)

- [x] `VITE_GOOGLE_CLIENT_SECRET` added to `.env.development` (dev-only, localhost-only OAuth client)
- [x] `VITE_GOOGLE_CLIENT_SECRET` documented in `.env.example` with placeholder
- [x] `LoginPage` simplified: always calls `loginRedirect()`, no more placeholder `login()` path
- [x] `AuthCallbackPage` branches on `resolveMode()`: local → client-side exchange, prod → backend exchange
- [x] Local-mode client-side exchange: `fetch('https://oauth2.googleapis.com/token', ...)` → decode ID token → build `AuthMeResponse`
- [x] `loginFromSession` accepts optional `mode` parameter (defaults to `envMode`)
- [x] `login()` callback in `AuthContext` is a no-op
- [x] Base64url decoding handles `-` and `_` characters in Google ID tokens
- [x] CSP `connect-src` in `index.html` updated to allow `https://oauth2.googleapis.com` for client-side token exchange
- [x] `npx tsc --noEmit -p tsconfig.app.json` exits 0
- [x] `npx vite build` succeeds

### Frontend-Backend Wiring — Phase W4 (Remove getCurrentWorkspace + memberCount)

- [x] `getCurrentWorkspace` removed from `IWorkspaceApi` interface and all 3 implementations
- [x] `WorkspaceContext` throws on null workspace (no `getCurrentWorkspace` fallback)
- [x] Backend `listWorkspaces` returns real member counts (parallel active-member queries)
- [x] Grep for `getCurrentWorkspace` across `meridian/src/` returns zero hits
- [x] `npx tsc --noEmit -p tsconfig.app.json` exits 0
- [x] `npx vite build` succeeds
- [x] `cd backend && npx tsc --noEmit` exits 0

### Breaking Change Resolution (BC-1 through BC-8)

- [x] BC-1: `getHeatMap()` fetches raw availability + computes client-side
- [x] BC-2: `getPreferredSlots()` removed from `ICalendarApi`
- [x] BC-3: `getAuthorAvailability(weekStart?)` passes query param
- [x] BC-4: Login uses OAuth redirect, `@react-oauth/google` removed
- [x] BC-5: `HttpClient` sends `credentials: 'include'` in prod
- [x] BC-6: `AuthContext` uses `GET /api/auth/me` for session restore
- [x] BC-7: `/auth/callback` route + `AuthCallbackPage` exist
- [x] BC-8: Standalone invite functions use shared HTTP client

### Design Document Updates

- [x] `BACKEND-SYSTEM-DESIGN.md` § 6 R1 updated to cross-tenant PK
- [x] `BACKEND-SYSTEM-DESIGN.md` § 6 R9 updated to "client-side computation"
- [x] `BACKEND-SYSTEM-DESIGN.md` § 7 Route Table reflects actual handlers
- [x] `meridian/README.md` reflects actual phase completion status
- [x] `IMPLEMENTATION-PHASES.md` Phase 5 acceptance criteria all checked

### Tech Debt Acknowledged

- [x] TD-1 (profile fan-out) documented as known limitation
- [x] TD-2 (availableWorkspaces) frontend fallback to `listWorkspaces` confirmed working
- [x] TD-3 (tenant provisioning) automated via CDK
- [x] TD-4 (memberCount) RESOLVED — `listWorkspaces` queries active members; Streams counter available as optimization
- [x] TD-5 (no tests) RESOLVED — vitest added with 41 unit tests
- [x] TD-6 (no refresh token) tracked for post-launch
