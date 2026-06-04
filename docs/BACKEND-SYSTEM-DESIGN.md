# Meridian — Backend System Design

> **Purpose**: Architecture and system design for the Meridian backend. This document is the handoff specification for an implementation agent. It covers every component, data model, access pattern, and integration point needed to build the AWS Lambda + DynamoDB backend that replaces the frontend's mock/local API layer.
>
> **Non-goals**: This document does not contain implementation code. It defines *what* to build and *why* — the implementation agent decides *how*.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [API Gateway Configuration](#2-api-gateway-configuration)
3. [Lambda Authorizer](#3-lambda-authorizer)
4. [DynamoDB Table Design](#4-dynamodb-table-design)
5. [Record Class Catalog](#5-record-class-catalog)
6. [Access Patterns](#6-access-patterns)
7. [Lambda Module Map](#7-lambda-module-map)
8. [DynamoDB Streams Processors](#8-dynamodb-streams-processors)
9. [Invitation Flow](#9-invitation-flow)
10. [Tenant Isolation](#10-tenant-isolation)
11. [Per-Tenant Usage Metering](#11-per-tenant-usage-metering)
12. [Auth Flow](#12-auth-flow)
13. [REST API Contract — Reconciled](#13-rest-api-contract--reconciled)
14. [Mock-to-DynamoDB Transfer Guide](#14-mock-to-dynamodb-transfer-guide)
15. [Design Decisions Log](#15-design-decisions-log)
16. [Frontend-Backend Alignment](#16-frontend-backend-alignment)

---

## 1. Architecture Overview

### Request Flow

```
Browser
  │
  ▼
CloudFront (same-origin: SPA + API)
  │
  ├── /*           → S3 (SPA static files, index.html fallback)
  │
  └── /api/*       → API Gateway (HTTP API)
                        │
                        ├── Lambda Authorizer
                        │     Decodes JWT → extracts tenantId, userId
                        │     Returns IAM policy + request context
                        │
                        └── Lambda Function (one per operation)
                              │
                              ├── DynamoDB (single table)
                              │     IAM: LeadingKeys scoped to tenantId
                              │
                              └── (optional) DynamoDB Streams
                                    Async processors for derived data
```

### Infrastructure Stacks (CDK)

| Stack | Contains | Deploy Frequency |
|---|---|---|
| **PlatformStack** | DynamoDB table (single), S3 uploads bucket | Rarely (schema changes) |
| **BackendStack** | API Gateway (HTTP API), Lambda Authorizer, Lambda functions, IAM roles | On backend code changes |
| **FrontendStack** | S3 SPA bucket, CloudFront, ACM certificate, Route 53 record | On SPA rebuilds |

Stacks communicate via SSM Parameter Store — no direct cross-stack references. Each stack is independently deployable and destroyable.

### Key Architectural Principles

- **Single table**: All entities in one DynamoDB table (`MeridianTable`)
- **Tenant isolation via PK prefix**: Tenant-scoped partition keys start with `{tenantId}#`; IAM `dynamodb:LeadingKeys` restricts access
- **One Lambda per operation**: Thin handlers — validate input, call service, return response
- **Modules are host-independent**: Service logic works identically from Lambda, Express, or tests
- **Eventual consistency accepted**: Stream-derived data (membership counts) may lag by sub-seconds
- **One LSI, no GSIs**: `OwnerIdIndex` LSI with `owner_id` sort key for cross-entity queries (e.g., email-based lookups). All other access patterns served by PK/SK design + DynamoDB Streams
- **Client-side computation for v1**: Heatmap and preferred slots computed in the frontend from raw `Availability[]` data returned by the backend (no dedicated server-side endpoints)

---

## 2. API Gateway Configuration

### HTTP API (v2)

API Gateway HTTP API (not REST API v1) — lower latency, lower cost, simpler configuration.

| Setting | Value | Rationale |
|---|---|---|
| Protocol | HTTP | Lower cost than REST API; sufficient for our needs |
| Auth | Custom Lambda Authorizer | JWT decode + tenant extraction |
| CORS | Not needed | CloudFront same-origin proxying (`/api/*` → API GW) |
| Logging | Access logs to CloudWatch | Per-tenant telemetry via `$context.authorizer.tenantId` |
| Throttling | Default (10,000 req/s burst) | Adjust per-tenant via usage plans if needed |

### Access Log Format

```json
{
  "requestId": "$context.requestId",
  "tenantId": "$context.authorizer.tenantId",
  "userId": "$context.authorizer.userId",
  "path": "$context.path",
  "method": "$context.httpMethod",
  "status": "$context.status",
  "latency": "$context.integrationLatency",
  "timestamp": "$context.requestTime"
}
```

### Route Definitions

Every route maps to exactly one Lambda handler. Routes are defined in the CDK `BackendStack`.

See [Section 7: Lambda Module Map](#7-lambda-module-map) for the complete route table.

---

## 3. Lambda Authorizer

### CDK Configuration

The `HttpLambdaAuthorizer` is configured with `identitySource: ['$request.header.Cookie']`. This is intentional — the `identitySource` controls **API Gateway's caching key**, not the authorizer's actual token extraction logic. The authorizer Lambda code handles both Cookie (`meridian_session`) and Bearer token extraction independently. The Cookie-only identity source means the API Gateway cache is keyed by the full `Cookie` header value, which is correct for production where sessions are cookie-based.

### Responsibilities

1. Extract the `Authorization: Bearer <token>` header or `meridian_session` cookie
2. Decode and verify the JWT (signature, expiry, issuer)
3. Extract claims: `tenantId`, `userId`, `email`, `plan`
4. Return an IAM policy allowing `execute-api:Invoke` on the requested route
5. Return request context fields that Lambda handlers receive in `event.requestContext.authorizer`

### Context Fields Injected

| Field | Source | Used By |
|---|---|---|
| `tenantId` | JWT claim `tid` | Every handler — first segment of all DynamoDB PKs |
| `userId` | JWT claim `sub` | Author-scoped operations (availability CRUD, profile updates) |
| `email` | JWT claim `email` | Invitation email matching |
| `plan` | JWT claim `plan` | Premium-gated operations (workspace creation) |

### JWT Structure (Meridian-Issued)

```json
{
  "sub": "user-001",
  "tid": "tenant-public",
  "email": "jordan@meridian.dev",
  "plan": "free",
  "iss": "meridian",
  "iat": 1745000000,
  "exp": 1745086400
}
```

The authorizer does **not** issue JWTs — it only validates them. JWT issuance happens in the auth Lambda (see [Section 12](#12-auth-flow)).

---

## 4. DynamoDB Table Design

### Table: `MeridianTable`

| Property | Value |
|---|---|
| Billing mode | PAY_PER_REQUEST (on-demand) |
| Partition key | `PK` (String) |
| Sort key | `SK` (String) |
| GSIs | None |
| LSIs | `OwnerIdIndex` — PK + `owner_id` (String) sort key |
| Removal policy | RETAIN (data survives `cdk destroy`) |
| Encryption | AWS-owned key (default) |

### Item Structure

Every item in the table has exactly this top-level shape:

```
{
  PK:          S    -- Partition key (segments joined with #)
  SK:          S    -- Sort key (segments joined with #)
  record_data: M    -- All business attributes (Map type)
  owner_id:    S    -- (optional) LSI sort key — e.g. lowercase email for UserProfileRecord
}
```

- **PK and SK** are composed from arrays of key segments joined with `#`
- **Record type is embedded in the PK** — the class name appears as a segment in the partition key (e.g., PK `TenantRecord` or `{tenantId}#WorkspaceRecord`), eliminating the need for a separate `record_type` discriminator attribute
- **`record_data`** contains all non-key business attributes as a DynamoDB Map
- **`owner_id`** is an optional top-level attribute used as the sort key for the `OwnerIdIndex` LSI. Currently written by `UserProfileRecordMapper` (set to the lowercase email). Other entities can write it as needed for future LSI queries.

### Key Composition

The backend code works with segment arrays. The DynamoDB access layer joins them with `#` on write and splits on read:

```
Code:        getPartitionKeys() → ["tenant-public", "WorkspaceMemberRecord", "00000000-...001"]
DynamoDB PK: "tenant-public#WorkspaceMemberRecord#00000000-...001"

Code:        getSortKeys() → ["user-001"]      getOperator() → "begins_with"
DynamoDB:    KeyConditionExpression: "SK begins_with :sk"
             ExpressionAttributeValues: { ":sk": "user-001" }
```

### Record Architecture — IRecordId / IRecord / IRecordMapper

The backend uses three core interfaces for DynamoDB operations:

```typescript
type SortKeyOperator = 'eq' | 'begins_with' | 'between';

interface IRecordId {
  getPartitionKeys(): string[];
  getSortKeys(): string[];
  getSortKeysEnd?(): string[];       // only for 'between' queries
  getOperator(): SortKeyOperator;
}

interface IRecord<TRecordId extends IRecordId> {
  getRecordId(): TRecordId;
}

interface IRecordMapper<TRecord> {
  toDynamo(record: TRecord): DynamoItem;
  fromDynamo(item: DynamoItem): TRecord;
}
```

**`IRecordId`** — pure key composition. `getSortKeys()` returns only the key segments; `getOperator()` returns the DynamoDB condition operator (`"eq"`, `"begins_with"`, or `"between"`). Exact record IDs always return `"eq"`; query IDs override to the appropriate operator. For `"between"` queries, `getSortKeysEnd()` returns the upper-bound segments. The record type is embedded in the PK itself (the class name appears as a PK segment), so no separate `getRecordTypeId()` method is needed.

Each entity has an `XXXRecordId` class for exact lookups, plus a `static fromDynamoKey(item: DynamoItem)` factory that parses PK/SK back into named fields. Entities with query access patterns (WorkspaceMember, Availability, Unavailability, Invitation) also have an `XXXQueryId` class with static factory methods. The mapper registry resolves the right deserializer by matching the class name segment in the PK.

**`IRecord<TRecordId>`** — typed domain object with all business fields as real properties. Exposes `getRecordId()` returning the corresponding record ID. Key fields (tenantId, workspaceId, etc.) are properties on the record but not stored in `record_data` — they are encoded in PK/SK and reconstructed by the mapper on read via `XXXRecordId.fromDynamoKey()`.

**`IRecordMapper<TRecord>`** — serializes a typed record to `{ PK, SK, record_data }` and deserializes back. `toDynamo` uses `exactSortKey(id)` to compose the SK from the record ID. `fromDynamo` uses `XXXRecordId.fromDynamoKey(item)` to extract key-derived fields by name (no magic index access). One mapper per entity, registered in a `MapperRegistry` singleton keyed by the class name embedded in the PK. The DB access layer resolves mappers automatically. Update builder functions (e.g., `buildAvailabilitySlotUpdate()`) are co-located with each mapper for type-safe partial updates.

### Entity → Key Schema

| Record Class | PK Segments | SK Segments | Scope |
|---|---|---|---|
| `TenantRecord` | `["TenantRecord"]` | `[tenantId]` | Global |
| `UserProfileRecord` | `["UserProfileRecord", email]` | `[tenantId, userId]` | Global (cross-tenant) |
| `WorkspaceRecord` | `[t, "WorkspaceRecord"]` | `[workspaceId]` | Tenant-scoped |
| `WorkspaceMemberRecord` | `[t, "WorkspaceMemberRecord", wsId]` | `[userId]` | Tenant-scoped |
| `AvailabilityRecord` | `[t, "AvailabilityRecord", wsId]` | `[ownerId, recurrence, dayOrDate, availId]` | Tenant-scoped |
| `UnavailabilityRecord` | `[t, "UnavailabilityRecord", wsId, ownerId]` | `[date, padStart(startMin,4), padStart(endMin,4)]` | Tenant-scoped |
| `InvitationRecord` | `[t, "InvitationRecord", wsId]` | `[invitationId]` | Tenant-scoped |

Where `t` = `tenantId`, `recurrence` = `"WEEKLY"` or `"ONCE"`, `dayOrDate` = `"mon"`–`"sun"` or ISO date.

---

## 5. Record Class Catalog

### TenantRecord

**PK**: `TenantRecord` | **SK**: `{tenantId}`

| `record_data` Field | Type | Description |
|---|---|---|
| `name` | String | Tenant display name |
| `plan` | `'free' \| 'team' \| 'enterprise'` | Tenant-level plan |
| `status` | `'active' \| 'deleted'` | Soft-delete status |
| `createdAtUtc` | String (ISO) | Creation timestamp |
| `updatedAtUtc` | String (ISO) | Last update timestamp |

---

### UserProfileRecord (cross-tenant)

**PK**: `UserProfileRecord#{email_lowercase}` | **SK**: `{tenantId}#{userId}`

| Top-Level Attribute | Value |
|---|---|
| `owner_id` | `email_lowercase` (LSI sort key) |

| `record_data` Field | Type | Description |
|---|---|---|
| `displayName` | String | Display name |
| `avatarUrl` | String? | Profile picture URL |
| `timezone` | String | IANA timezone identifier |
| `collaborationWindows` | `MinuteRange[]` | Preferred collaboration hours |
| `subscription` | `{ plan, status, trialEndsAtUtc?, expiresAtUtc? }` | User subscription state |
| `availableWorkspaces` | `ProfileWorkspaceSummary[]` | Denormalized workspace list (maintained by DDB Streams) |
| `status` | `'active' \| 'deleted'` | Soft-delete status |
| `createdAtUtc` | String (ISO) | |
| `updatedAtUtc` | String (ISO) | |

**Key design change**: `UserProfileRecord` is cross-tenant (PK is `UserProfileRecord#{email}`). Email is part of the PK and no longer stored in `record_data`. `userId` is a `crypto.randomUUID()` (no Google binding). A user who belongs to multiple tenants has a separate SK per tenant under the same PK, enabling sign-in to discover all tenants via a single `Query` on `PK = UserProfileRecord#{email}`.

**`availableWorkspaces`**: Initially empty for new users. Maintained by the `MemberProfileSync` DynamoDB Streams processor — automatically updated when the user joins or leaves a workspace.

**Profile fan-out**: The `MemberProfileSync` DynamoDB Streams processor propagates `displayName`, `avatarUrl`, `timezone`, and `collaborationWindows` changes from `UserProfileRecord` to all associated `WorkspaceMemberRecord` items.

---

### WorkspaceRecord

**PK**: `{tenantId}#WorkspaceRecord` | **SK**: `{workspaceId}`

| `record_data` Field | Type | Description |
|---|---|---|
| `slug` | String | URL-safe name (unique within tenant) |
| `name` | String | Display name |
| `description` | String? | Workspace description |
| `status` | `'active' \| 'deleted'` | Soft-delete status |
| `memberCount` | Number | Count of `status='active'` members. Maintained by `MembershipCounter` stream processor (see [Section 8](#8-dynamodb-streams-processors)). Initialized to `1` when creating the workspace (creator membership). |
| `createdAtUtc` | String (ISO) | |
| `updatedAtUtc` | String (ISO) | |

`mode` is **not stored** — always `'prod'` when served by the real backend.

---

### WorkspaceMemberRecord (SOURCE OF TRUTH for workspace member data)

**PK**: `{tenantId}#WorkspaceMemberRecord#{workspaceId}` | **SK**: `{userId}`

| `record_data` Field | Type | Description |
|---|---|---|
| `email` | String | Member's email address |
| `role` | `'admin' \| 'member'` | Workspace role |
| `status` | `'active' \| 'pending' \| 'deleted'` | Membership status (soft-delete) |
| `joinedAtUtc` | String? (ISO) | When the user joined |
| `joinedVia` | String? | Invitation ID that created this membership |
| `source` | `'imported'?` | Set when created via `.meridian` file import |
| `displayName` | String | Denormalized from `UserProfileRecord` |
| `avatarUrl` | String? | Denormalized from `UserProfileRecord` |
| `timezone` | String | Denormalized from `UserProfileRecord` |
| `collaborationWindows` | `MinuteRange[]` | Denormalized from `UserProfileRecord` |

`WorkspaceMemberRecord` has its own PK partition (`{tenantId}#WorkspaceMemberRecord#{workspaceId}`), separate from `WorkspaceRecord` and `InvitationRecord`. Enables "list all members of workspace" with `Query` on PK. The denormalized profile fields allow `listMembers` to return complete `TeamMember` data from a single query (no `BatchGetItem` on `UserProfileRecord` needed).

The `MemberProfileSync` DynamoDB Streams processor (see [Section 8](#8-dynamodb-streams-processors)) maintains denormalized fields and keeps `UserProfileRecord.availableWorkspaces` in sync when memberships change.

---

### AvailabilityRecord

**PK**: `{tenantId}#AvailabilityRecord#{workspaceId}`

**SK (recurring)**: `{ownerId}#{WEEKLY}#{day}#{availabilityId}`
**SK (once)**: `{ownerId}#{ONCE}#{date}#{availabilityId}`

| `record_data` Field | Type | Description |
|---|---|---|
| `startMinute` | Number | Slot start (minutes from midnight) |
| `endMinute` | Number | Slot end (minutes from midnight) |
| `timezone` | String | IANA timezone the slot was created in |
| `label` | String? | Private activity label (visible only to owner) |
| `color` | String? | Block color (visible only to owner) |
| `status` | `'active' \| 'deleted'` | Soft-delete status |
| `createdAtUtc` | String (ISO) | |
| `updatedAtUtc` | String (ISO) | |

**Not stored**: `type: 'author' | 'other'` — this is a **read-time projection**. The backend handler computes it:
- `ownerId === requestingUserId` → respond with `type: 'author'`, include `label` and `color`
- `ownerId !== requestingUserId` → respond with `type: 'other'`, strip `label` and `color` (privacy rule)

**Not stored**: `workspaceId`, `ownerId` as data fields — they are encoded in PK and SK segments and reconstructed on read.

---

### UnavailabilityRecord

**PK**: `{tenantId}#UnavailabilityRecord#{workspaceId}#{ownerId}`
**SK**: `{date}#{padStart(startMinute,4,'0')}#{padStart(endMinute,4,'0')}`

| `record_data` Field | Type | Description |
|---|---|---|
| `slotType` | `'meeting' \| 'deleted-occurrence'` | Discriminator |
| `title` | String? | Meeting title (for `slotType: 'meeting'`) |
| `participantCount` | Number? | Total participants |
| `acceptedCount` | Number? | Accepted count |
| `status` | `'active' \| 'deleted'` | Soft-delete status |

SK uses zero-padded numbers for correct lexicographic sorting. Example SK: `2026-04-14#0540#0690`.

Scoped to workspace + owner. The API requires `weekStart` parameter; the handler queries SK range `between {weekStart} and {weekEnd}\xff`.

---

### InvitationRecord

**PK**: `{tenantId}#InvitationRecord#{workspaceId}` | **SK**: `{invitationId}`

| `record_data` Field | Type | Description |
|---|---|---|
| `code` | String | Full base64-encoded invite code |
| `email` | String? | Target email (absent = public invitation) |
| `status` | `'active' \| 'accepted' \| 'revoked' \| 'expired'` | |
| `description` | String? | Admin-provided description |
| `expiresAtUtc` | String? (ISO) | Expiration date |
| `maxUses` | Number? | Public invitation usage cap |
| `useCount` | Number | Current usage count |
| `requiresApproval` | Boolean | Whether acceptance requires admin approval |
| `createdBy` | String | Creator userId |
| `createdAtUtc` | String (ISO) | |
| `acceptedBy` | String? | UserId of acceptor (email invitations) |
| `acceptedAtUtc` | String? (ISO) | |

Each invitation has its own PK partition (`{tenantId}#InvitationRecord#{workspaceId}`). The invite code carries `workspaceId` and `invitationId` in its base64 payload, enabling direct `GetItem` without a GSI (see [Section 9](#9-invitation-flow)).

---

## 6. Access Patterns

### Legend

- **`t`** = `tenantId` (from JWT authorizer context)
- **`u`** = `userId` (from JWT authorizer context)
- **`wsId`** = `workspaceId` (from URL path parameter)

### Reads

| # | Operation | DynamoDB Op | PK | SK Condition |
|---|---|---|---|---|
| R1 | Get user profile | `GetItem` | `UserProfileRecord#{email}` | `{tenantId}#{userId}` |
| R2 | List user's workspaces | *(via `UserProfileRecord.availableWorkspaces` field — no separate query)* | — | — |
| R3 | Get workspace metadata | `GetItem` | `{t}#WorkspaceRecord` | `{wsId}` |
| R4 | List workspace members | `Query` | `{t}#WorkspaceMemberRecord#{wsId}` | *(no SK condition — full partition)* |
| R5 | Get single membership | `GetItem` | `{t}#WorkspaceMemberRecord#{wsId}` | `{userId}` |
| R6 | Get author's recurring availability | `Query` | `{t}#AvailabilityRecord#{wsId}` | `begins_with {u}#WEEKLY` |
| R7 | Get author's once availability (week) | `Query` | `{t}#AvailabilityRecord#{wsId}` | `between {u}#ONCE#{startDate}` and `{u}#ONCE#{endDate}\xff` |
| R8 | Get member's availability | `Query` | `{t}#AvailabilityRecord#{wsId}` | `begins_with {memberId}#` |
| R9 | Get all workspace availability (heatmap) | `Query` | `{t}#AvailabilityRecord#{wsId}` | *(no SK condition — full partition)* |
| R10 | Get unavailability for week | `Query` | `{t}#UnavailabilityRecord#{wsId}#{u}` | `between {startDate}` and `{endDate}\xff` |
| R11 | Get invitation (from decoded code) | `GetItem` | `{t}#InvitationRecord#{wsId}` | `{invId}` |
| R12 | List workspace invitations | `Query` | `{t}#InvitationRecord#{wsId}` | *(no SK condition — full partition)* |
| R13 | Get author's availability by ID | `Query` | `{t}#AvailabilityRecord#{wsId}` | `begins_with {u}#` then filter for `availId` in SK suffix |

**Soft-delete filtering**: All listing queries (R4) pass an `ACTIVE_ONLY_FILTER` (`FilterExpression: record_data.status <> 'deleted'`) to exclude soft-deleted records at the DynamoDB level. Point reads (R1, R3, R5) must check `status !== 'deleted'` in application code since `GetItem` does not support `FilterExpression`.

**R2**: Workspace listing no longer uses a separate `UserMembershipRecord` query. Instead, the user's workspace list is maintained as `UserProfileRecord.availableWorkspaces` (a denormalized array kept in sync by the `MemberProfileSync` DynamoDB Streams processor).

**R6 + R7**: `getAuthorAvailability()` executes two queries (recurring + once for the requested week) and merges the results. The API requires a `weekStart` query parameter (ISO date, Monday). Backend computes `endDate = weekStart + 6 days`.

**R9**: Heatmap data is served raw by the backend. The Lambda queries the full `AvailabilityRecord#{wsId}` partition (~250 items for 50 members), filters out `ownerId === currentUserId`, and returns `Availability[]`. The frontend computes `HeatCell[]` client-side via `buildHeatMap()`.

**R13**: For `PATCH` and `DELETE` availability, the handler knows `tenantId` (JWT), `workspaceId` (URL), and `availabilityId` (URL). It also knows `ownerId` = JWT userId (author-only operations). Query `begins_with {u}#` returns ~5–10 items; filter for the matching `availId` suffix. Cheap and correct.

### Writes

| # | Operation | DynamoDB Op | Items Written |
|---|---|---|---|
| W1 | Create user | `PutItem` | `UserProfileRecord` |
| W2 | Update user profile (tz, collab windows) | `UpdateItem` | `UserProfileRecord` → `record_data.timezone` or `record_data.collaborationWindows` |
| W3 | Create workspace | `TransactWriteItems` | `WorkspaceRecord` + `WorkspaceMemberRecord` (admin) — 2 items |
| W4 | Create membership (invite accept) | `TransactWriteItems` | Update `InvitationRecord` (useCount++) + `WorkspaceMemberRecord` — 2 items |
| W5 | Delete membership (soft) | `UpdateItem` | `WorkspaceMemberRecord` (status→deleted) — 1 item |
| W6 | Approve pending member | `UpdateItem` | `WorkspaceMemberRecord` (status→active) — 1 item |
| W7 | Reject pending member (soft) | `UpdateItem` | `WorkspaceMemberRecord` (status→deleted) — 1 item |
| W8 | Create availability | `PutItem` | `AvailabilityRecord` |
| W9 | Update availability | `UpdateItem` | `AvailabilityRecord` → `record_data` fields (may also update SK if recurrence/day changes — requires delete+put) |
| W10 | Delete availability | `DeleteItem` | `AvailabilityRecord` (requires R13 first to find full SK) |
| W11 | Create unavailability | `PutItem` | `UnavailabilityRecord` |
| W12 | Delete unavailability | `DeleteItem` | `UnavailabilityRecord` |
| W13 | Create invitation | `PutItem` | `InvitationRecord` |
| W14 | Revoke invitation | `UpdateItem` | `InvitationRecord` → `record_data.status = 'revoked'` |
| W15 | Create tenant | `PutItem` | `TenantRecord` |

**W15**: Tenant creation is now a single `PutItem` on `TenantRecord` (PK `TenantRecord`, SK `{tenantId}`). The `PlatformTenantRecord` dual-write has been removed.

**W4**: Invitation acceptance is a transaction across two items (`InvitationRecord` update + `WorkspaceMemberRecord` put) — atomicity prevents partial state (e.g., membership created but invitation counter not incremented). The `MemberProfileSync` DynamoDB Streams processor asynchronously updates `UserProfileRecord.availableWorkspaces` when the `WorkspaceMemberRecord` is created.

**W9**: If an availability update changes `recurrence` (weekly↔once) or `day`/`date`, the SK changes. DynamoDB cannot update keys — the handler must delete the old item and put a new one within a `TransactWriteItems`.

---

## 7. Lambda Module Map

### Module Structure

```
backend/
├── modules/                         # Business logic (host-independent)
│   ├── auth/                        # JWT issuance, Google Sign-In
│   │   ├── service.ts               # IAuthService interface + implementation
│   │   ├── types.ts                 # Request/response types
│   │   └── index.ts                 # Barrel export
│   ├── workspace/                   # Workspace CRUD
│   ├── availability/                # Availability + unavailability + heatmap
│   ├── team-management/             # Members: list, approve, reject, delete, profile
│   └── invitation/                  # Invitation CRUD + accept/decline
├── handlers/                        # Lambda entry points (thin adapters)
│   ├── auth/
│   │   ├── google-sign-in.ts        ← esbuild entry → .build/google-sign-in/index.js
│   │   ├── get-me.ts                ← esbuild entry → .build/get-me/index.js
│   │   └── logout.ts               ← esbuild entry → .build/logout/index.js
│   ├── workspace/
│   │   ├── create-workspace.ts      ← esbuild entry → .build/create-workspace/index.js
│   │   ├── list-workspaces.ts       ← ...
│   │   ├── get-workspace.ts
│   │   └── delete-workspace.ts
│   ├── availability/
│   │   ├── get-availability.ts          # 3-in-1: ?type=author | ?ownerId={id} | (all)
│   │   ├── create-availability.ts
│   │   ├── update-availability.ts
│   │   ├── delete-availability.ts
│   │   ├── ~~get-preferred-slots.ts~~    # DROPPED — client-side computation
│   │   ├── get-unavailability.ts
│   │   ├── create-unavailability.ts
│   │   └── delete-unavailability.ts
│   ├── team-management/
│   │   ├── get-current-member.ts
│   │   ├── update-member-profile.ts
│   │   ├── list-members.ts
│   │   ├── get-member.ts
│   │   ├── delete-member.ts
│   │   ├── approve-member.ts
│   │   └── reject-member.ts
│   └── invitation/
│       ├── create-member-invitation.ts
│       ├── create-public-invitation.ts
│       ├── list-invitations.ts
│       ├── revoke-invitation.ts
│       ├── get-invitation-info.ts
│       ├── accept-invitation.ts
│       └── decline-invitation.ts
├── shared/                          # Cross-cutting (tree-shaken per handler)
│   ├── db.ts                        # DynamoDB access layer (get, put, del, queryAll, queryPaged, update, transactWrite, batchGet)
│   ├── auth-context.ts              # Extract tenantId/userId from event.requestContext
│   ├── errors.ts                    # Typed error classes (NotFound, Forbidden, Conflict)
│   ├── records/                     # Record IDs, domain records, mappers (folder-per-entity)
│   │   ├── base.ts                  # IRecordId, IRecord, IRecordMapper, DynamoItem, PagedResult
│   │   ├── mapper-registry.ts       # MapperRegistry singleton, registerAllMappers()
│   │   ├── tenant/                  # TenantRecordId, TenantRecord, TenantRecordMapper
│   │   ├── user-profile/            # ... + update builder functions
│   │   ├── workspace-record/        # WorkspaceRecordId, WorkspaceRecord, WorkspaceRecordMapper
│   │   ├── workspace-member/        # RecordId + QueryId, Record, Mapper
│   │   ├── availability/            # RecordId + QueryId (4 factories), Record, Mapper + update builders
│   │   ├── unavailability/          # RecordId + QueryId, Record, Mapper
│   │   ├── invitation/              # RecordId + QueryId, Record, Mapper
│   │   └── index.ts                 # Barrel export
│   ├── transactions/                # Reusable cross-entity transaction templates
│   │   ├── membership.ts            # createWorkspaceWithCreatorMembership() — workspace + admin member + slug guard
│   │   └── accept-invitation.ts     # TransactWriteItems for invite accept (W4)
│   ├── http-response.ts             # ok() / created() / fail() / fromError() helpers
│   ├── slug.ts                      # generateSlug(name) — kebab-case + 5-char suffix
│   ├── plan.ts                      # Plan helpers (free / team / enterprise checks)
│   ├── workspace-access.ts          # assertActiveMember(), assertAdmin() guards
│   └── validation.ts                # Input validation helpers
└── authorizer/
    └── jwt-authorizer.ts            # Lambda authorizer (bundled separately)
```

### Packaging Strategy — Per-Handler Bundling

Each handler file is an independent **esbuild entry point**. The bundler follows the import graph from that file and produces a self-contained bundle containing only what the handler transitively imports.

**Build pipeline:**

```
handlers/workspace/create-workspace.ts
  ├── imports modules/workspace/service.ts → createWorkspace() only
  │     └── imports shared/transactions/membership.ts → createWorkspaceWithCreatorMembership()
  │     │     └── imports shared/db.ts → transactWrite()
  │     │     └── imports shared/records/* (WorkspaceRecord, WorkspaceMemberRecord, slug-guard)
  │     └── imports shared/slug.ts, shared/plan.ts
  ├── imports shared/auth-context.ts
  ├── imports shared/http-response.ts → fromError()
  └── imports shared/errors.ts → Forbidden, Conflict
  
  esbuild → .build/create-workspace/index.js  (~20KB)
```

```
handlers/workspace/get-workspace.ts
  ├── imports modules/workspace/service.ts → getWorkspace() only
  │     └── imports shared/db.ts → getItem()
  │     └── imports shared/records/WorkspaceRecord.ts
  ├── imports shared/auth-context.ts
  └── imports shared/errors.ts → NotFound
  
  esbuild → .build/get-workspace/index.js  (~12KB)
```

**CDK integration** — each handler is a `NodejsFunction` construct:

```typescript
new NodejsFunction(this, 'CreateWorkspace', {
  entry: 'backend/handlers/workspace/create-workspace.ts',
  handler: 'handler',
  runtime: Runtime.NODEJS_20_X,
  bundling: {
    format: OutputFormat.ESM,
    minify: true,
    sourceMap: true,
    externalModules: ['@aws-sdk/*'],  // SDK v3 is in the Lambda runtime
  },
});
```

**Why `externalModules: ['@aws-sdk/*']`**: AWS SDK v3 is pre-installed in the Lambda Node.js 20.x runtime. Excluding it from bundles saves ~2–5MB per handler and avoids version drift.

**Cross-module operations**: When a handler's service needs to write records from another module's domain (e.g., `accept-invitation` writes `InvitationRecord` update + `WorkspaceMemberRecord` put), it does **not** import the other module. Instead it uses `shared/transactions/` which contains reusable transaction templates composed from `shared/records/` and `shared/db.ts`. This preserves the "modules never import modules" rule while keeping cross-entity transactions self-contained.

### Route Table

#### Auth Module

| Method | Path | Handler | Service Method | Description |
|---|---|---|---|---|
| `POST` | `/api/auth/google` | `google-sign-in.ts` | `authService.googleSignIn()` | Exchange Google auth code, upsert user, issue JWT |
| `GET` | `/api/auth/me` | `get-me.ts` | `authService.getMe()` | Return current user profile + workspace list |
| `POST` | `/api/auth/logout` | `logout.ts` | `authService.logout()` | Invalidate token (if using token blocklist) |

#### Workspace Module

| Method | Path | Handler | Service Method | Description |
|---|---|---|---|---|
| `GET` | `/api/workspaces` | `list-workspaces.ts` | `workspaceService.listWorkspaces()` | List user's workspaces (via UserProfileRecord.availableWorkspaces) |
| `POST` | `/api/workspaces` | `create-workspace.ts` | `workspaceService.createWorkspace()` | Create workspace (premium only) |
| `GET` | `/api/workspaces/{wsId}` | `get-workspace.ts` | `workspaceService.getWorkspace()` | Get workspace by ID |
| `DELETE` | `/api/workspaces/{wsId}` | `delete-workspace.ts` | `workspaceService.deleteWorkspace()` | Delete workspace (admin only) |

#### Availability Module

| Method | Path | Handler | Service Method | Description |
|---|---|---|---|---|
| `GET` | `/api/workspaces/{wsId}/availability?type=author&weekStart=` | `get-availability.ts` | `availabilityService.getAuthorAvailability()` | Author's recurring + week's once entries |
| `GET` | `/api/workspaces/{wsId}/availability?ownerId={id}` | `get-availability.ts` | `availabilityService.getMemberAvailability()` | Member's entries (strip label/color) |
| `GET` | `/api/workspaces/{wsId}/availability` (no params) | `get-availability.ts` | `availabilityService.getAllMemberAvailability()` | All members' raw `Availability[]` (frontend computes heatmap) |
| `POST` | `/api/workspaces/{wsId}/availability` | `create-availability.ts` | `availabilityService.createAvailability()` | Create entry for current user |
| `PATCH` | `/api/workspaces/{wsId}/availability/{id}` | `update-availability.ts` | `availabilityService.updateAvailability()` | Partial update (author-only) |
| `DELETE` | `/api/workspaces/{wsId}/availability/{id}` | `delete-availability.ts` | `availabilityService.deleteAvailability()` | Delete entry (author-only) |
| ~~`GET`~~ | ~~`/api/workspaces/{wsId}/preferred-slots`~~ | ~~`get-preferred-slots.ts`~~ | ~~`availabilityService.getPreferredSlots()`~~ | **DROPPED** — client-side computation |
| `GET` | `/api/workspaces/{wsId}/calendar/unavailability?weekStart=` | `get-unavailability.ts` | `availabilityService.getUnavailability()` | Author's unavailability for week |
| `POST` | `/api/workspaces/{wsId}/calendar/unavailability` | `create-unavailability.ts` | `availabilityService.createUnavailability()` | Create unavailability slot |
| `POST` | `/api/workspaces/{wsId}/calendar/unavailability/delete` | `delete-unavailability.ts` | `availabilityService.deleteUnavailability()` | Delete unavailability slot (body contains slot) |

#### Team Management Module

| Method | Path | Handler | Service Method | Description |
|---|---|---|---|---|
| `GET` | `/api/workspaces/{wsId}/members/me` | `get-current-member.ts` | `teamService.getCurrentMember()` | Current user's TeamMember projection |
| `PATCH` | `/api/workspaces/{wsId}/members/me` | `update-member-profile.ts` | `teamService.updateMemberProfile()` | Update timezone or collaborationWindows (writes to UserProfileRecord) |
| `GET` | `/api/workspaces/{wsId}/members` | `list-members.ts` | `teamService.listMembers()` | All workspace members (User + Membership join) |
| `GET` | `/api/workspaces/{wsId}/members/{id}` | `get-member.ts` | `teamService.getMember()` | Single member by ID |
| `DELETE` | `/api/workspaces/{wsId}/members/{id}` | `delete-member.ts` | `teamService.deleteMember()` | Remove member (admin only) |
| `POST` | `/api/workspaces/{wsId}/members/{id}/approve` | `approve-member.ts` | `teamService.approveMember()` | Approve pending member (admin only) |
| `POST` | `/api/workspaces/{wsId}/members/{id}/reject` | `reject-member.ts` | `teamService.rejectMember()` | Reject pending member (admin only) |

#### Invitation Module

| Method | Path | Handler | Service Method | Description |
|---|---|---|---|---|
| `POST` | `/api/workspaces/{wsId}/invitations/member` | `create-member-invitation.ts` | `invitationService.createMemberInvitation()` | Email-targeted invitation (admin only) |
| `POST` | `/api/workspaces/{wsId}/invitations/public` | `create-public-invitation.ts` | `invitationService.createPublicInvitation()` | Public invitation (admin only) |
| `GET` | `/api/workspaces/{wsId}/invitations` | `list-invitations.ts` | `invitationService.listInvitations()` | List workspace invitations (admin only) |
| `DELETE` | `/api/workspaces/{wsId}/invitations/{id}` | `revoke-invitation.ts` | `invitationService.revokeInvitation()` | Revoke invitation (admin only) |
| `GET` | `/api/invitations/{code}` | `get-invitation-info.ts` | `invitationService.getInvitationInfo()` | Public: decode code → GetItem → return workspace info |
| `POST` | `/api/invitations/{code}/accept` | `accept-invitation.ts` | `invitationService.acceptInvitation()` | Accept invitation (TransactWriteItems) |
| `POST` | `/api/invitations/{code}/decline` | `decline-invitation.ts` | `invitationService.declineInvitation()` | No-op by design |

### Handler Rules

1. Every handler exports a single `handler` function accepting an API Gateway proxy event
2. The handler validates input, constructs a typed request, calls exactly one service method
3. Zero business logic in handlers — all logic in the module's service
4. Error handling maps service errors to HTTP status codes
5. Handlers import only from their own module and `shared/` — never from other modules
6. Cross-entity transactions live in `shared/transactions/`, composed from `shared/records/` and `shared/db.ts`

---

## 8. DynamoDB Streams Processors

### Membership Counter (IMPLEMENTED)

**Trigger**: INSERT/MODIFY/DELETE on items where PK contains `#WorkspaceMemberRecord#`

**Target**: `WorkspaceRecord` at PK `{tenantId}#WorkspaceRecord`, SK `{workspaceId}` (extracted from the triggering item's PK)

**Action**: Maintains a `memberCount` attribute on the `WorkspaceRecord`. Uses atomic `UpdateItem` with `ADD` expression:
- On INSERT with `status: 'active'` → `ADD record_data.memberCount :1`
- On DELETE with `status: 'active'` → `ADD record_data.memberCount :-1`
- On MODIFY from `pending` → `active` → `ADD record_data.memberCount :1`
- On MODIFY from `active` → anything else → `ADD record_data.memberCount :-1`

**Consistency**: Eventually consistent (sub-second lag in practice). The `getWorkspace` handler reads the pre-computed count rather than counting members at query time.

### MemberProfileSync (IMPLEMENTED)

**Trigger**: INSERT/MODIFY/DELETE on `WorkspaceMemberRecord` items (PK contains `#WorkspaceMemberRecord#`)

**Action**: Maintains `UserProfileRecord.availableWorkspaces` — adds or removes workspace entries from the user's profile when memberships are created, activated, or deleted. This enables workspace listing (R2) without a separate query record type.

**Secondary action**: When `UserProfileRecord` changes are detected (displayName, avatarUrl, timezone, collaborationWindows), propagates those changes to all associated `WorkspaceMemberRecord` items for the user.

### Future Stream Processors

| Processor | Trigger | Purpose |
|---|---|---|
| ~~Heatmap materializer~~ | ~~Availability changes~~ | ~~Pre-compute heatmap per workspace per week~~ — **REMOVED**: heatmap computed client-side |
| Usage aggregator | All mutations | Aggregate per-tenant daily usage for billing analytics |

---

## 9. Invitation Flow

### Why No GSI Is Needed

The invite code is a base64-encoded payload that carries all the claims needed for a direct DynamoDB lookup:

```
Encoded: btoa("[mode:]tenantId:workspaceId:invitationId.hmacSignature")
Decoded: { mode, tenantId, workspaceId, invitationId, signature }
```

The backend handler for `GET /api/invitations/{code}` and `POST /api/invitations/{code}/accept`:

1. Receives the full base64 `code` from the URL
2. Decodes it → extracts `tenantId`, `workspaceId`, `invitationId`
3. Performs a direct `GetItem`: PK=`{tenantId}#InvitationRecord#{workspaceId}`, SK=`{invitationId}`
4. Verifies the HMAC server-side using a **server-side secret** (not the client-side UX key)
5. Validates: status, expiry, capacity, email match (if targeted)

No scan, no GSI — a single `GetItem` that costs 0.5 RCU.

### Accept Flow (TransactWriteItems)

The `accept-invitation` handler performs a single `TransactWriteItems`:

| Item # | Operation | Record | Purpose |
|---|---|---|---|
| 1 | `Update` | `InvitationRecord` | Increment `useCount`, set `acceptedBy`/`acceptedAtUtc` (email), set `status: 'accepted'` (email) |
| 2 | `Put` | `WorkspaceMemberRecord` | Create membership (`status: 'pending'` if `requiresApproval`, else `'active'`) |

Condition on item 2: `attribute_not_exists(PK)` — prevents duplicate membership. The `MemberProfileSync` DynamoDB Streams processor asynchronously updates `UserProfileRecord.availableWorkspaces` when the `WorkspaceMemberRecord` is created.

### HMAC Verification

The client-side HMAC uses predictable keys (`email.toLowerCase()` or `"public"`) — it is a UX hint only, as documented in `AGENTS.md`. The backend must:
- Generate invitations with a server-side HMAC using a secret key (e.g., from AWS Secrets Manager)
- Verify the server-side HMAC on accept — reject if tampered
- The client-side HMAC in the base64 payload is ignored by the server

---

## 10. Tenant Isolation

### IAM Condition — `dynamodb:LeadingKeys`

Every Lambda execution role includes this IAM policy condition:

```json
{
  "Effect": "Allow",
  "Action": [
    "dynamodb:GetItem",
    "dynamodb:PutItem",
    "dynamodb:UpdateItem",
    "dynamodb:DeleteItem",
    "dynamodb:Query",
    "dynamodb:BatchGetItem",
    "dynamodb:BatchWriteItem"
  ],
  "Resource": "arn:aws:dynamodb:*:*:table/MeridianTable",
  "Condition": {
    "ForAllValues:StringLike": {
      "dynamodb:LeadingKeys": ["${tenantId}#*"]
    }
  }
}
```

The `${tenantId}` is injected at request time. Implementation options:
1. **STS AssumeRole with session tags**: Authorizer calls STS to get tenant-scoped credentials; Lambda uses them for DynamoDB calls
2. **IAM policy variable from authorizer context**: The Lambda's role uses `${aws:PrincipalTag/tenantId}` with session tags
3. **Application-level enforcement (v1 shortcut)**: Lambda code always prefixes PK with tenantId from the authorizer context; IAM policy is broad. IAM tenant isolation is added when multi-tenant onboarding begins.

Recommendation: **Option 3 for v1** (application-level), with the data already correctly partitioned by tenant prefix so that switching to Option 1 or 2 requires zero data migration.

### Shared PK Prefixes (IAM Allow-Listed)

Some record types use cross-tenant PK prefixes that must be explicitly allowed in IAM policies:

| PK Prefix | Record Type | Rationale |
|---|---|---|
| `UserProfileRecord#*` | `UserProfileRecord` | Cross-tenant email-based lookup for sign-in. All tenant-scoped Lambdas need read access. |
| `TenantRecord` | `TenantRecord` | Global tenant records. Platform admin Lambda needs access. |

When IAM tenant isolation is enforced (Options 1/2), the `LeadingKeys` condition must include both `{tenantId}#*` and `UserProfileRecord#*` for regular Lambdas (auth service needs cross-tenant profile queries).

### Tenant Switching

A user who belongs to multiple tenants:
1. Logs in → receives JWT for their default/last-used tenant
2. `GET /api/auth/me` returns `tenants: [{ id, name }]` list
3. User selects a different tenant → `POST /api/auth/switch-tenant { targetTenantId }`
4. Backend verifies membership → issues new JWT with `tid: targetTenantId`
5. Frontend stores new JWT → all subsequent calls are scoped to the new tenant

### Cross-Tenant Data Isolation

Each tenant's data is fully self-contained:
- A user invited to a second tenant gets a new `UserProfileRecord` under that tenant's PK prefix
- Profile changes in one tenant do not propagate to the other (known trade-off)
- No DynamoDB operation ever crosses tenant boundaries in a single request

### Platform Admin (Cross-Tenant Operations)

The **platform admin Lambda** is a separate Lambda function with a broader IAM policy that allows access to `{tenantId}#*` partitions, `TenantRecord` (global PK), and `UserProfileRecord#*` (global PK). This is the only Lambda that can perform cross-tenant operations such as listing all tenants via a `Query` on PK `TenantRecord`.

```json
{
  "Effect": "Allow",
  "Action": ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem", "dynamodb:TransactWriteItems"],
  "Resource": "arn:aws:dynamodb:*:*:table/MeridianTable",
  "Condition": {
    "ForAllValues:StringLike": {
      "dynamodb:LeadingKeys": ["TenantRecord", "UserProfileRecord#*", "${tenantId}#*"]
    }
  }
}
```

This Lambda is protected by a separate API Gateway route requiring a platform-level admin JWT claim (e.g., `"role": "platform_admin"`). Regular tenant-scoped authorizer tokens cannot invoke it.

---

## 11. Per-Tenant Usage Metering

### Data Sources

| AWS Cost Component | Attribution Method |
|---|---|
| DynamoDB RCU/WCU | `ReturnConsumedCapacity: 'TOTAL'` on every DynamoDB call → log with tenantId |
| Lambda invocations | API Gateway access logs grouped by `$context.authorizer.tenantId` |
| Lambda duration | Lambda execution logs with tenantId from authorizer context |
| API Gateway requests | Access logs with tenant dimension |
| DynamoDB storage | Estimated: periodic count of items per tenant PK prefix × average item size |
| DynamoDB Streams | Proportional to write volume per tenant (tracked via WCU attribution) |

### Implementation Path

The simplest approach: every Lambda logs a structured JSON line per invocation:

```json
{
  "tenantId": "tenant-acme",
  "operation": "create-availability",
  "consumedRcu": 0.5,
  "consumedWcu": 1.0,
  "durationMs": 145
}
```

CloudWatch Logs → S3 export → Athena for per-tenant cost analysis:

```sql
SELECT tenantId,
       SUM(consumedRcu) * 0.00000025 AS dynamo_read_cost,
       SUM(consumedWcu) * 0.00000125 AS dynamo_write_cost,
       COUNT(*) * 0.0000002 AS lambda_invocation_cost
FROM meridian_usage_logs
WHERE month = '2026-04'
GROUP BY tenantId
```

This provides the metering data needed to price any billing model — tokens, tiered subscriptions, usage pass-through, or negotiated enterprise contracts — without building billing infrastructure into the application.

---

## 12. Auth Flow

### Google Sign-In (High-Level) — Authorization Code Flow

```
Frontend                              Backend                              Google
   │                                     │                                     │
   │  1. User clicks "Sign in with Google"                                     │
   │  ─────────────────────────────────────────────────────────────────────►   │
   │     Redirect to Google authorization endpoint                             │
   │     (client_id, redirect_uri, response_type=code, scope=openid+email+profile)
   │                                     │                                     │
   │  ◄───────────────────────────────────────────────────────────────────── │
   │  2. Google redirects to /auth/callback?code=XXXX&state=YYYY              │
   │                                     │                                     │
   │  3. POST /api/auth/google           │                                     │
   │     { code: "4/0AX4...",            │                                     │
   │       redirectUri: "https://...",   │                                     │
   │       timezone: "America/New_York" }│                                     │
   │  ──────────────────────────────►    │                                     │
   │                                     │  4. Exchange code for tokens         │
   │                                     │     POST googleapis.com/token       │
   │                                     │     (code, client_id, client_secret,│
   │                                     │      redirect_uri, grant_type)      │
   │                                     │  ──────────────────────────────►    │
   │                                     │  ◄──────────────────────────────    │
   │                                     │     { id_token, access_token }      │
   │                                     │                                     │
   │                                     │  5. Verify id_token with Google JWKS│
   │                                     │  6. Extract: sub, email, name, picture
   │                                     │  7. Query PK=UserProfileRecord#{email}│
   │                                     │     - 0 results → create profile    │
   │                                     │       in tenant-public (timezone    │
   │                                     │       from request, UUID userId)    │
   │                                     │     - 1 result → auto-select tenant │
   │                                     │     - N results → tenant selector   │
   │                                     │  8. Issue Meridian JWT               │
   │  ◄──────────────────────────────    │                                     │
   │  { user: AuthMeResponse }           │                                     │
   │  + Set-Cookie: meridian_session     │                                     │
   │  (NO token in response body)        │                                     │
   │                                     │                                     │
   │  9. Subsequent requests carry       │                                     │
   │     httpOnly cookie automatically   │                                     │
```

The backend uses the **OAuth 2.0 Authorization Code** flow — the frontend redirects to Google (no popup), and the authorization code is exchanged for tokens server-side using the `GOOGLE_CLIENT_SECRET`. The client secret never leaves the backend.

### Multi-Tenant User Login

If a user (by email) exists in multiple tenants:
- `POST /api/auth/google` returns the JWT for the user's **default tenant** (last-used or first-created)
- The response includes `tenants: [{ id, name }]` so the frontend can offer a tenant switcher
- `POST /api/auth/switch-tenant { targetTenantId }` issues a new JWT scoped to the target

### Production Security

| Concern | Approach |
|---|---|
| JWT signing | RS256 with a private key in AWS Secrets Manager or KMS |
| JWT verification | Authorizer fetches public key (cached in Lambda memory across warm starts) |
| Token storage | `httpOnly` + `Secure` + `SameSite=Strict` cookie (not localStorage) |
| Token rotation | Short-lived JWTs (1 hour) + refresh token flow |
| Google auth flow | OAuth 2.0 Authorization Code flow — code exchanged server-side with `GOOGLE_CLIENT_SECRET`; returned ID token verified via `jose` against Google's JWKS endpoint |

---

## 13. REST API Contract — Reconciled

The existing `meridian/docs/REST-API-CONTRACT.md` is outdated. Below is the authoritative endpoint list derived from the actual `Rest*Api` TypeScript implementations and the current type definitions.

### Data Model (Source of Truth: `meridian/src/types/`)

**TimeSlot** — includes `timezone` (missing from old contract)
```json
{ "day": "mon", "startMinute": 540, "endMinute": 690, "timezone": "America/New_York" }
```

**Availability** — includes `recurrence` and `date` (missing from old contract)
```json
{
  "id": "uuid", "workspaceId": "uuid", "ownerId": "uuid",
  "type": "author | other",
  "slot": { "day": "mon", "startMinute": 540, "endMinute": 690, "timezone": "..." },
  "recurrence": "weekly | once",
  "date": "2026-04-14",
  "label": "string | null", "color": "string | null",
  "createdAtUtc": "ISO", "updatedAtUtc": "ISO"
}
```

**TeamMember** — completely different from old contract
```json
{
  "id": "uuid", "displayName": "string", "avatarUrl": "string | null",
  "timezone": "string | null",
  "workspaceRole": "admin | member",
  "membershipStatus": "active | pending",
  "joinedAtUtc": "string | null", "joinedVia": "string | null",
  "source": "imported | null",
  "collaborationWindows": [{ "startMinute": 480, "endMinute": 720 }]
}
```

**UnavailableSlot** — includes `slotType`, `title`, `participantCount` (missing from old contract)
```json
{
  "slotType": "meeting | deleted-occurrence",
  "date": "2026-04-14", "startMinute": 720, "endMinute": 780,
  "title": "string | null",
  "participantCount": 5, "acceptedCount": 3
}
```

**HeatCell** — includes `memberRanges` (missing from old contract)
```json
{
  "day": "mon", "startMinute": 0, "endMinute": 30,
  "count": 5, "memberIds": ["user-002", "user-003"],
  "memberRanges": [{ "id": "user-002", "start": 0, "end": 30 }]
}
```

**Workspace** — includes `tenantId`, `slug` (missing from old contract)
```json
{
  "id": "uuid", "tenantId": "uuid", "slug": "demo-workspace",
  "name": "string", "description": "string | null",
  "mode": "prod", "memberCount": 48,
  "createdAtUtc": "ISO", "updatedAtUtc": "ISO"
}
```

**Invitation** — entirely missing from old contract
```json
{
  "id": "uuid", "workspaceId": "uuid", "tenantId": "uuid",
  "code": "base64...", "email": "string | null",
  "status": "active | accepted | revoked | expired",
  "description": "string | null",
  "expiresAtUtc": "ISO | null", "maxUses": 10, "useCount": 3,
  "requiresApproval": true,
  "createdBy": "userId", "createdAtUtc": "ISO",
  "acceptedBy": "userId | null", "acceptedAtUtc": "ISO | null"
}
```

### Full Endpoint List

| # | Method | Path | Body/Params | Response | Source |
|---|---|---|---|---|---|
| 1 | `POST` | `/api/auth/google` | `{ code, redirectUri, timezone }` | `{ user: AuthMeResponse }` + `Set-Cookie` (token in httpOnly cookie only) | New |
| 2 | `GET` | `/api/auth/me` | — | `AuthMeResponse` | `RestMemberApi` context |
| 3 | `POST` | `/api/auth/logout` | — | `204` | New |
| 4 | `GET` | `/api/workspaces` | — | `Workspace[]` | `RestWorkspaceApi` |
| 5 | `GET` | `/api/workspaces/current` | — | `Workspace` | `RestWorkspaceApi` |
| 6 | `GET` | `/api/workspaces/{wsId}` | — | `Workspace` | `RestWorkspaceApi` |
| 7 | `POST` | `/api/workspaces` | `{ name, description? }` | `Workspace` (201) | New |
| 8 | `DELETE` | `/api/workspaces/{wsId}` | — | `204` (soft-delete: sets status to `'deleted'`) | New |
| 9 | `GET` | `/api/workspaces/{wsId}/members/me` | — | `TeamMember` | `RestMemberApi` |
| 10 | `PATCH` | `/api/workspaces/{wsId}/members/me` | `{ timezone? }` or `{ collaborationWindows? }` | `204` | `RestMemberApi` |
| 11 | `GET` | `/api/workspaces/{wsId}/members` | — | `TeamMember[]` | `RestMemberApi` |
| 12 | `GET` | `/api/workspaces/{wsId}/members/{id}` | — | `TeamMember \| 404` | `RestMemberApi` |
| 13 | `DELETE` | `/api/workspaces/{wsId}/members/{id}` | — | `204` (soft-delete: sets status to `'deleted'`) | `RestMemberApi` |
| 14 | `POST` | `/api/workspaces/{wsId}/members/{id}/approve` | — | `204` | `RestMemberApi` |
| 15 | `POST` | `/api/workspaces/{wsId}/members/{id}/reject` | — | `204` (soft-delete: sets status to `'deleted'`) | `RestMemberApi` |
| 16 | `GET` | `/api/workspaces/{wsId}/availability?type=author&weekStart=` | query params | `Availability[]` | `RestCalendarApi` |
| 17 | `GET` | `/api/workspaces/{wsId}/availability?ownerId={id}` | query param | `Availability[]` | `RestCalendarApi` |
| 17b | `GET` | `/api/workspaces/{wsId}/availability` (no type/ownerId) | — | `Availability[]` (all members, privacy-stripped) | Phase 4 addition |
| ~~18~~ | ~~`GET`~~ | ~~`/api/workspaces/{wsId}/heatmap?weekStart=&viewerTz=`~~ | ~~query params~~ | ~~`HeatCell[]`~~ | **Dropped** — client-side computation |
| 19 | `POST` | `/api/workspaces/{wsId}/availability` | `CreateAvailabilityRequest` | `Availability` (201) | `RestCalendarApi` |
| 20 | `PATCH` | `/api/workspaces/{wsId}/availability/{id}` | `AvailabilityPatch` | `Availability` | `RestCalendarApi` |
| 21 | `DELETE` | `/api/workspaces/{wsId}/availability/{id}` | — | `204` | `RestCalendarApi` |
| ~~22~~ | ~~`GET`~~ | ~~`/api/workspaces/{wsId}/preferred-slots`~~ | ~~—~~ | ~~`PreferredSlot[]`~~ | **Dropped** — client-side computation |
| 23 | `GET` | `/api/workspaces/{wsId}/calendar/unavailability?weekStart=` | query param | `UnavailableSlot[]` | `RestCalendarApi` |
| 24 | `POST` | `/api/workspaces/{wsId}/calendar/unavailability` | `UnavailableSlot` | `UnavailableSlot` (201) | `RestCalendarApi` |
| 25 | `POST` | `/api/workspaces/{wsId}/calendar/unavailability/delete` | `UnavailableSlot` (body) | `204` | `RestCalendarApi` |
| 26 | `POST` | `/api/workspaces/{wsId}/invitations/member` | `CreateMemberInvitationRequest` | `Invitation` (201) | `RestInviteApi` |
| 27 | `POST` | `/api/workspaces/{wsId}/invitations/public` | `CreatePublicInvitationRequest` | `Invitation` (201) | `RestInviteApi` |
| 28 | `GET` | `/api/workspaces/{wsId}/invitations` | — | `Invitation[]` | `RestInviteApi` |
| 29 | `DELETE` | `/api/workspaces/{wsId}/invitations/{id}` | — | `204` | `RestInviteApi` |
| 30 | `GET` | `/api/invitations/{code}` | — | `WorkspaceInvitationInfo` | `RestInviteApi` + `public.ts` |
| 31 | `POST` | `/api/invitations/{code}/accept` | `{}` | `AcceptResult` | `RestInviteApi` + `accept.ts` |
| 32 | `POST` | `/api/invitations/{code}/decline` | `{}` | `204` | `RestInviteApi` |

### Privacy Rules (Backend Must Enforce)

| Data | Visible to Owner | Visible to Others |
|---|---|---|
| `Availability.label` | Yes | **No** — return `null` |
| `Availability.color` | Yes | **No** — return `null` |
| `Availability.type` | Always `'author'` | Always `'other'` (computed, not stored) |
| Heatmap `memberIds` | Excludes requesting user | Includes all others |

### Error Response Format

```json
{
  "error": "AVAILABILITY_NOT_FOUND",
  "message": "Availability with ID \"abc-123\" does not exist"
}
```

| Status | Meaning | Frontend Behavior |
|---|---|---|
| `400` | Bad Request | Error toast |
| `401` | Unauthorized | Redirect to login |
| `402` | Payment Required | Token/balance depleted (future) |
| `403` | Forbidden | "Not allowed" toast |
| `404` | Not Found | `null` for getMemberById; throws for others |
| `409` | Conflict | Error toast (duplicate, overlap) |
| `500+` | Server Error | Generic error toast with retry |

### Workspace Access Verification

Every workspace-scoped endpoint (endpoints #4–29) must verify that the authenticated user is an active member of the workspace identified by `{wsId}` in the URL path. This is a **mandatory server-side check** independent of tenant isolation.

**Verification flow for every workspace-scoped handler:**

1. Extract `tenantId` and `userId` from the Lambda Authorizer context
2. Extract `wsId` from the URL path parameter
3. `GetItem` on PK=`{tenantId}#WorkspaceMemberRecord#{wsId}`, SK=`{userId}`
4. If the item does not exist or `status !== 'active'` → return `403 Forbidden`
5. For admin-only operations (delete member, approve/reject, invitation CRUD): also verify `role === 'admin'`
6. Proceed with the handler's business logic

**Endpoint classification by access level:**

| Access Level | Endpoints | Verification |
|---|---|---|
| **Unauthenticated** | #1 (google sign-in), #30 (get invitation info) | No JWT required; invitation info is public by design |
| **Authenticated, no workspace** | #2 (get me), #3 (logout), #4 (list workspaces), #7 (create workspace), #31 (accept invite), #32 (decline invite) | JWT required, no workspace membership check |
| **Workspace member** | #5, #6, #9–12, #16–25 | JWT + active workspace membership |
| **Workspace admin** | #8, #13–15, #26–29 | JWT + active workspace membership + `role: 'admin'` |

**Endpoint #5 (`GET /api/workspaces/current`)**: This endpoint resolves the user's "current" or default workspace. The backend should return the user's most recently used workspace (tracked via a field on `UserProfileRecord`) or fallback to the first workspace in their membership list. This avoids the need for client-side session state. Alternatively, the frontend can skip this endpoint entirely — `AuthGate` already resolves the current workspace client-side from the workspace list + localStorage. The implementation agent may choose to drop this endpoint if client-side resolution is preferred.

**Invitation code-based endpoints (#30, #31, #32)**: These use the invitation code (not `wsId`) in the URL. The `workspaceId` is extracted from the decoded base64 code server-side. Access verification works differently:
- **#30** (`GET /api/invitations/{code}`): No auth required — returns public workspace info for the invitation landing page
- **#31** (`POST .../accept`): Auth required. The server decodes the code to get `workspaceId`, then creates membership. No pre-existing membership check (that's the point — the user is joining)
- **#32** (`POST .../decline`): Auth required but no-op server-side

---

## 14. Mock-to-DynamoDB Transfer Guide

This section maps every `MockStore` method to its DynamoDB equivalent, confirming that the mock layer's data model transfers cleanly.

### MockStore Method → DynamoDB Operation

| MockStore Method | DynamoDB Equivalent | Notes |
|---|---|---|
| `getUserById(id)` | `GetItem` PK=`UserProfileRecord#{email}`, SK=`{tenantId}#{userId}` | |
| `putUser(user)` | `PutItem` on `UserProfileRecord` | |
| `getTenantById(id)` | `GetItem` PK=`TenantRecord`, SK=`{tenantId}` | |
| `getWorkspaceById(wsId)` | `GetItem` PK=`{t}#WorkspaceRecord`, SK=`{wsId}` | |
| `getWorkspacesByTenant(tId)` | Read `UserProfileRecord.availableWorkspaces` | Workspace listing via denormalized profile field |
| `putWorkspace(ws)` | `PutItem` on `WorkspaceRecord` | |
| `getMembership(wsId, userId)` | `GetItem` PK=`{t}#WorkspaceMemberRecord#{wsId}`, SK=`{userId}` | |
| `getMembershipsByWorkspace(wsId)` | `Query` PK=`{t}#WorkspaceMemberRecord#{wsId}` | Full partition query |
| `getMembershipsByUser(userId)` | Read `UserProfileRecord.availableWorkspaces` | No separate query record — uses denormalized profile field |
| `putMembership(m)` | `PutItem` on `WorkspaceMemberRecord` | Single write; Streams maintains profile |
| `deleteMembership(wsId, userId)` | `UpdateItem` on `WorkspaceMemberRecord` (status→deleted) | Soft-delete; Streams maintains profile |
| `getAvailabilityByWorkspace(wsId)` | `Query` PK=`{t}#AvailabilityRecord#{wsId}` (full partition) | For heatmap |
| `getAvailabilityByOwner(wsId, ownerId)` | `Query` PK=`{t}#AvailabilityRecord#{wsId}`, SK begins_with `{ownerId}#` | |
| `getAvailabilityById(id)` | `Query` PK=`{t}#AvailabilityRecord#{wsId}`, SK begins_with `{userId}#`, filter for `{id}` in SK | Handler has wsId + userId context |
| `putAvailability(a)` | `PutItem` on `AvailabilityRecord` | |
| `deleteAvailability(id)` | Find via R13 pattern, then `DeleteItem` | |
| `deleteAvailabilityByOwner(wsId, ownerId)` | `Query` prefix → `BatchWriteItem` delete | For import replacement |
| `getUnavailabilityByOwner(wsId, ownerId)` | `Query` PK=`{t}#UnavailabilityRecord#{wsId}#{ownerId}` | |
| `putUnavailability(wsId, ownerId, slot)` | `PutItem` on `UnavailabilityRecord` | |
| `deleteUnavailability(wsId, ownerId, slot)` | `DeleteItem` with composed SK | |
| `getInvitationsByWorkspace(wsId)` | `Query` PK=`{t}#InvitationRecord#{wsId}` | Full partition query |
| `getInvitationById(id)` | `GetItem` PK=`{t}#InvitationRecord#{wsId}`, SK=`{id}` | Caller has wsId |
| `getInvitationByCode(code)` | Decode base64 → extract wsId + invId → `GetItem` | No scan needed |
| `putInvitation(inv)` | `PutItem` on `InvitationRecord` | |

### Derived Join Helpers → Backend Service Methods

| MockStore Join | Backend Equivalent |
|---|---|
| `resolveTeamMember(wsId, userId)` | `GetItem` WorkspaceMemberRecord (denormalized profile fields) — no separate UserProfileRecord lookup needed |
| `resolveTeamMembers(wsId)` | `Query` WorkspaceMemberRecords — denormalized profile fields on each record, no `BatchGetItem` needed |
| `resolveMemberCount(wsId)` | Read from `WorkspaceRecord.record_data.memberCount` (Stream-maintained by Membership Counter) |
| `resolveWorkspace(wsId, mode)` | `GetItem` WorkspaceRecord → add `memberCount` + `mode: 'prod'` |
| `resolveWorkspaceInvitationInfo(inv)` | `GetItem` WorkspaceRecord + `GetItem` UserProfileRecord (creator) → join |

---

## 15. Design Decisions Log

Decisions made during the design phase, preserved for implementation context.

| # | Decision | Resolution | Rationale |
|---|---|---|---|
| 1 | Table count | Single table (`MeridianTable`) | Simpler operations, single IAM policy, single Stream |
| 2 | Billing mode | PAY_PER_REQUEST (on-demand) | No capacity planning needed; scales to zero |
| 3 | GSIs | None | Invitation lookup via decoded base64; workspace listing via denormalized profile field; avoid cost |
| 4 | LSIs | `OwnerIdIndex` — PK + `owner_id` sort key | Added for `UserProfileRecord` email-based queries. Reusable column for future entities. |
| 5 | Tenant isolation | PK prefix `{tenantId}#`; IAM `LeadingKeys` condition | AWS SaaS Factory recommended pattern; defense-in-depth |
| 6 | User-tenant model | User can belong to multiple tenants; one JWT per tenant at a time. `UserProfileRecord` is cross-tenant (`PK: UserProfileRecord#{email}`, SK per tenant). | Single email-based query discovers all tenants. Profile fan-out to `WorkspaceMemberRecord` via `MemberProfileSync` Streams processor. |
| 7 | Availability.type | Not stored; computed at read time based on `ownerId === requestingUserId` | Eliminates incorrect `type` values when reading others' entries |
| 8 | Heatmap | Computed client-side from raw `Availability[]` — frontend calls `buildHeatMap()` | ~250 items per workspace is fast enough; avoids Stream materializer complexity |
| 9 | Real-time updates | Polling (5-second interval) for v1 | WebSocket requires separate API GW + connection management; future upgrade path exists via `onAvailabilityChanged` abstraction |
| 10 | Membership writes | Single `WorkspaceMemberRecord` write + DynamoDB Streams (`MemberProfileSync`) maintains `UserProfileRecord.availableWorkspaces` | Eliminates dual-write complexity; `UserMembershipRecord` removed; workspace listing via denormalized profile field |
| 11 | Workspace slug scope | Unique within tenant, not globally | Two tenants can have a workspace slugged `accounting`; JWT determines tenant context |
| 12 | UnavailableSlot scope | Workspace-scoped per user | Simplest model; user-global unavailability deferred |
| 13 | REST contract | Outdated `REST-API-CONTRACT.md` superseded by this document's Section 13 | Reconciled from actual `Rest*Api` implementations + TypeScript types |
| 14 | PlatformStack | Rewrite from scratch | Existing guide had only a generic `UsersTable`; new design has full single-table schema |
| 15 | Frontend types | No changes for `tenantId` | Backend handles tenant context from JWT; frontend API interfaces unchanged |
| 16 | `deleteUnavailability` route | `POST .../unavailability/delete` with body | Composite key (date + start + end) doesn't fit URL params cleanly; POST with body is the existing pattern |
| 17 | Workspace listing | Via `UserProfileRecord.availableWorkspaces` (denormalized, maintained by `MemberProfileSync` Streams processor) | Users only see workspaces they're members of; no separate query record type needed; tenant-level admin listing deferred |
| 18 | Per-tenant metering | Lambda logs `tenantId` + `ConsumedCapacity` → CloudWatch → S3 → Athena | Enables any billing model (tokens, subscriptions, pass-through) without application-level billing infrastructure |
| 19 | Platform tenant listing | `PlatformTenantRecord` removed — tenant listing via `Query` on global PK `TenantRecord` | All tenants share a single PK partition; platform admin Lambda has broader IAM permissions to access the global `TenantRecord` PK |
| 20 | Lambda packaging | Per-handler bundling via esbuild (`NodejsFunction`), not per-module zip | Each Lambda bundles only its transitive imports; minimizes cold starts and artifact size; `@aws-sdk/*` excluded (in Lambda runtime) |
| 21 | Cross-module transactions | `shared/transactions/` templates, not cross-module imports | Preserves "modules never import modules" rule; transaction templates compose from `shared/records/` + `shared/db.ts` |
| 22 | Workspace access verification | Every workspace-scoped handler verifies active membership before proceeding | Defense-in-depth: even with tenant isolation via PK prefix, the backend must confirm the user is a member of the specific workspace |
| 23 | `GET /workspaces/current` | Dropped (Phase W4) — client-side resolution via `AuthGate` | Frontend resolves from workspace list + localStorage. `getCurrentWorkspace` removed from `IWorkspaceApi` and all implementations. |
| 24 | Heatmap/preferred-slots computation | Client-side only; endpoints #18 and #22 dropped | Frontend already has `buildHeatMap()` and `computeBestSlots()`. Backend serves raw `Availability[]` via `GET /availability` (no params). Eliminates duplicated computation logic and reduces handler count. `RestCalendarApi` was updated in Phase 7 to fetch + compute locally (same as `LocalCalendarApi`). |
| 25 | `GET /availability` (no params) | Returns all workspace members' availability, excluding requesting user, with privacy stripping | Added as Phase 4 implementation to support client-side heatmap computation. Single handler dispatches on query params: `?type=author`, `?ownerId={id}`, or no params. |

---

## 16. Frontend-Backend Alignment

> **Status: RESOLVED** — All 7 gaps below were addressed in Phase 7 (Frontend Production Wiring). Additional type alignment and API path refinements were completed in Phases W1–W5; see [`FRONTEND-WIRING-PHASES.md`](./FRONTEND-WIRING-PHASES.md) for details. This section is preserved for historical context.

This section documents the gaps that existed between the frontend's `Rest*Api` implementations and this backend specification prior to Phase 7. All gaps were resolved during Frontend Production Wiring. The content below is preserved for historical context.

### API Interface Architecture

The frontend uses an **Interface → Resolver → Implementation** pattern. Each API domain has:

1. An **interface** (`ICalendarApi`, `IMemberApi`, `IWorkspaceApi`, `IInviteApi`) defining the contract
2. A **resolver** that selects `Mock*Api`, `Local*Api`, or `Rest*Api` based on `mode`
3. Three **implementations** that all satisfy the same interface

`workspaceId` is captured at **construction time** (passed to the factory/constructor), not per-method. Every `Rest*Api` instance embeds `workspaceId` into URL path prefixes like `/workspaces/${workspaceId}/...`. This means the backend always receives `workspaceId` in the URL for workspace-scoped operations.

### Gap 1: `resolveMode()` Hardcoded

**File**: `meridian/src/services/api/resolve.ts`

`resolveMode()` previously returned `'local'` unconditionally. It was updated to read `VITE_API_MODE` from the environment:

```
Current:  return 'local';
Required: return (import.meta.env.VITE_API_MODE as ApiMode) ?? 'local';
```

Additionally, `WorkspaceContext` uses `workspace.mode` (from the loaded `Workspace` object) for API factory selection, not `resolveMode()`. The backend must return `mode: 'prod'` on `Workspace` objects in production so that downstream API resolvers select `Rest*Api` implementations.

### Gap 2: `weekStart` Missing on Author Availability

**File**: `meridian/src/services/api/calendar/rest/RestCalendarApi.ts`

`getAuthorAvailability()` previously sent `{ type: 'author' }` but omitted the `weekStart` query parameter. The backend requires `weekStart` (ISO date, Monday) to filter once-occurrence availability entries to the requested week.

**Fix applied across all modes:**
- **Interface change**: `ICalendarApi.getAuthorAvailability(weekStart?: string)` — add optional `weekStart` parameter
- **REST**: Pass `weekStart` as query param when present
- **Mock/Local**: Use `weekStart` to filter once-entries (currently they return all entries and the frontend filters client-side via `computeEffectiveAvailability`)
- **Hook**: `useAuthorAvailability` must pass the current `weekStart` from `useWeekNavigation`

### Gap 3: Auth Module Not Implemented in Frontend

The frontend previously had no HTTP client code for:

| Endpoint | Purpose | Current Frontend Behavior |
|---|---|---|
| `POST /api/auth/google` | Send Google authorization code + redirectUri, receive JWT | Mock provider in `AuthContext.login()` |
| `GET /api/auth/me` | Fetch user profile + workspace list on startup | Mock/local user resolution in `AuthProvider` |
| `POST /api/auth/logout` | Invalidate session | Clears localStorage token only |
| `POST /api/auth/switch-tenant` | Switch active tenant, receive new JWT | Not implemented (single-tenant in mock/local) |

The backend uses the **OAuth 2.0 Authorization Code** flow (not the popup/implicit flow). The frontend was updated to:
1. Redirect to Google's authorization endpoint (not use the Google JS SDK popup)
2. Handle the callback at `/auth/callback` by extracting the `code` query parameter
3. POST `{ code, redirectUri, timezone }` to the backend, where `redirectUri` must exactly match the one used in step 1

This required direct HTTP calls in `AuthContext` and a new `/auth/callback` route with `AuthCallbackPage`.

### Gap 4: `IWorkspaceApi` Missing Create/Delete

The `IWorkspaceApi` interface previously defined only read operations. `createWorkspace` and `deleteWorkspace` were added in Phase 8 along with a functional `CreateWorkspacePage`. All three implementations (mock, local, REST) now support these operations.

### Gap 5: `acceptInvitation` Identity Handling

**REST**: `RestInviteApi.acceptInvitation(code, acceptor)` ignores the `acceptor` parameter and posts `{}` — the server identifies the user from the JWT. This is correct for production.

**Mock/Local**: `MockInviteApi` and `LocalInviteApi` use the `acceptor` parameter to create the membership record. This is correct for client-side simulation.

**No action required** — the divergence is intentional. The interface accepts `acceptor` for mock/local; REST ignores it. The `AcceptUser` type allows this.

### Gap 6: Cookie vs Bearer Token

The backend design (Section 12) uses `httpOnly` + `Secure` + `SameSite=Strict` cookies for production JWT storage. The frontend's `HttpClient` was updated to use `credentials: 'include'` in prod mode, and `getAuthToken()` returns `null` in prod (the cookie is httpOnly — invisible to JS).

**Mock/Local modes** continue using the localStorage placeholder token. This dual-token strategy is documented in `AGENTS.md` — the runtime guard in `AuthContext.login()` prevents localStorage token storage when `envMode === 'prod'`.

### Gap 7: Standalone Invite Functions Bypass IInviteApi

`InvitationPage` renders outside `WorkspaceProvider`, so it uses standalone functions in `invite/public.ts` and `invite/accept.ts` instead of `IInviteApi`. These standalone functions have their own `fetch` calls for prod mode.

These standalone functions were updated to use `createHttpClient()` from `resolve.ts`, keeping error handling, auth, and base URL consistent with the `Rest*Api` implementations.

### Summary of Frontend Changes (Completed in Phases 7–8)

| # | Change | Scope | Effort |
|---|--------|-------|--------|
| 1 | `resolveMode()` reads `VITE_API_MODE` | `resolve.ts` | 5 min |
| 2 | `weekStart` on `getAuthorAvailability` | Interface + all 3 implementations + hook | 2–3 hrs |
| 3 | Auth API (`IAuthApi` or direct calls) | New interface + mock/local/rest impls + `AuthContext` | 1–2 days |
| 4 | Workspace create/delete on `IWorkspaceApi` | Interface + all 3 implementations | 2–3 hrs |
| 5 | No change needed | — | — |
| 6 | `credentials: 'include'` + cookie-aware auth | `HttpClient` + `AuthContext` | 2–3 hrs |
| 7 | Standalone invite functions use `HttpClient` | `public.ts`, `accept.ts` | 1–2 hrs |
