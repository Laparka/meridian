> # Historical Document
>
> **Status**: ARCHIVED — kept for context, **not** updated.
>
> This was the original 8-phase backend build plan, used to drive the AI implementation agents that produced `backend/` and `infra/`. All 8 phases are complete; the codebase is now the source of truth.
>
> **For current state, read instead:**
> - [`docs/CURRENT-ARCHITECTURE.md`](../CURRENT-ARCHITECTURE.md) — what is actually deployed today
> - [`docs/BACKEND-SYSTEM-DESIGN.md`](../BACKEND-SYSTEM-DESIGN.md) — current authoritative system spec
> - [`docs/SYSTEM-OF-RECORDS.md`](../SYSTEM-OF-RECORDS.md) — record map + open issues
> - [`backend/README.md`](../../backend/README.md), [`infra/README.md`](../../infra/README.md)
>
> Anything below this banner may be inconsistent with the running code. Treat it as project history.

---

# Meridian — Phased Implementation Plan

> **Audience**: AI implementation agents. Each phase is a self-contained work package with explicit prerequisites, deliverables, file paths, and acceptance criteria. Phases must be executed in order — each depends on artifacts from the previous phase.
>
> **Companion documents** (read before starting any phase):
>
> - [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md) — DynamoDB schema, Lambda handlers, API contract, auth flow, tenant isolation
> - [`../infra/aws-deployment-guide.md`](../infra/aws-deployment-guide.md) — CDK 3-stack architecture, SSM wiring, deployment commands
> - [`../meridian/AGENTS.md`](../meridian/AGENTS.md) — frontend architecture, API interfaces, type definitions, data flow
> - [`../meridian/docs/plans/PRODUCT-ROADMAP.md`](../meridian/docs/plans/PRODUCT-ROADMAP.md) — existing roadmap (B1–B12, F1–F6)
> - [`../backend/.cursor/rules/lambda-function.md`](../backend/.cursor/rules/lambda-function.md) — handler/module naming and structure conventions

---

## Table of Contents

1. [Phase 1 — Backend Scaffolding + Shared Layer](#phase-1--backend-scaffolding--shared-layer)
2. [Phase 2 — Auth Module + Lambda Authorizer](#phase-2--auth-module--lambda-authorizer)
3. [Phase 3 — Workspace + Team Management Modules](#phase-3--workspace--team-management-modules)
4. [Phase 4 — Availability Module](#phase-4--availability-module)
5. [Phase 5 — Invitation Module](#phase-5--invitation-module)
6. [Phase 6 — CDK Infrastructure + Deployment](#phase-6--cdk-infrastructure--deployment)
7. [Phase 7 — Frontend Production Wiring](#phase-7--frontend-production-wiring)
8. [Phase 8 — Hardening, Testing, and Deployment Readiness](#phase-8--hardening-testing-and-deployment-readiness)

---

## Phase 1 — Backend Scaffolding + Shared Layer

### Scope

Bootstrap the `backend/` project and build the shared foundation that every subsequent phase depends on: the DynamoDB access layer with mapper-based serialization, typed domain records for all 9 entities, record ID classes for key composition, typed error hierarchy, auth-context extraction, and input validation helpers.

### Prerequisites

- Node.js 20+
- The `docs/BACKEND-SYSTEM-DESIGN.md` document (sections 4, 5, 6) for the DynamoDB table design, record class catalog, and access patterns

### Files to Create

```
backend/
├── package.json                         # name: @meridian/backend, type: module, typescript + esbuild deps
├── tsconfig.json                        # strict, ESM, paths alias for shared/
├── shared/
│   ├── db.ts                            # DynamoDB access layer using mapper registry for serialization
│   ├── auth-context.ts                  # extractAuthContext(event) → { tenantId, userId, email, plan }
│   ├── errors.ts                        # NotFoundError, ForbiddenError, ConflictError, ValidationError
│   ├── validation.ts                    # validateRequired(), validateString(), validateIsoDate(), validateMinuteRange()
│   ├── http-response.ts                 # success(statusCode, body), error(statusCode, code, message) helpers
│   └── records/
│       ├── base.ts                      # IRecordId, IRecord<TRecordId>, IRecordMapper<TRecord>, DynamoItem, PagedResult
│       ├── mapper-registry.ts           # MapperRegistry class, singleton, registerAllMappers()
│       ├── tenant/                      # TenantRecordId, TenantRecord, TenantRecordMapper
│       ├── platform-tenant/             # PlatformTenantRecordId, PlatformTenantRecord, PlatformTenantRecordMapper
│       ├── user-profile/                # UserProfileRecordId, UserProfileRecord, UserProfileRecordMapper + update builders
│       ├── user-membership/             # UserMembershipRecordId + QueryId, UserMembershipRecord, mapper
│       ├── workspace-meta/              # WorkspaceMetaRecordId, WorkspaceMetaRecord, WorkspaceMetaRecordMapper
│       ├── workspace-member/            # WorkspaceMemberRecordId + QueryId, WorkspaceMemberRecord, mapper
│       ├── availability/                # AvailabilityRecordId + QueryId (4 factories), AvailabilityRecord, mapper + update builders
│       ├── unavailability/              # UnavailabilityRecordId + QueryId, UnavailabilityRecord, mapper
│       ├── invitation/                  # InvitationRecordId + QueryId, InvitationRecord, InvitationRecordMapper
│       └── index.ts                     # Barrel export
```

Each entity folder contains `record-id.ts` (IRecordId implementation for key composition, plus `static fromDynamoKey()` for parsing DynamoDB keys back into named fields), `record.ts` (IRecord implementation with typed domain fields), `mapper.ts` (IRecordMapper for DynamoDB serialization), and `index.ts` (barrel export).

### Key Implementation Details

**`shared/records/base.ts`** — core interfaces and helpers:

```typescript
type SortKeyOperator = 'eq' | 'begins_with' | 'between';

interface IRecordId {
  getPartitionKeys(): string[];
  getSortKeys(): string[];
  getSortKeysEnd?(): string[];       // only for 'between' queries
  getOperator(): SortKeyOperator;
  getRecordTypeId(): string;
}

interface IRecord<TRecordId extends IRecordId> {
  getRecordId(): TRecordId;
}

interface IRecordMapper<TRecord> {
  toDynamo(record: TRecord): DynamoItem;
  fromDynamo(item: DynamoItem): TRecord;
}

function exactSortKey(id: IRecordId): string;  // composes SK from an eq record ID
```

- **`IRecordId`**: Pure key composition. `getSortKeys()` returns only the key segments; `getOperator()` returns the DynamoDB condition operator (exact record IDs return `"eq"`, query IDs override to `"begins_with"` or `"between"`). For `"between"` queries, `getSortKeysEnd()` returns the upper-bound segments. Each `XXXRecordId` class also has a `static fromDynamoKey(item: DynamoItem)` that parses PK/SK back into named fields, centralizing all index-based key parsing.
- **`IRecord<TRecordId>`**: Typed domain object with real business field properties. Exposes `getRecordId()` returning the corresponding record ID.
- **`IRecordMapper<TRecord>`**: Serializes a typed record to `{ PK, SK, record_type, record_data }` using `exactSortKey(id)` and deserializes back using `XXXRecordId.fromDynamoKey(item)` for named field access (no magic index access in mappers). One mapper per entity, registered in a `MapperRegistry` keyed by `getRecordTypeId()`.

**`shared/records/mapper-registry.ts`** — singleton `MapperRegistry` that stores all 9 mappers. `registerAllMappers()` is called at module load. The DB layer resolves mappers via `getRecordTypeId()`.

**`shared/db.ts`** — the DynamoDB access layer (uses mapper registry for serialization):

- `get<TRecord>(recordId: IRecordId): Promise<TRecord | null>` — GetItem, resolves mapper, returns typed record
- `put(record: IRecord<any>): Promise<void>` — resolves mapper via `record.getRecordId().getRecordTypeId()`, serializes, PutItem
- `del(recordId: IRecordId): Promise<void>` — DeleteItem by PK+SK
- `queryAll<TRecord>(recordId: IRecordId): Promise<TRecord[]>` — Query with internal pagination, deserializes each item via mapper
- `queryPaged<TRecord>(recordId: IRecordId, pageSize: number, startKey?): Promise<PagedResult<TRecord>>` — single-page Query, returns items + `lastEvaluatedKey`
- `update(recordId: IRecordId, attributes: Record<string, unknown>): Promise<void>` — UpdateItem on `record_data` fields. Attributes are pre-built by typed update builder functions co-located with each mapper.
- `transactWrite(items: TransactWriteItem[]): Promise<void>` — wraps `TransactWriteItemsCommand` (low-level, callers compose items)
- `batchGet(keys: { PK: string; SK: string }[]): Promise<DynamoItem[]>` — wraps `BatchGetItemCommand` (low-level, callers deserialize via mapper)
- `composeKey(segments: string[]): string` — joins segments with `#`
- `decomposeKey(key: string): string[]` — splits on `#`
- `exactSortKey(id: IRecordId): string` — composes the SK from an eq record ID (asserts operator is `"eq"`)

**`shared/auth-context.ts`**:

- Extracts `tenantId`, `userId`, `email`, `plan` from `event.requestContext.authorizer.lambda` (HTTP API v2 payload format)
- Throws `ForbiddenError` if any required field is missing

**`shared/errors.ts`**:

- Each error class extends `Error` and carries an `httpStatus: number` and `errorCode: string`
- `NotFoundError` (404), `ForbiddenError` (403), `ConflictError` (409), `ValidationError` (400)

**`shared/http-response.ts`**:

- `success(status, body?)` returns `{ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }`
- `error(err)` maps typed errors to `{ statusCode, body: { error: code, message } }`; unknown errors → 500

### Deliverables

1. A buildable `backend/` TypeScript project (`npm install && npx tsc --noEmit` passes)
2. All 9 record ID classes that produce correct PK/SK segments for every entity in the DynamoDB schema, plus query ID variants for entities with `begins_with`/`between` access patterns
3. All 9 typed domain record classes (`IRecord` implementations) with full business field definitions sourced from `BACKEND-SYSTEM-DESIGN.md` § 5
4. All 9 record mappers (`IRecordMapper` implementations) for DynamoDB serialization/deserialization, plus typed update builder functions
5. A mapper registry that resolves mappers by `getRecordTypeId()`
6. A `db.ts` module using the mapper registry: `get<T>`, `put`, `del`, `queryAll<T>`, `queryPaged<T>`, `update`, `transactWrite`, `batchGet`
7. Typed error classes and HTTP response helpers used by all handlers in later phases
8. Auth context extraction from API Gateway v2 event format

### Acceptance Criteria

- [x] `cd backend && npm install && npx tsc --noEmit` exits with code 0
- [x] Each record ID class's `getPartitionKeys()`, `getSortKeys()`, and `getOperator()` output matches the key schema in `BACKEND-SYSTEM-DESIGN.md` § 4
- [x] `composeKey(['tenant-001', 'WS', 'ws-001'])` returns `"tenant-001#WS#ws-001"`
- [x] `decomposeKey("tenant-001#WS#ws-001")` returns `["tenant-001", "WS", "ws-001"]`
- [x] Each mapper roundtrips correctly: `fromDynamo(toDynamo(record))` produces an equivalent record
- [x] `extractAuthContext(event)` returns `{ tenantId, userId, email, plan }` from a correctly shaped HTTP API v2 event
- [x] Error classes produce correct `httpStatus` and `errorCode` values
- [x] No runtime dependencies beyond `@aws-sdk/lib-dynamodb` and `@aws-sdk/client-dynamodb` (both excluded from bundles at deploy time)

> **Status: COMPLETE** — All 9 record entities implemented with record IDs, records, mappers, and barrel exports. Mapper registry registers all 9 mappers. `db.ts` provides get, put, del, queryAll, queryPaged, update, transactWrite, batchGet. See [`backend/shared/README.md`](../backend/shared/README.md) for the developer guide.

### Reference

- `BACKEND-SYSTEM-DESIGN.md` § 4 (DynamoDB Table Design), § 5 (Record Class Catalog), § 6 (Access Patterns)
- `backend/.cursor/rules/lambda-function.md` (naming conventions, module structure)

---

## Phase 2 — Auth Module + Lambda Authorizer

### Scope

Build the authentication system: a Lambda Authorizer that validates JWTs on every request, and the auth module with three handlers (Google Sign-In, Get Me, Logout). This phase unblocks all subsequent modules because every handler depends on the authorizer injecting `tenantId` and `userId` into the request context.

### Prerequisites

- Phase 1 complete (shared layer, record classes, db.ts)
- Google OAuth client ID and client secret (configured via environment variables; use placeholders for local testing)

### Files to Create

```
backend/
├── authorizer/
│   └── jwt-authorizer.ts               # Lambda authorizer: verify JWT, return IAM policy + context
├── modules/
│   └── auth/
│       ├── service.ts                   # IAuthService: googleSignIn(), getMe(), logout()
│       ├── types.ts                     # GoogleSignInRequest/Response, GetMeResponse
│       ├── jwt.ts                       # signJwt(), verifyJwt() using RS256 (or HS256 for dev)
│       └── index.ts                     # Barrel export
├── handlers/
│   └── auth/
│       ├── google-sign-in.ts            # POST /api/auth/google — exchange Google auth code, upsert user, issue JWT
│       ├── get-me.ts                    # GET  /api/auth/me     — return user profile + workspace list
│       └── logout.ts                    # POST /api/auth/logout — invalidate token (cookie clear)
```

### Key Implementation Details

**Lambda Authorizer (`authorizer/jwt-authorizer.ts`)**:

- Receives the `Authorization: Bearer <token>` header (or reads from cookie for production)
- Verifies JWT signature and expiry using `jose` or a lightweight JWT library
- Extracts claims: `sub` → `userId`, `tid` → `tenantId`, `email`, `plan`
- Returns an IAM policy allowing `execute-api:Invoke` plus context fields (`tenantId`, `userId`, `email`, `plan`)
- For unauthenticated routes (invitation info GET), the authorizer must return `isAuthorized: true` with empty context or the route should be configured without the authorizer in CDK

**Auth Service (`modules/auth/service.ts`)**:

- `googleSignIn({ code, redirectUri })`:
  1. Exchange the authorization `code` with Google's token endpoint (`https://oauth2.googleapis.com/token`) using the backend's `GOOGLE_CLIENT_SECRET` — server-to-server call, secret never exposed to client
  2. Verify the returned Google ID token against Google's public JWKS (cache the keys in Lambda memory across warm starts)
  3. Extract `sub`, `email`, `name`, `picture` from the verified token
  4. Look up user by email — query `UserProfileRecord` (for v1, use a well-known tenant `tenant-public`)
  5. If new user: create `UserProfileRecord` + `TenantRecord` (if first user) + default workspace + membership via `TransactWriteItems`
  6. If existing user: update `displayName` and `avatarUrl` if changed
  7. Issue a Meridian JWT with claims `{ sub: userId, tid: tenantId, email, plan, iss: 'meridian' }`
  8. Return `{ token, user: AuthMeResponse }` (or set httpOnly cookie and return user only)

- `getMe(tenantId, userId)`:
  1. GetItem `UserProfileRecord`
  2. Query `UserMembershipRecord` (begins_with `MEMBERSHIP#`) for workspace list
  3. Return `AuthMeResponse` with user profile + `availableWorkspaces: WorkspaceSummary[]`

- `logout()`: Clear the httpOnly cookie (set `Max-Age=0`). No server-side token blocklist for v1.

**JWT Module (`modules/auth/jwt.ts`)**:

- `signJwt(payload, secret)` — issue token with 1-hour expiry
- `verifyJwt(token, secret)` — verify and return claims
- Secret loaded from `process.env.JWT_SECRET` (for dev) or AWS Secrets Manager (for production)
- RS256 recommended for production; HS256 acceptable for initial development

### Deliverables

1. A Lambda Authorizer that validates JWTs and injects `tenantId`, `userId`, `email`, `plan` into the request context
2. `POST /api/auth/google` handler that exchanges a Google authorization code, creates or updates the user, and returns a session
3. `GET /api/auth/me` handler that returns the authenticated user's profile and workspace list
4. `POST /api/auth/logout` handler that clears the session
5. JWT signing and verification utilities

### Acceptance Criteria

- [x] The authorizer correctly decodes a valid JWT and returns context with `tenantId`, `userId`, `email`, `plan`
- [x] The authorizer returns a deny policy for expired, malformed, or missing tokens
- [x] `google-sign-in` handler: given a valid Google authorization code, exchanges it for tokens, creates a `UserProfileRecord` and returns a JWT
- [x] `google-sign-in` handler: for an existing user, does not duplicate the record, updates profile if name/avatar changed
- [x] `get-me` handler: returns the user profile plus an array of `WorkspaceSummary` objects (id, name, role from `UserMembershipRecord`)
- [x] `logout` handler: returns a `Set-Cookie` header that clears the auth cookie
- [x] All handlers use `extractAuthContext()` from shared layer (except `google-sign-in` which is pre-auth)
- [x] `npx tsc --noEmit` passes for the entire `backend/` project

> **Status: COMPLETE** — Lambda Authorizer verifies JWTs from Bearer header or cookie and injects context. Auth service handles Google Sign-In via OAuth Authorization Code flow (server-side code exchange with client secret, JWKS verification, user upsert, JWT issuance), Get Me (profile + workspace list), and Logout (cookie clear). See [`docs/AUTH-MODULE.md`](./AUTH-MODULE.md) for the developer guide.

### Reference

- `BACKEND-SYSTEM-DESIGN.md` § 3 (Lambda Authorizer), § 12 (Auth Flow), § 13 endpoints #1–#3
- `BACKEND-SYSTEM-DESIGN.md` § 5 (UserProfileRecord, UserMembershipRecord)

---

## Phase 3 — Workspace + Team Management Modules

> **Status: COMPLETE** — 2 service modules (workspace, team-management), 11 Lambda handlers, 3 shared utilities (slug, workspace-access, transactions/membership), soft-delete foundation applied to all 9 entities, `QueryFilter` support added to `db.ts`.
>
> **Post-phase fix (Phase 4 pre-work):** Added `verifyWorkspaceAccess` to `getWorkspace` service method — previously any authenticated user in the same tenant could read any workspace metadata. Updated `GetWorkspaceRequest` to include `userId` and the handler to pass it.

### Scope

Build two modules that share a data boundary: workspace CRUD (4 handlers) and team management (7 handlers). These are grouped because member operations require workspace context and the `TeamMember` read model is a join of `UserProfileRecord` + `WorkspaceMemberRecord`.

### Prerequisites

- Phase 1 complete (shared layer, record classes)
- Phase 2 complete (auth module — workspace creation needs an authenticated user; `get-me` returns workspace list via `UserMembershipRecord`)

### Files to Create

```
backend/
├── modules/
│   ├── workspace/
│   │   ├── service.ts                   # IWorkspaceService: create, list, get, delete
│   │   ├── types.ts                     # CreateWorkspaceRequest/Response, etc.
│   │   └── index.ts
│   └── team-management/
│       ├── service.ts                   # ITeamService: getCurrentMember, listMembers, getMember, delete, approve, reject, updateProfile
│       ├── types.ts                     # ListMembersResponse, UpdateProfileRequest, etc.
│       └── index.ts
├── handlers/
│   ├── workspace/
│   │   ├── create-workspace.ts          # POST   /api/workspaces
│   │   ├── list-workspaces.ts           # GET    /api/workspaces
│   │   ├── get-workspace.ts             # GET    /api/workspaces/{wsId}
│   │   └── delete-workspace.ts          # DELETE /api/workspaces/{wsId}
│   └── team-management/
│       ├── get-current-member.ts        # GET    /api/workspaces/{wsId}/members/me
│       ├── update-member-profile.ts     # PATCH  /api/workspaces/{wsId}/members/me
│       ├── list-members.ts              # GET    /api/workspaces/{wsId}/members
│       ├── get-member.ts               # GET    /api/workspaces/{wsId}/members/{id}
│       ├── delete-member.ts             # DELETE /api/workspaces/{wsId}/members/{id}
│       ├── approve-member.ts            # POST   /api/workspaces/{wsId}/members/{id}/approve
│       └── reject-member.ts             # POST   /api/workspaces/{wsId}/members/{id}/reject
├── shared/
│   └── transactions/
│       └── membership.ts               # Reusable TransactWriteItems templates for dual-write membership (create, delete, status change)
```

### Key Implementation Details

**Workspace Service**:

- `createWorkspace(tenantId, userId, { name, description })`:
  1. Generate `workspaceId` (UUID) and `slug` (from name via `toSlug()`)
  2. `TransactWriteItems`: put `WorkspaceMetaRecord` + put `WorkspaceMemberRecord` (role: admin, status: active) + put `UserMembershipRecord`
  3. Return the created `Workspace` with `mode: 'prod'` and `memberCount: 1`

- `listWorkspaces(tenantId, userId)`:
  1. Query `UserMembershipRecord` (PK: `{t}#USER#{userId}`, SK begins_with `MEMBERSHIP#`)
  2. For each membership, construct a `WorkspaceSummary` from the denormalized fields (`workspaceName`, `workspaceSlug`)
  3. Return `Workspace[]` — no BatchGetItem needed because membership records carry denormalized workspace name/slug

- `getWorkspace(tenantId, wsId)`:
  1. GetItem `WorkspaceMetaRecord`
  2. Read `memberCount` from `record_data` (maintained by DynamoDB Streams counter, or compute at query time for v1)
  3. Return `Workspace` with `mode: 'prod'`

- `deleteWorkspace(tenantId, wsId, userId)`:
  1. Verify caller is admin (GetItem `WorkspaceMemberRecord`, check `role === 'admin'`)
  2. Delete `WorkspaceMetaRecord` (for v1, this is sufficient; orphan cleanup is a future Stream processor)

**Team Management Service**:

- `listMembers(tenantId, wsId)`:
  1. Query `WorkspaceMemberRecord` (PK: `{t}#WS#{wsId}`, SK begins_with `MEMBER#`)
  2. Extract `userId` from each SK
  3. `BatchGetItem` to fetch `UserProfileRecord` for all member userIds
  4. Join: merge `UserProfileRecord` fields (displayName, avatarUrl, timezone, collaborationWindows) with `WorkspaceMemberRecord` fields (role, status, joinedVia, source)
  5. Return `TeamMember[]`

- `updateMemberProfile(tenantId, userId, { timezone?, collaborationWindows? })`:
  1. `UpdateItem` on `UserProfileRecord` — update `record_data.timezone` or `record_data.collaborationWindows`
  2. This is a user-level write, not workspace-scoped (one source of truth per user)

- `approveMember` / `rejectMember`: use the dual-write transaction template from `shared/transactions/membership.ts`

**Workspace Access Verification** — every workspace-scoped handler must:

1. Extract `tenantId` and `userId` from authorizer context
2. GetItem `WorkspaceMemberRecord` (PK: `{t}#WS#{wsId}`, SK: `MEMBER#{userId}`)
3. Verify `status === 'active'`; for admin operations also verify `role === 'admin'`
4. Return 403 if verification fails

This check should be a reusable helper in `shared/` (e.g., `verifyWorkspaceAccess(tenantId, wsId, userId, requiredRole?)`).

### Deliverables

1. Workspace CRUD: create (with admin membership), list (from denormalized records), get (with member count), delete (admin only)
2. Team management: list members with User+Membership join via BatchGetItem, get single member, approve/reject pending, delete member, update profile (timezone, collaboration windows)
3. Dual-write transaction templates for membership create/delete/status-change
4. Reusable workspace access verification helper

### Acceptance Criteria

- [x] `create-workspace` creates 3 records atomically (WorkspaceMeta + WorkspaceMember + UserMembership) and returns a `Workspace` with `mode: 'prod'`
- [x] `list-workspaces` returns only workspaces the authenticated user is a member of
- [x] `list-members` returns `TeamMember[]` with fields from both User and Membership records
- [x] `update-member-profile` with `{ timezone: "America/New_York" }` updates the `UserProfileRecord` and returns 204
- [x] `approve-member` changes status from `pending` to `active` in both `WorkspaceMemberRecord` and `UserMembershipRecord` atomically
- [x] `delete-member` soft-deletes both membership records atomically (status → `'deleted'`)
- [x] All workspace-scoped handlers return 403 when the caller is not an active member
- [x] Admin-only handlers (delete workspace, delete member, approve, reject) return 403 when caller's role is not `admin`
- [x] `npx tsc --noEmit` passes

### Reference

- `BACKEND-SYSTEM-DESIGN.md` § 5 (WorkspaceMetaRecord, WorkspaceMemberRecord, UserMembershipRecord, UserProfileRecord)
- `BACKEND-SYSTEM-DESIGN.md` § 6 (R1–R5, W1–W7)
- `BACKEND-SYSTEM-DESIGN.md` § 7 Route Table (Workspace Module, Team Management Module)
- `BACKEND-SYSTEM-DESIGN.md` § 13 endpoints #4–#15, Workspace Access Verification
- `BACKEND-SYSTEM-DESIGN.md` § 14 (MockStore method → DynamoDB operation mapping for resolveTeamMember, resolveTeamMembers)

---

## Phase 4 — Availability Module

> **Status: COMPLETE** — 1 service module (availability), 7 Lambda handlers, 9 service methods. Availability CRUD with SK-change handling, privacy stripping for non-author entries, unavailability CRUD with date-range queries. Heatmap and preferred-slots computation intentionally omitted server-side — the frontend computes these client-side from raw availability data (design deviation, see note below).
>
> **Design deviation:** Endpoints #18 (`GET /heatmap`) and #22 (`GET /preferred-slots`) from the original design doc are not implemented. Instead, `GET /availability` (no query params) returns all workspace members' availability with privacy stripping, and the frontend uses its existing `buildHeatMap()` and `computeBestSlots()` to compute locally. This reduces backend complexity and avoids duplicating computation logic already present in the frontend. See Phase 7 tech debt section for the `RestCalendarApi` wiring changes required.

### Scope

Build the availability module: 7 handlers covering availability CRUD and unavailability management. The `AvailabilityRecord` has the most complex SK structure (recurrence type + day/date encoding). The `get-availability` handler is a 3-in-1 dispatcher that serves author, member, and all-workspace availability based on query parameters.

### Prerequisites

- Phase 1 complete (shared layer, record classes — specifically `AvailabilityRecord` and `UnavailabilityRecord`)
- Phase 3 complete (workspace access verification helper)

### Files Created

```
backend/
├── modules/
│   └── availability/
│       ├── service.ts                   # resolveAvailabilityService(): 9 methods
│       ├── types.ts                     # Request/response types for all 9 operations
│       └── index.ts                     # Barrel export
├── handlers/
│   └── availability/
│       ├── get-availability.ts          # GET  /api/workspaces/{wsId}/availability?type=author | ?ownerId={id} | (all)
│       ├── create-availability.ts       # POST   /api/workspaces/{wsId}/availability
│       ├── update-availability.ts       # PATCH  /api/workspaces/{wsId}/availability/{id}
│       ├── delete-availability.ts       # DELETE /api/workspaces/{wsId}/availability/{id}
│       ├── get-unavailability.ts        # GET    /api/workspaces/{wsId}/calendar/unavailability?weekStart=
│       ├── create-unavailability.ts     # POST   /api/workspaces/{wsId}/calendar/unavailability
│       └── delete-unavailability.ts     # POST   /api/workspaces/{wsId}/calendar/unavailability/delete
```

### Key Implementation Details

**Get Availability (3-in-1 handler — `get-availability`)**:

A single handler serves `GET /api/workspaces/{wsId}/availability` and dispatches based on query parameters:

- `?type=author` — Returns author's entries (`ownerId === userId`) with `type: 'author'`, full `label` and `color`. When `weekStart` is provided, runs two parallel queries (weekly + once-range); otherwise returns only weekly entries.
- `?ownerId={id}` — Returns a specific member's entries with `type: 'other'`, `label` and `color` stripped to `null` (privacy rule).
- No `type`/`ownerId` params — Returns ALL workspace entries excluding the requesting user, with `type: 'other'`, `label` and `color` stripped. This is the data source the frontend uses to build the heatmap client-side.

**Privacy Stripping (`toPublicAvailability` helper)**:

The service module has two mapping functions:
- `toAuthorAvailability(record)` — maps `AvailabilityRecord` to the API `Availability` shape with `type: 'author'`, preserving `label` and `color`.
- `toPublicAvailability(record)` — maps with `type: 'other'`, omits `label` and `color`. Used by both `getMemberAvailability` and `getAllMemberAvailability`.

**Availability CRUD**:

- `create`: Generate UUID, stamp `createdAtUtc`/`updatedAtUtc`, PutItem on `AvailabilityRecord`
- `update`: Find existing via query `begins_with OWNER#{userId}#`, filter for `availId` in SK suffix. If recurrence or day/date changed (SK changes), delete old + put new in `TransactWriteItems`. Otherwise, `UpdateItem` on `record_data` fields.
- `delete`: Find via same query pattern, then DeleteItem

**Unavailability**:

- SK is `{date}#{padStart(startMinute,4,'0')}#{padStart(endMinute,4,'0')}` — zero-padded for lexicographic sorting
- `get-unavailability`: Query PK `{t}#UNAVAIL#{wsId}#{userId}`, SK `between {weekStart}` and `{weekEnd}\xff` — only returns the authenticated user's own slots (privacy by design)
- `create-unavailability`: PutItem with composed SK
- `delete-unavailability`: POST with body containing the slot; compose SK from body fields, DeleteItem

### Deliverables

1. Author availability retrieval with two-query merge (recurring + once for requested week)
2. Member availability retrieval with privacy stripping (no label, no color)
3. All-workspace availability endpoint for client-side heatmap computation
4. Availability CRUD with SK-change handling for recurrence/day mutations
5. Unavailability CRUD with zero-padded composite SK and date-range queries

### Acceptance Criteria

- [x] `get-availability?type=author&weekStart=2026-04-20` returns only recurring entries and once-entries within that week, with `type: 'author'`, `label`, and `color` present
- [x] `get-availability?ownerId={id}` returns entries with `type: 'other'` and `label`/`color` omitted
- [x] `get-availability` (no params) excludes the requesting user's entries and returns all other workspace members' availability with privacy stripping
- [x] `update-availability` changing `recurrence` from `weekly` to `once` deletes the old record and creates a new one atomically
- [x] `delete-availability` for an author entry succeeds; for a non-author entry returns 404 (not found in their entries)
- [x] `get-unavailability` with `weekStart` returns only slots within that week's date range, only for the authenticated user
- [x] `delete-unavailability` POST with `{ date, startMinute, endMinute }` in body deletes the correct record
- [x] `npx tsc --noEmit` passes

### Reference

- `BACKEND-SYSTEM-DESIGN.md` § 5 (AvailabilityRecord, UnavailabilityRecord)
- `BACKEND-SYSTEM-DESIGN.md` § 6 (R6–R10, R13, W8–W12)
- `BACKEND-SYSTEM-DESIGN.md` § 7 Route Table (Availability Module)
- `BACKEND-SYSTEM-DESIGN.md` § 13 endpoints #16–#25, Privacy Rules
- `meridian/AGENTS.md` — HeatCell type definition, computeEffectiveAvailability logic, buildHeatMap with timezone conversion

---

## Phase 5 — Invitation Module

### Scope

Build the invitation system: 7 handlers covering invitation creation, listing, revocation, the public invitation info endpoint, and the accept/decline flow. The accept flow is the most complex operation in the system — a `TransactWriteItems` across 3 items with server-side HMAC verification.

### Prerequisites

- Phase 1 complete (shared layer, record classes — specifically `InvitationRecord`)
- Phase 3 complete (workspace access verification, membership transaction templates)

### Files to Create

```
backend/
├── modules/
│   └── invitation/
│       ├── service.ts                   # IInvitationService: 7 methods
│       ├── types.ts                     # CreateMemberInvitationRequest, AcceptResult, etc.
│       ├── hmac.ts                      # Server-side HMAC generation + verification
│       ├── code.ts                      # Encode/decode invitation code (base64 payload)
│       └── index.ts
├── handlers/
│   └── invitation/
│       ├── create-member-invitation.ts  # POST   /api/workspaces/{wsId}/invitations/member
│       ├── create-public-invitation.ts  # POST   /api/workspaces/{wsId}/invitations/public
│       ├── list-invitations.ts          # GET    /api/workspaces/{wsId}/invitations
│       ├── revoke-invitation.ts         # DELETE /api/workspaces/{wsId}/invitations/{id}
│       ├── get-invitation-info.ts       # GET    /api/invitations/{code}
│       ├── accept-invitation.ts         # POST   /api/invitations/{code}/accept
│       └── decline-invitation.ts        # POST   /api/invitations/{code}/decline
├── shared/
│   └── transactions/
│       └── accept-invitation.ts         # TransactWriteItems for invite accept (W4)
```

### Key Implementation Details

**Invitation Code Encoding (`modules/invitation/code.ts`)**:

- Encode: `btoa("tenantId:workspaceId:invitationId.hmacSignature")`
- Decode: reverse — extract `tenantId`, `workspaceId`, `invitationId`, `signature`
- No mode prefix in production codes (mode prefix is a frontend-only concept for mock/local)

**Server-Side HMAC (`modules/invitation/hmac.ts`)**:

- Generate: `HMAC-SHA256(secret, "tenantId:workspaceId:invitationId")` using a server-side secret from environment variable or Secrets Manager
- Verify: recompute and compare (constant-time comparison)
- The client-side HMAC (using email or `"public"` as key) is a UX hint only — the server ignores it and uses its own secret

**Create Invitation (admin only)**:

- `createMemberInvitation`: Generate UUID, compute server-side HMAC, encode full code, PutItem `InvitationRecord` with `email` set
- `createPublicInvitation`: Same flow but `email` is absent, `maxUses` is optional

**Get Invitation Info (unauthenticated)**:

- Decode the base64 code → extract `tenantId`, `workspaceId`, `invitationId`
- Verify server-side HMAC
- GetItem `InvitationRecord` (direct lookup, no GSI)
- GetItem `WorkspaceMetaRecord` for workspace details
- Return `WorkspaceInvitationInfo` (workspace name, description, inviter name, invitation status)
- Do not require authentication — this endpoint serves the public invitation landing page

**Accept Invitation (authenticated, `TransactWriteItems`)**:

- Decode code → verify HMAC → GetItem `InvitationRecord`
- Validate: status is `active`, not expired, not at capacity, user not already a member
- `TransactWriteItems` with 3 items:
  1. Update `InvitationRecord`: increment `useCount`, set `acceptedBy`/`acceptedAtUtc` (for email invitations set `status: 'accepted'`)
  2. Put `WorkspaceMemberRecord`: `status: 'pending'` if `requiresApproval`, else `'active'`; `joinedVia: invitationId`
  3. Put `UserMembershipRecord`: denormalized membership for user's workspace list
- Condition on item 2: `attribute_not_exists(PK)` to prevent duplicate membership
- Return `AcceptResult: { workspaceId, slug, status: 'joined' | 'pending_approval' }`

**Decline Invitation**: No-op by design. Return 204. The admin is not notified.

### Deliverables

1. Invitation CRUD for both email-targeted and public invitations (admin only)
2. Public invitation info endpoint (no auth required) with direct GetItem lookup via decoded code
3. Accept flow with TransactWriteItems across 3 items, server-side HMAC verification, and validation guards
4. Server-side HMAC generation using a secret key (not the client-side UX key)
5. Invitation code encode/decode utilities

### Acceptance Criteria

- [x] `create-member-invitation` generates a valid base64 code with server-side HMAC, stores `InvitationRecord` with `email` set
- [x] `create-public-invitation` generates a code without email, `maxUses` is respected
- [x] `list-invitations` returns all invitations for the workspace (admin only)
- [x] `revoke-invitation` sets `status: 'revoked'` on the record
- [x] `get-invitation-info` works without authentication; returns workspace name, description, invitation status
- [x] `get-invitation-info` returns a 404-equivalent response for an expired or revoked invitation
- [x] `accept-invitation` creates membership records atomically, increments `useCount`, returns `AcceptResult`
- [x] `accept-invitation` rejects: expired invitation (403), at-capacity (403), already a member (409), invalid HMAC (403)
- [x] `decline-invitation` returns 204 with no side effects
- [x] `npx tsc --noEmit` passes

> **Status: COMPLETE** — 1 service module (invitation), 7 Lambda handlers, 2 utility modules (HMAC, code encode/decode), 1 cross-entity transaction template. Server-side HMAC-SHA256 with constant-time verification via `crypto.timingSafeEqual`. Accept flow uses atomic `TransactWriteItems` across 3 items with `attribute_not_exists(PK)` duplicate prevention. `get-invitation-info` is unauthenticated (uses plain `APIGatewayProxyEventV2`). `decline-invitation` is a no-op by design.

### Reference

- `BACKEND-SYSTEM-DESIGN.md` § 5 (InvitationRecord)
- `BACKEND-SYSTEM-DESIGN.md` § 6 (R11–R12, W4, W13–W14)
- `BACKEND-SYSTEM-DESIGN.md` § 7 Route Table (Invitation Module)
- `BACKEND-SYSTEM-DESIGN.md` § 9 (Invitation Flow — why no GSI, accept TransactWriteItems, HMAC verification)
- `BACKEND-SYSTEM-DESIGN.md` § 13 endpoints #26–#32, Workspace Access Verification (invitation endpoints section)

---

## Phase 6 — CDK Infrastructure + Deployment

### Scope

Scaffold the CDK project and define 3 independent stacks that deploy the entire Meridian application to AWS. This phase takes the Lambda handlers from Phases 2–5 and the DynamoDB schema from the design doc and wires them into deployable infrastructure. It also includes the optional DynamoDB Streams membership counter.

### Prerequisites

- Phase 1–5 complete (all backend code: shared layer, authorizer, 4 modules, ~28 handlers)
- AWS CLI configured with appropriate permissions
- A Route 53 hosted zone for the target domain

### Files to Create

```
infra/
├── package.json                         # CDK dependencies
├── tsconfig.json
├── cdk.json                             # CDK configuration
├── bin/
│   └── infra.ts                         # App entry: instantiate 3 stacks
├── lib/
│   ├── ssm-paths.ts                     # Shared SSM parameter path constants
│   ├── platform-stack.ts               # DynamoDB table + S3 uploads bucket + SSM params
│   ├── backend-stack.ts                # HTTP API + Lambda Authorizer + ~31 Lambda handlers + SSM param
│   ├── frontend-stack.ts               # S3 SPA bucket + CloudFront + ACM + Route 53 + /api/* proxy
│   └── stream-processors/
│       └── membership-counter.ts        # DynamoDB Streams Lambda for memberCount
```

### Key Implementation Details

**`lib/ssm-paths.ts`**:

```typescript
export const SSM = {
  TABLE_NAME: '/meridian/platform/table-name',
  TABLE_ARN: '/meridian/platform/table-arn',
  UPLOADS_BUCKET_NAME: '/meridian/platform/uploads-bucket-name',
  UPLOADS_BUCKET_ARN: '/meridian/platform/uploads-bucket-arn',
  API_URL: '/meridian/backend/api-url',
} as const;
```

**`lib/platform-stack.ts`** (deploy once, RETAIN policy):

- Single DynamoDB table `MeridianTable`: PK (String) + SK (String), PAY_PER_REQUEST, DynamoDB Streams with NEW_AND_OLD_IMAGES
- S3 uploads bucket (BLOCK_ALL public access, RETAIN)
- Write table name, table ARN, bucket name, bucket ARN to SSM

**`lib/backend-stack.ts`** (deploy on code changes):

- Read platform resource references from SSM
- Create the Lambda Authorizer from `backend/authorizer/jwt-authorizer.ts`
- Create an HTTP API (v2) with the authorizer as default
- Define a `routes` array with all ~31 handler entries (name, entry path, method, path)
- Loop: for each route, create a `NodejsFunction` with esbuild bundling (ESM, minify, sourceMap, external `@aws-sdk/*`), grant `table.grantReadWriteData()`, add route to HTTP API
- Unauthenticated routes (`GET /api/invitations/{code}`) must be added without the authorizer
- Environment variables on all Lambdas: `TABLE_NAME`, `JWT_SECRET` (from Secrets Manager or env)
- Write API URL to SSM

**`lib/frontend-stack.ts`** (deploy on SPA rebuilds):

- S3 bucket for static files (DESTROY policy, BLOCK_ALL)
- ACM certificate with DNS validation via Route 53
- CloudFront distribution:
  - Default behavior: S3 origin with OAC
  - Additional behavior `/api/*`: HttpOrigin pointing to API Gateway domain (extracted from SSM API URL), CACHING_DISABLED, ALL_VIEWER_EXCEPT_HOST_HEADER, ALLOW_ALL methods
  - Error response: 403 → 200 `/index.html` (SPA routing)
- Route 53 A record alias to CloudFront
- `BucketDeployment` from `meridian/dist/`

**Membership Counter Stream Processor**:

- Triggered by DynamoDB Streams on INSERT/DELETE/MODIFY of items where SK matches `MEMBER#*`
- On INSERT with `status: 'active'` → atomic increment `memberCount` on `WorkspaceMetaRecord`
- On DELETE with `status: 'active'` → atomic decrement
- On MODIFY `pending` → `active` → increment; `active` → other → decrement

### Deliverables

1. Three independently deployable CDK stacks communicating via SSM parameters
2. `PlatformStack`: DynamoDB table with correct schema + Streams + S3 bucket
3. `BackendStack`: HTTP API Gateway v2 with Lambda Authorizer + all ~31 Lambda handlers wired to routes + per-handler esbuild bundling
4. `FrontendStack`: S3 + CloudFront with same-origin `/api/*` proxy to API Gateway + ACM + Route 53
5. DynamoDB Streams membership counter (optional but recommended)
6. Successful first deployment to AWS (`cdk deploy --all`)

### Acceptance Criteria

- [x] `cd infra && npm install && npx cdk synth` generates valid CloudFormation for all 3 stacks
- [ ] `npx cdk deploy MeridianPlatform` creates the DynamoDB table and S3 bucket; SSM parameters are written
- [ ] `npx cdk deploy MeridianBackend` creates the HTTP API, Lambda Authorizer, and all Lambda functions; SSM API URL is written
- [ ] `npx cdk deploy MeridianFrontend` creates S3 bucket, CloudFront distribution with `/api/*` proxy, ACM certificate, and Route 53 record
- [ ] `GET https://{domain}/api/auth/me` (with valid JWT) returns a user profile through CloudFront → API Gateway → Lambda → DynamoDB
- [ ] `GET https://{domain}/workspaces/demo/schedule` returns `index.html` (SPA routing via CloudFront error response)
- [ ] `npx cdk destroy MeridianBackend` removes Lambda + API Gateway without affecting DynamoDB data
- [ ] Each Lambda bundle is < 50KB (excluding SDK)
- [x] The membership counter Stream processor correctly increments/decrements `memberCount` on workspace metadata

> **Status: COMPLETE** — 3-stack CDK architecture (`MeridianPlatform`, `MeridianBackend`, `MeridianFrontend`) with SSM-based cross-stack communication. PlatformStack: DynamoDB table with LSI (`OwnerIdIndex`) + Streams + S3 uploads bucket. BackendStack: HTTP API v2 with Lambda Authorizer, 28 handler Lambdas (3 unauthenticated routes), per-handler esbuild bundling. FrontendStack: S3 + CloudFront with `/api/*` proxy, ACM + Route 53. Membership counter stream processor with DynamoDB Streams filter for `MEMBER#*` SK pattern. `npx tsc --noEmit` passes clean.

### Reference

- `BACKEND-SYSTEM-DESIGN.md` § 1 (Architecture Overview — request flow, 3 stacks)
- `BACKEND-SYSTEM-DESIGN.md` § 2 (API Gateway Configuration)
- `BACKEND-SYSTEM-DESIGN.md` § 7 (Lambda Module Map — full route table, handler packaging)
- `BACKEND-SYSTEM-DESIGN.md` § 8 (DynamoDB Streams Processors)
- `BACKEND-SYSTEM-DESIGN.md` § 10 (Tenant Isolation — IAM LeadingKeys)
- `infra/aws-deployment-guide.md` (full CDK guide with stack code samples, SSM paths, deployment commands)

---

## Phase 7 — Frontend Production Wiring

### Scope

Wire the existing frontend to the deployed backend. The frontend already has `Rest*Api` implementations for all four API domains — this phase activates them by fixing configuration, adding the auth flow, and aligning request/response handling with the real backend. These changes touch only the `meridian/src/` directory.

### Prerequisites

- Phase 6 complete (backend deployed and reachable at `/api/*` via CloudFront)
- The frontend SPA is buildable (`cd meridian && npm run build`)

### Files to Modify

```
meridian/
├── package.json                         # Remove @react-oauth/google dependency
├── index.html                           # Update CSP connect-src for API origin
├── src/
│   ├── main.tsx                         # Remove GoogleOAuthProvider wrapper
│   ├── services/api/resolve.ts          # Fix resolveMode() to read VITE_API_MODE
│   ├── services/api/http.ts             # Add credentials: 'include' for cookie-based auth
│   ├── services/api/calendar/
│   │   ├── types.ts                     # Add weekStart param to ICalendarApi.getAuthorAvailability
│   │   ├── rest/RestCalendarApi.ts      # Pass weekStart query param
│   │   ├── mock/MockCalendarApi.ts      # Accept weekStart, filter once-entries
│   │   └── local/LocalCalendarApi.ts    # Accept weekStart, filter once-entries
│   ├── context/AuthContext.tsx           # Add prod auth flow: session restore via GET /api/auth/me
│   ├── components/pages/LoginPage.tsx   # Replace GoogleLogin popup with redirect button
│   ├── components/pages/AuthCallbackPage.tsx  # NEW: Handle /auth/callback redirect from Google
│   ├── lib/routing/routes/auth-callback.ts    # NEW: Route definition for /auth/callback
│   ├── lib/routing/index.ts             # Register auth-callback route
│   ├── lib/google-jwt.ts               # REMOVE: No longer needed (backend verifies tokens)
│   ├── App.tsx                          # Add AuthCallbackPage as public route in AuthGate
│   ├── hooks/useAuthorAvailability.ts   # Pass weekStart from useWeekNavigation
│   ├── services/api/invite/
│   │   ├── public.ts                    # Use createHttpClient() instead of raw fetch
│   │   └── accept.ts                    # Use createHttpClient() instead of raw fetch
```

### Key Implementation Details

**Gap 1: `resolveMode()` (`services/api/resolve.ts`)**:

Current: returns `'local'` unconditionally.
Fix: return `(import.meta.env.VITE_API_MODE as ApiMode) ?? 'local'`.
One-line change, but it activates the entire `Rest*Api` code path when `VITE_API_MODE=prod`.

**Gap 2: `weekStart` on Author Availability**:

- Add optional `weekStart?: string` parameter to `ICalendarApi.getAuthorAvailability()`
- `RestCalendarApi`: append `&weekStart={weekStart}` to the query string
- `MockCalendarApi` and `LocalCalendarApi`: when `weekStart` is provided, filter once-entries to only those whose `date` falls within the week (currently they return all entries; the frontend filters client-side)
- `useAuthorAvailability` hook: pass `weekStart` from the current `weekDates[0]` (Monday)

**Gap 3: Auth Flow for Production (Authorization Code Redirect)**:

The frontend must switch from `@react-oauth/google` popup (ID token) to a standard OAuth 2.0 Authorization Code redirect flow. The backend now expects `{ code, redirectUri }` at `POST /api/auth/google` and exchanges the code for tokens server-side using the client secret.

**Remove the popup infrastructure:**
- `meridian/package.json`: remove `@react-oauth/google` dependency
- `meridian/src/main.tsx`: remove `GoogleOAuthProvider` wrapper (keep `VITE_GOOGLE_CLIENT_ID` in env — it's still used for the authorize URL)
- `meridian/src/lib/google-jwt.ts`: delete this file (client-side JWT decode is no longer needed; the backend verifies tokens)
- `meridian/src/context/AuthContext.tsx`: remove `import { decodeGoogleCredential }` and the `login(credential)` path that decodes a Google JWT

**Replace LoginPage with redirect button:**
- `meridian/src/components/pages/LoginPage.tsx`: replace `<GoogleLogin>` with a button that redirects to:
  ```
  https://accounts.google.com/o/oauth2/v2/auth?
    client_id={VITE_GOOGLE_CLIENT_ID}
    &redirect_uri={window.location.origin}/auth/callback
    &response_type=code
    &scope=openid+email+profile
    &state={csrfToken}
  ```
  Generate a random `state` value and store it in `sessionStorage` before redirecting (CSRF protection).
  The "See Demo" button and `enterDemo()` flow remain unchanged.

**Add /auth/callback route and page:**
- `meridian/src/lib/routing/routes/auth-callback.ts`: new route definition matching `/auth/callback`
- `meridian/src/lib/routing/index.ts`: register the new route
- `meridian/src/components/pages/AuthCallbackPage.tsx`: new page that:
  1. Extracts `code` and `state` from URL query params
  2. Validates `state` against the value in `sessionStorage` (reject if mismatch)
  3. POSTs `{ code, redirectUri: '{origin}/auth/callback' }` to `POST /api/auth/google`
  4. On success: the backend sets an httpOnly cookie; the response includes user profile data; call a new `AuthContext.loginFromSession(profile)` method
  5. Navigates to the `returnUrl` (if stored before redirect) or `/`
  6. On error: navigates to `/login` with an error message
- `meridian/src/App.tsx` (AuthGate): add `/auth/callback` as a public route fast-path (like `/invite/{code}`), rendering `AuthCallbackPage` before auth check

**Update AuthContext for prod:**
- `AuthContext.tsx` changes:
  1. Remove `login(credential: string)` in favor of two new methods:
     - `loginRedirect()`: builds the Google authorize URL and does `window.location.href = url` (called from LoginPage button)
     - `loginFromSession(profile: AuthMeResponse)`: called by AuthCallbackPage after successful code exchange; persists userId, sets user, sets `mode: 'prod'`, sets `status: 'ready'`
  2. On startup when `envMode === 'prod'`: set `status: 'loading'`, call `GET /api/auth/me` — if the cookie is valid the server returns the user profile and the app transitions to `'ready'`; if 401, transition to `'unauthenticated'` (show LoginPage)
  3. `logout()` in prod: call `POST /api/auth/logout` to clear the httpOnly cookie, then clear local state
  4. Keep existing mock/local `login(credential)` + `enterDemo()` behavior unchanged behind a mode check

**Update CSP:**
- `meridian/index.html`: `connect-src` must include the API origin (e.g. `https://api.yourdomain.com` or `'self'` if same-origin via CloudFront). The existing `https://accounts.google.com` entries for `script-src` and `frame-src` can be removed if Google JS SDK is no longer loaded (only a plain redirect is used now)

**Gap 4: Cookie vs Bearer (`services/api/http.ts`)**:

- Add `credentials: 'include'` to all `fetch` calls in `HttpClient` when in prod mode
- In prod mode, do not set the `Authorization` header (the httpOnly cookie is sent automatically)
- In mock/local mode, keep the existing Bearer token behavior

**Gap 5: Standalone Invite Functions**:

- `invite/public.ts` and `invite/accept.ts` currently use raw `fetch` with manual `Authorization` header injection
- Refactor to use `createHttpClient()` from `resolve.ts` so error handling, auth, and base URL are consistent
- In prod mode, the httpOnly cookie handles auth; the standalone functions just need `credentials: 'include'`

**Gap 6: Error Response Handling**:

- `HttpClient.onError` should parse the documented error format `{ error: string, message: string }` from the backend
- Surface structured errors to the UI (currently the client may only check HTTP status codes)

### Deliverables

1. `VITE_API_MODE=prod` activates the REST API code path end-to-end
2. Google Sign-In uses authorization code redirect flow; backend exchanges code for tokens and sets an httpOnly session cookie
3. All API calls in prod mode use cookie-based authentication (no localStorage JWT)
4. Author availability requests include `weekStart` for server-side filtering
5. Standalone invitation functions use the shared HTTP client
6. Error responses from the backend are parsed and surfaced as structured errors

### Acceptance Criteria

- [x] With `VITE_API_MODE=prod`, the app authenticates via Google authorization code redirect flow through the backend (no popup, no `@react-oauth/google`)
- [ ] After login, `GET /api/auth/me` succeeds (cookie sent automatically) and the app loads workspaces
- [ ] Creating, moving, and deleting availability blocks persists to DynamoDB and survives page reload
- [ ] The heatmap displays data from other users' availability stored in DynamoDB (computed client-side via `buildHeatMap()` over `GET /availability` response, not a dedicated backend endpoint)
- [ ] Team management page shows members fetched from the backend with correct roles and statuses
- [ ] Invitation creation, acceptance, and revocation work end-to-end through the backend
- [x] `VITE_API_MODE=local` (default) behavior is completely unchanged — all existing mock/local functionality works identically
- [x] `npx tsc --noEmit -p tsconfig.app.json` passes with zero errors
- [x] `npx vite build` produces a working production build

> **Status: COMPLETE** — All 7 gaps resolved. `resolveMode()` reads `VITE_API_MODE`. `HttpClient` uses `credentials: 'include'` in prod mode. Auth flow migrated to OAuth redirect (no more `@react-oauth/google`). `AuthCallbackPage` handles `/auth/callback` with CSRF state validation. `AuthContext` supports prod session restore via `GET /api/auth/me`. `getPreferredSlots()` removed from `ICalendarApi`. `RestCalendarApi.getHeatMap()` fetches raw availability and computes client-side. `weekStart` param added to `getAuthorAvailability()`. Standalone invite functions refactored to use `createHttpClient()`. Error responses parse structured `{ error, message }` bodies. CSP updated to remove Google JS SDK references.

### Tech Debt from Phase 4: Client-Side Heatmap/Preferred-Slots Wiring (Resolved)

Phase 4 intentionally omitted the `/heatmap` and `/preferred-slots` backend endpoints. This was resolved in Phase 7:

**Gap 7 (resolved): `RestCalendarApi` heatmap/preferred-slots methods**

- `getHeatMap()` was rewritten to fetch `GET /workspaces/{wsId}/availability` (no type/ownerId params) and call `buildHeatMap()` from `calendar/utils.ts` client-side, mirroring the `LocalCalendarApi.getHeatMap()` pattern.
- `getPreferredSlots()` was removed from the `ICalendarApi` interface and all implementations since `useBestSlots` computes client-side from `authorAvailability` + `heatCells`.

**Files modified in Phase 7:**

```
meridian/src/
├── services/api/calendar/types.ts              # Removed getPreferredSlots() from ICalendarApi
├── services/api/calendar/rest/RestCalendarApi.ts  # Rewrote getHeatMap(), removed getPreferredSlots()
├── services/api/calendar/SaveGuardCalendarApi.ts  # Removed getPreferredSlots() delegation
├── services/api/calendar/mock/MockCalendarApi.ts  # Aligned with interface changes
├── services/api/calendar/local/LocalCalendarApi.ts # Aligned with interface changes
```

### Reference

- `BACKEND-SYSTEM-DESIGN.md` § 13 (full REST API contract, error format)
- `BACKEND-SYSTEM-DESIGN.md` § 16 (Frontend-Backend Alignment — all 7 gaps)
- `meridian/AGENTS.md` — API Architecture (Interface → Resolver → Implementation), Auth Flow, Save Guard pattern
- `meridian/docs/plans/PRODUCT-ROADMAP.md` § 3 (Frontend Production Wiring — F1–F6)

---

## Phase 8 — Hardening, Testing, and Deployment Readiness

> **Status: COMPLETE** — Compilation verified across all projects (backend, infra, meridian). Frontend workspace CRUD added to `IWorkspaceApi` + all 3 implementations. `CreateWorkspacePage` is now a functional form. GDPR logout cleanup implemented. Backend test foundation with vitest (41 unit tests). ESM `__dirname` fix applied to CDK stacks. All documents updated.

### Scope

Post-completion hardening: fix accumulated tech debt (TD-5, TD-7, TD-8, G-7), add a backend test foundation, verify compilation across all projects, fix CDK ESM issues, and update all stale documentation.

### Prerequisites

- Phase 7 complete (all frontend production wiring done)

### Changes Applied

| # | Area | Change | Files Modified |
|---|---|---|---|
| 1 | CDK ESM Fix | Replaced `__dirname` (CJS-only) with `fileURLToPath(import.meta.url)` polyfill in all 3 CDK stacks | `infra/lib/backend-stack.ts`, `platform-stack.ts`, `frontend-stack.ts` |
| 2 | Frontend Workspace CRUD (TD-8/G-7) | Added `createWorkspace()` and `deleteWorkspace()` to `IWorkspaceApi` interface and all 3 implementations (REST, Mock, Local). `CreateWorkspacePage` replaced with functional form. | `meridian/src/services/api/workspace/types.ts`, `rest/`, `mock/`, `local/`, `CreateWorkspacePage.tsx` |
| 3 | GDPR Logout (TD-7) | `AuthContext.logout()` now clears participant selection, slot defaults, and calls `clearAllLocalData()` + `resetLocalStore()` | `meridian/src/context/AuthContext.tsx` |
| 4 | Backend Test Foundation (TD-5) | Added vitest with 41 unit tests: mapper roundtrips (9 entities), key composition, JWT sign/verify, HMAC generate/verify, invitation code encode/decode | `backend/vitest.config.ts`, `backend/tests/**/*.test.ts` |
| 5 | Local Store | Added `deleteWorkspace()` method | `meridian/src/services/api/local/local-store.ts` |

### Acceptance Criteria

- [x] `cd backend && npx tsc --noEmit` passes
- [x] `cd infra && npx tsc --noEmit` passes
- [x] `cd meridian && npx tsc --noEmit -p tsconfig.app.json` passes
- [x] `cd meridian && npx vite build` succeeds
- [x] `cd backend && npx vitest run` passes (41 tests)
- [x] `IWorkspaceApi` includes `createWorkspace()` and `deleteWorkspace()`
- [x] `CreateWorkspacePage` is a functional form (not a placeholder)
- [x] `logout()` clears all user data from localStorage
- [x] All stale documentation updated

---

## Phase 9 — Frontend-Backend Wiring Refinement

> **Status: COMPLETE** — All 5 wiring sub-phases (W1–W5) complete. See [`FRONTEND-WIRING-PHASES.md`](./FRONTEND-WIRING-PHASES.md) for full details.

### Scope

Post-Phase-8 refinement: fix REST API path prefixes, align frontend types with backend response shapes, fix auth callback unwrapping, remove dead `getCurrentWorkspace` method, and fix backend `listWorkspaces` member counts.

### Prerequisites

- Phase 8 complete (all backend handlers, CDK, and frontend wiring done)

### Changes Applied

| # | Sub-Phase | Change | Key Files |
|---|-----------|--------|-----------|
| W1 | REST API Path Prefix | Added `/api/` prefix to all `Rest*Api` HTTP paths | `RestCalendarApi.ts`, `RestMemberApi.ts`, `RestWorkspaceApi.ts`, `RestInviteApi.ts` |
| W2 | AuthMeResponse Alignment | Renamed `userId`→`id`, `subscription`→`plan`, `workspaces`→`availableWorkspaces`; added `tenantId`, `slug`, `status` | `types/auth.ts`, `AuthContext.tsx`, `mock-data.ts`, `MembershipPage.tsx` |
| W3 | Auth Callback Unwrap | `AuthCallbackPage` unwraps `{ user: AuthMeResponse }` from backend; local mode uses client-side token exchange; `google-jwt.ts` deleted | `AuthCallbackPage.tsx`, `AuthContext.tsx` |
| W4 | Remove getCurrentWorkspace | Removed from `IWorkspaceApi` + all 3 implementations; `WorkspaceContext` throws on null; backend `listWorkspaces` queries real member counts | `workspace/types.ts`, REST/Mock/Local impls, `WorkspaceContext.tsx`, `backend/modules/workspace/service.ts` |
| W5 | Documentation Sync | Updated all steering documents to reflect W1–W4 changes | `IMPLEMENTATION-PHASES.md`, `BACKEND-SYSTEM-DESIGN.md`, `IMPLEMENTATION-AUDIT.md`, `README.md`, `FRONTEND-WIRING-PHASES.md` |

### Acceptance Criteria

- [x] All `Rest*Api` HTTP paths start with `/api/`
- [x] `AuthMeResponse` matches backend shape
- [x] `AuthCallbackPage` unwraps `{ user: AuthMeResponse }`
- [x] `getCurrentWorkspace` removed from frontend codebase
- [x] Backend `listWorkspaces` returns real member counts
- [x] `npx tsc --noEmit -p tsconfig.app.json` exits 0
- [x] `npx vite build` succeeds
- [x] `cd backend && npx tsc --noEmit` exits 0
- [x] `cd backend && npx vitest run` passes (41 tests)

---

## Dependency Graph

```
Phase 1 ─── Backend Scaffolding + Shared Layer
  │
  ├── Phase 2 ─── Auth Module + Lambda Authorizer
  │     │
  │     └── Phase 3 ─── Workspace + Team Management
  │           │
  │           ├── Phase 4 ─── Availability Module
  │           │
  │           └── Phase 5 ─── Invitation Module
  │
  └───────────────── Phase 6 ─── CDK Infrastructure + Deployment
                       │           (requires all handlers from Phases 2–5)
                       │
                       └── Phase 7 ─── Frontend Production Wiring
                                        (requires deployed backend from Phase 6)
                              │
                              └── Phase 8 ─── Hardening, Testing, and Deployment Readiness
                                    │
                                    └── Phase 9 ─── Frontend-Backend Wiring Refinement (W1–W5)
```

Note: Phases 4 and 5 can be executed in parallel after Phase 3 completes — they are independent of each other. Phase 6 requires all handler code to exist (Phases 2–5) but the CDK scaffolding can begin in parallel with Phases 4–5 if the route table is stubbed.

---

## Effort Estimates

| Phase | Estimated Effort | Difficulty | Status |
|-------|-----------------|------------|--------|
| Phase 1 — Scaffolding + Shared Layer | 1–2 days | Medium | COMPLETE |
| Phase 2 — Auth + Authorizer | 2–3 days | High | COMPLETE |
| Phase 3 — Workspace + Team | 2–3 days | Medium | COMPLETE |
| Phase 4 — Availability | 2–3 days | Medium–High | COMPLETE |
| Phase 5 — Invitation | 1–2 days | Medium | COMPLETE |
| Phase 6 — CDK Infrastructure | 1–2 days | Medium | COMPLETE |
| Phase 7 — Frontend Wiring | 2–3 days | Medium | COMPLETE |
| Phase 8 — Hardening + Testing | 1 day | Low–Medium | COMPLETE |
| Phase 9 — Wiring Refinement (W1–W5) | 1 day | Low–Medium | COMPLETE |
| **Total** | **~14–20 days** | | |

---

## Post-Phase 1–4 Bug Fixes and Architectural Changes

Applied after Phase 4 completion. These changes fix critical bugs and design issues discovered during code review.

### Changes Applied

| # | Area | Change | Files Modified |
|---|---|---|---|
| 1 | DynamoDB Schema | Added `owner_id` optional top-level attribute to `DynamoItem`; added `OwnerIdIndex` LSI support to `queryAll`/`queryPaged` via optional `indexName` parameter | `shared/records/base.ts`, `shared/db.ts` |
| 2 | UserProfileRecord | Redesigned PK from `{t}#USER#{userId}` / SK `PROFILE` to PK `USER#{email}` / SK `{tenantId}#{userId}`. Added `UserProfileQueryId` for email-based tenant discovery. Added `availableWorkspaces: ProfileWorkspaceSummary[]` field. Writes `owner_id: email` for LSI. | `shared/records/user-profile/*` |
| 3 | WorkspaceMemberRecord | Added denormalized profile fields: `displayName`, `avatarUrl`, `timezone`, `collaborationWindows`. Populated at creation time. | `shared/records/workspace-member/record.ts`, `mapper.ts` |
| 4 | Auth Service | Complete rewrite: email-based user lookup via `UserProfileQueryId`, no tenant/workspace/membership creation, `timezone` required in request, no token in response body (httpOnly cookie only), `userId` is `crypto.randomUUID()`. | `modules/auth/service.ts`, `types.ts`, `handlers/auth/*` |
| 5 | Builder Pattern | Created `IUpdateBuilder` interface and per-entity fluent builders: `UserProfileUpdateBuilder`, `AvailabilityUpdateBuilder`, `WorkspaceMetaUpdateBuilder`, `WorkspaceMemberUpdateBuilder`, `InvitationUpdateBuilder`. Removed old `buildProfile*Update`, `buildAvailability*Update` functions. | `shared/records/update-builder.ts`, all entity `mapper.ts` files |
| 6 | Team Management | Removed `batchGet` for profiles; `listMembers` and `getMember` read from denormalized `WorkspaceMemberRecord`. `updateMemberProfile` uses `UserProfileUpdateBuilder` for single atomic update. | `modules/team-management/service.ts`, `types.ts`, handlers |
| 7 | Availability | Fixed hardcoded `'mon'` for once-occurrence `slot.day` — now derives day-of-week from ISO date via `dayFromDate()` helper. `updateAvailability` uses `AvailabilityUpdateBuilder`. | `modules/availability/service.ts` |
| 8 | Workspace Service | `createWorkspace` reads caller's `UserProfileRecord` to populate denormalized fields on `WorkspaceMemberRecord`. `deleteWorkspace` uses `WorkspaceMetaUpdateBuilder`. | `modules/workspace/service.ts`, `types.ts`, handler |

### Tech Debt (Pre-Streams)

These items require DynamoDB Streams processors and are deferred to the CDK/Streams phase:

| # | Tech Debt Item | Impact | Resolution |
|---|---|---|---|
| TD-1 | **Profile fan-out**: Changes to `UserProfileRecord` (displayName, avatarUrl, timezone, collaborationWindows) do not propagate to denormalized fields on `WorkspaceMemberRecord` | `listMembers` may show stale profile data until streams are built | DDB Streams processor: on `UserProfileRecord` MODIFY, find all `WorkspaceMemberRecord` items for the user and update denormalized fields |
| TD-2 | **availableWorkspaces maintenance**: `UserProfileRecord.availableWorkspaces` is initially empty and not updated when user joins/leaves workspaces | `getMe` returns empty `availableWorkspaces` for existing users; frontend must use `listWorkspaces` as fallback | DDB Streams processor: on `WorkspaceMemberRecord` INSERT/MODIFY/DELETE, update the user's `availableWorkspaces` array |
| TD-3 | **Tenant provisioning**: `TenantRecord` and `PlatformTenantRecord` are not created by the API — they must be provisioned via CDK deployment | `tenant-public` must exist before any user can sign in | CDK stack seed script or custom resource to create the default tenant on deployment |
