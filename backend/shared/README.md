# Backend Shared Layer

The shared layer is the foundation that every Lambda handler depends on. It provides the DynamoDB access layer, typed domain records for all 7 entities, record ID classes for key composition, a mapper registry for serialization, typed error classes, input validation, auth context extraction, and HTTP response helpers.

## Architecture Overview

```
shared/
├── db.ts                  # DynamoDB access layer (get, put, del, query, update, transact, batch) + QueryFilter + ACTIVE_ONLY_FILTER
├── auth-context.ts        # Extract tenantId/userId/email/plan from API Gateway v2 event
├── errors.ts              # AppError hierarchy: ValidationError, ForbiddenError, NotFoundError, ConflictError
├── validation.ts          # Input assertion helpers: validateRequired, validateString, validateIsoDate, validateMinuteRange
├── http-response.ts       # Lambda response builders: success(status, body), error(err)
├── slug.ts                # toSlug(name) — URL-safe slug generation
├── workspace-access.ts    # verifyWorkspaceAccess(tenantId, wsId, userId, requiredRole?) — reusable access check
├── transactions/
│   └── membership.ts      # Transaction template: buildCreateMembershipItems (single WorkspaceMemberRecord write)
└── records/
    ├── base.ts            # Core interfaces: IRecordId, IRecord, IRecordMapper, DynamoItem, PagedResult
    ├── mapper-registry.ts # MapperRegistry singleton, registerAllMappers() for all 7 entities
    ├── index.ts           # Barrel export for all records, IDs, mappers, and update builders
    ├── tenant/            # TenantRecord — organization-level metadata
    ├── user-profile/      # UserProfileRecord — user identity, timezone, collaboration windows
    ├── workspace-record/  # WorkspaceRecord — workspace name, slug, description
    ├── workspace-member/  # WorkspaceMemberRecord — workspace→user membership with role and email
    ├── availability/      # AvailabilityRecord — recurring/once-off availability entries
    ├── unavailability/    # UnavailabilityRecord — date-specific unavailable slots
    └── invitation/        # InvitationRecord — email or public workspace invitations
```

## Single-Table Design

All 7 entities live in one DynamoDB table (`MeridianTable`). Every item has three top-level attributes (plus an optional `owner_id`):

| Attribute     | Type   | Purpose                                      |
|---------------|--------|----------------------------------------------|
| `PK`          | String | Partition key — record class name embedded in key |
| `SK`          | String | Sort key — composed from entity segments      |
| `record_data` | Map    | All business fields for the entity            |
| `owner_id`    | String | (Optional) Owner identifier for access control |

The record class name is embedded in the PK, which eliminates the need for a separate `record_type` discriminator. Keys are composed by joining segments with `#`. For example, a workspace member's keys:

```
PK: tenant-001#WorkspaceMemberRecord#ws-001
SK: user-001
```

This design enables efficient access patterns via DynamoDB's `Query` with `begins_with` and `between` SK conditions, while keeping all data in a single table for operational simplicity.

## Core Interfaces

### IRecordId — Key Composition

Every entity has at least one `IRecordId` implementation that encapsulates its key structure. Record IDs are pure key-composition objects with no database dependencies.

```typescript
interface IRecordId {
  getPartitionKeys(): string[];   // Segments joined with # to form PK
  getSortKeys(): string[];        // Segments joined with # to form SK
  getSortKeysEnd?(): string[];    // Upper bound for 'between' queries
  getOperator(): SortKeyOperator; // 'eq' | 'begins_with' | 'between'
  getRecordTypeId(): string;      // Mapper lookup key, embedded in PK (e.g. 'TenantRecord')
}
```

There are two categories of record IDs:

- **Exact IDs** (operator `eq`) — point to a single item. Used for `get`, `put`, `del`, `update`.
- **Query IDs** (operator `begins_with` or `between`) — define a key range. Used for `queryAll` and `queryPaged`.

Every exact ID class also has a static `fromDynamoKey(item)` factory that parses PK/SK back into named fields. This centralizes all index-based key parsing in one place per entity.

### IRecord — Typed Domain Object

```typescript
interface IRecord<TRecordId extends IRecordId> {
  getRecordId(): TRecordId;
}
```

Record classes hold all business fields as public properties and reconstruct their corresponding record ID via `getRecordId()`. Constructors accept an object parameter with all fields.

### IRecordMapper — DynamoDB Serialization

```typescript
interface IRecordMapper<TRecord> {
  toDynamo(record: TRecord): DynamoItem;
  fromDynamo(item: DynamoItem): TRecord;
}
```

Mappers convert between typed domain records and the DynamoDB `{ PK, SK, record_data }` format. The `toDynamo` direction uses `composeKey` and `exactSortKey` to build keys from the record ID; `fromDynamo` uses the record ID's `fromDynamoKey` static method to parse keys back into named fields.

## The 7 Entities

| Entity | PK Pattern | SK Pattern | Status Field | Query ID? |
|--------|-----------|-----------|-------------|-----------|
| TenantRecord | `TenantRecord` | `{tenantId}` | `'active' \| 'deleted'` | No |
| UserProfileRecord | `UserProfileRecord#{email}` | `{t}#{userId}` | `'active' \| 'deleted'` | Yes — `begins_with {t}#` |
| WorkspaceRecord | `{t}#WorkspaceRecord` | `{workspaceId}` | `'active' \| 'deleted'` | No |
| WorkspaceMemberRecord | `{t}#WorkspaceMemberRecord#{wsId}` | `{userId}` | `'active' \| 'pending' \| 'deleted'` | Yes — `begins_with` |
| AvailabilityRecord | `{t}#AvailabilityRecord#{wsId}` | `{ownerId}#{recurrence}#{day/date}#{id}` | `'active' \| 'deleted'` | Yes — 4 factory methods |
| UnavailabilityRecord | `{t}#UnavailabilityRecord#{wsId}#{ownerId}` | `{date}#{pad4(startMinute)}#{pad4(endMinute)}` | `'active' \| 'deleted'` | Yes — `between` date range |
| InvitationRecord | `{t}#InvitationRecord#{wsId}` | `{invitationId}` | `'active' \| 'accepted' \| 'revoked' \| 'expired'` | Yes — `begins_with` |

`{t}` = tenantId throughout.

### Membership and Workspace Propagation

Only **WorkspaceMemberRecord** exists for membership. It includes an `email` field for display purposes. There is no dual-write pattern.

Changes to workspace membership propagate to `UserProfileRecord.availableWorkspaces` via **DDB Streams**, keeping the user's workspace list eventually consistent without transactional coupling.

### Availability Key Structure

Availability has the most complex sort key, encoding recurrence type and day/date for efficient queries:

```
SK: {ownerId}#WEEKLY#{day}#{availId}      (recurring)
SK: {ownerId}#ONCE#{date}#{availId}        (single-occurrence)
```

`AvailabilityQueryId` provides four static factories:
- `weekly(t, ws, owner)` — all recurring entries for an owner
- `onceRange(t, ws, owner, startDate, endDate)` — once-entries in a date range
- `byOwner(t, ws, owner)` — all entries for an owner (any recurrence)
- `all(t, ws)` — entire workspace partition (for heatmap computation)

### Unavailability Key Structure

Unavailability sort keys use zero-padded minute values for lexicographic ordering:

```
SK: {date}#{padStart(startMinute,4,'0')}#{padStart(endMinute,4,'0')}
```

`UnavailabilityQueryId` uses `between` to query a date range for a specific owner.

## DynamoDB Access Layer (`db.ts`)

All database operations go through `db.ts`. The module uses the mapper registry to automatically serialize and deserialize records.

### Operations

| Function | Purpose | Uses |
|----------|---------|------|
| `get<T>(recordId)` | Fetch a single item by exact key | GetCommand |
| `put(record)` | Write a record (create or overwrite) | PutCommand |
| `del(recordId)` | Delete a single item by exact key | DeleteCommand |
| `queryAll<T>(recordId, filter?)` | Query with auto-pagination, optional `QueryFilter` for `FilterExpression` | QueryCommand (loop) |
| `queryPaged<T>(recordId, pageSize, startKey?, filter?)` | Single query page with limit, optional `QueryFilter` | QueryCommand |
| `update(recordId, attributes)` | Partial update on `record_data` fields | UpdateCommand |
| `transactWrite(items)` | Atomic multi-item write (up to 100 items) | TransactWriteCommand |
| `batchGet(keys)` | Batch read with chunking and retry | BatchGetCommand |
| `composeKey(segments)` | Join segments with `#` | — |
| `decomposeKey(key)` | Split a key on `#` | — |
| `ACTIVE_ONLY_FILTER` | Pre-built `QueryFilter` that excludes `status: 'deleted'` records | — |

### Usage Examples

```typescript
import { get, put, queryAll, del, update, transactWrite } from '../shared/db';
import {
  TenantRecordId, TenantRecord,
  WorkspaceMemberQueryId, WorkspaceMemberRecord,
  AvailabilityQueryId, AvailabilityRecord,
  buildProfileTimezoneUpdate,
  UserProfileRecordId,
} from '../shared/records';

// Point read
const tenant = await get<TenantRecord>(new TenantRecordId('tenant-001'));

// Write a new record
await put(new TenantRecord({
  tenantId: 'tenant-001',
  name: 'Acme Corp',
  plan: 'team',
  status: 'active',
  createdAtUtc: new Date().toISOString(),
  updatedAtUtc: new Date().toISOString(),
}));

// Query all active members of a workspace (excludes soft-deleted)
const members = await queryAll<WorkspaceMemberRecord>(
  new WorkspaceMemberQueryId('tenant-001', 'ws-001'),
  ACTIVE_ONLY_FILTER,
);

// Query recurring availability for an owner
const recurring = await queryAll<AvailabilityRecord>(
  AvailabilityQueryId.weekly('tenant-001', 'ws-001', 'user-001'),
);

// Partial update via typed builder
await update(
  new UserProfileRecordId('user@example.com', 'tenant-001', 'user-001'),
  buildProfileTimezoneUpdate({
    timezone: 'America/New_York',
    updatedAtUtc: new Date().toISOString(),
  }),
);

// Soft-delete (set status to 'deleted' instead of physical removal)
await update(
  new WorkspaceRecordId('tenant-001', 'ws-001'),
  { status: 'deleted', updatedAtUtc: new Date().toISOString() },
);

// Hard delete (reserved for rare cases; prefer soft-delete)
await del(new TenantRecordId('tenant-001'));
```

### Typed Update Builders

Instead of passing raw attribute maps to `update()`, each entity can export typed builder functions that produce the correct `Record<string, unknown>` shape. These are co-located with the mapper:

- `buildProfileTimezoneUpdate({ timezone, updatedAtUtc })`
- `buildProfileCollaborationWindowsUpdate({ collaborationWindows, updatedAtUtc })`
- `buildProfileDisplayUpdate({ displayName, avatarUrl, updatedAtUtc })`
- `buildAvailabilitySlotUpdate({ startMinute, endMinute, timezone, updatedAtUtc })`
- `buildAvailabilityLabelUpdate({ label, color, updatedAtUtc })`

## Mapper Registry

The `MapperRegistry` is a singleton that resolves `IRecordMapper` instances by record type ID string. All 7 mappers are registered at module load time via `registerAllMappers()`, which runs as a side-effect when `mapper-registry.ts` is imported.

```typescript
import { mapperRegistry } from './records/mapper-registry';

const mapper = mapperRegistry.resolve<TenantRecord>('TenantRecord');
const item = mapper.toDynamo(tenantRecord);
const record = mapper.fromDynamo(item);
```

The `db.ts` layer calls the registry internally — handler code typically does not need to access mappers directly.

## Error Classes (`errors.ts`)

All errors extend `AppError`, which carries `httpStatus` and `errorCode` for automatic HTTP response mapping.

| Error Class | HTTP Status | Default Code | Usage |
|------------|-------------|-------------|-------|
| `ValidationError` | 400 | `VALIDATION_ERROR` | Invalid input from the client |
| `ForbiddenError` | 403 | `FORBIDDEN` | Missing auth context or insufficient permissions |
| `NotFoundError` | 404 | `NOT_FOUND` | Entity does not exist |
| `ConflictError` | 409 | `CONFLICT` | Duplicate creation or state conflict |

Throw these in service or handler code; the `error()` response helper maps them automatically.

## Validation Helpers (`validation.ts`)

Assertion functions that throw `ValidationError` on failure. Use them at the top of handler functions to validate request bodies and query parameters.

| Function | Validates |
|----------|----------|
| `validateRequired(value, fieldName)` | Not null, undefined, or empty string |
| `validateString(value, fieldName, opts?)` | Is a string with optional min/max length |
| `validateIsoDate(value, fieldName)` | ISO date format `YYYY-MM-DD` and valid calendar date |
| `validateMinuteRange(startMinute, endMinute)` | Integer minute values in valid range (0-1439 start, 1-1440 end, start < end) |

All functions are TypeScript assertion functions (`asserts value is ...`), so the validated value is narrowed in subsequent code.

## Auth Context (`auth-context.ts`)

Extracts the authenticated user's identity from the API Gateway v2 Lambda authorizer context.

```typescript
import { extractAuthContext } from '../shared/auth-context';

export async function handler(event) {
  const { tenantId, userId, email, plan } = extractAuthContext(event);
  // tenantId, userId, email, plan are all guaranteed to be strings
}
```

Throws `ForbiddenError` if any of the four required fields (`tenantId`, `userId`, `email`, `plan`) are missing from the authorizer context.

## HTTP Response Helpers (`http-response.ts`)

Standard Lambda response builders for API Gateway v2.

```typescript
import { success, error } from '../shared/http-response';

// Success response
return success(200, { id: 'ws-001', name: 'My Workspace' });
return success(204);  // No content

// Error response — maps AppError subclasses automatically
try {
  // ... handler logic
} catch (err) {
  return error(err);
  // AppError → { statusCode, body: { error, message } }
  // Unknown  → { statusCode: 500, body: { error: 'INTERNAL_ERROR', message } }
}
```

## Adding a New Entity

To add an 8th entity to the shared layer, follow this checklist:

### 1. Create the record folder

```
shared/records/my-entity/
├── record-id.ts    # MyEntityRecordId (+ optional MyEntityQueryId)
├── record.ts       # MyEntityRecord
├── mapper.ts       # MyEntityRecordMapper (+ optional update builders)
└── index.ts        # Barrel export
```

### 2. Implement `record-id.ts`

```typescript
import type { IRecordId, SortKeyOperator, DynamoItem } from '../base';
import { decomposeKey } from '../base';

const RECORD_TYPE_ID = 'MyEntityRecord';

export class MyEntityRecordId implements IRecordId {
  tenantId: string;
  entityId: string;

  constructor(tenantId: string, entityId: string) {
    this.tenantId = tenantId;
    this.entityId = entityId;
  }

  static fromDynamoKey(item: DynamoItem): MyEntityRecordId {
    const pkParts = decomposeKey(item.PK);
    const skParts = decomposeKey(item.SK);
    return new MyEntityRecordId(pkParts[0], skParts[1]);
  }

  getPartitionKeys(): string[] {
    return [this.tenantId, 'MyEntityRecord'];
  }

  getSortKeys(): string[] {
    return ['ITEM', this.entityId];
  }

  getOperator(): SortKeyOperator {
    return 'eq';
  }

  getRecordTypeId(): string {
    return RECORD_TYPE_ID;
  }
}
```

If query access patterns are needed, add a query ID class with `begins_with` or `between`:

```typescript
export class MyEntityQueryId implements IRecordId {
  // ... private fields ...

  getOperator(): SortKeyOperator { return 'begins_with'; }
  getSortKeys(): string[] { return ['ITEM']; }  // prefix only
  getRecordTypeId(): string { return RECORD_TYPE_ID; }
  // ... getPartitionKeys() same as exact ID
}
```

### 3. Implement `record.ts`

```typescript
import type { IRecord } from '../base';
import { MyEntityRecordId } from './record-id';

export class MyEntityRecord implements IRecord<MyEntityRecordId> {
  tenantId: string;
  entityId: string;
  name: string;
  createdAtUtc: string;

  constructor(params: {
    tenantId: string;
    entityId: string;
    name: string;
    createdAtUtc: string;
  }) {
    this.tenantId = params.tenantId;
    this.entityId = params.entityId;
    this.name = params.name;
    this.createdAtUtc = params.createdAtUtc;
  }

  getRecordId(): MyEntityRecordId {
    return new MyEntityRecordId(this.tenantId, this.entityId);
  }
}
```

### 4. Implement `mapper.ts`

```typescript
import type { DynamoItem, IRecordMapper } from '../base';
import { composeKey, exactSortKey } from '../base';
import { MyEntityRecordId } from './record-id';
import { MyEntityRecord } from './record';

export class MyEntityRecordMapper implements IRecordMapper<MyEntityRecord> {
  toDynamo(record: MyEntityRecord): DynamoItem {
    const id = record.getRecordId();
    return {
      PK: composeKey(id.getPartitionKeys()),
      SK: exactSortKey(id),
      record_data: {
        name: record.name,
        createdAtUtc: record.createdAtUtc,
      },
    };
  }

  fromDynamo(item: DynamoItem): MyEntityRecord {
    const id = MyEntityRecordId.fromDynamoKey(item);
    const data = item.record_data;
    return new MyEntityRecord({
      tenantId: id.tenantId,
      entityId: id.entityId,
      name: data.name as string,
      createdAtUtc: data.createdAtUtc as string,
    });
  }
}
```

### 5. Register the mapper

In `shared/records/mapper-registry.ts`, import the new mapper and register it:

```typescript
import { MyEntityRecordMapper } from './my-entity/mapper';

// Inside registerAllMappers():
mapperRegistry.register('MyEntityRecord', new MyEntityRecordMapper());
```

### 6. Export from barrel

Add exports to `shared/records/index.ts`:

```typescript
export { MyEntityRecordId } from './my-entity/record-id';
export { MyEntityRecord } from './my-entity/record';
export { MyEntityRecordMapper } from './my-entity/mapper';
```

### Key Design Rules

- **Key fields go in the record ID, not `record_data`**. The mapper reconstructs key fields from `fromDynamoKey()` during deserialization. Only non-key business fields go in `record_data`.
- **`getRecordTypeId()` must return the exact string used in `registerAllMappers()`**. This is the mapper lookup key.
- **`fromDynamoKey()` must parse the same segments that `getPartitionKeys()` / `getSortKeys()` produce**. This is the roundtrip contract.
- **Typed update builders are optional but recommended** for entities with partial-update patterns. They go in `mapper.ts` and return `Record<string, unknown>`.

## Implemented Modules

| Module | Location | Handlers | Service Methods |
|--------|----------|----------|-----------------|
| Auth | `modules/auth/`, `handlers/auth/`, `authorizer/` | 4 (google-login, me, logout, jwt-authorizer) | 3 |
| Workspace | `modules/workspace/`, `handlers/workspace/` | 4 (create, list, get, delete) | 4 |
| Team Management | `modules/team-management/`, `handlers/team-management/` | 7 (get-current-member, update-member-profile, list-members, get-member, delete-member, approve-member, reject-member) | 7 |
| Availability | `modules/availability/`, `handlers/availability/` | 7 (get-availability, create/update/delete-availability, get/create/delete-unavailability) | 9 |

## Handler Pattern

Handlers in later phases follow this structure:

```typescript
import type { APIGatewayProxyEventV2WithLambdaAuthorizer } from 'aws-lambda';
import { extractAuthContext } from '../../shared/auth-context';
import { success, error } from '../../shared/http-response';
import { validateRequired, validateString } from '../../shared/validation';

export async function handler(event: /* AuthorizedEvent */) {
  try {
    const { tenantId, userId } = extractAuthContext(event);
    const body = JSON.parse(event.body ?? '{}');

    validateRequired(body.name, 'name');
    validateString(body.name, 'name', { minLength: 1, maxLength: 100 });

    // ... service logic using db.ts ...

    return success(200, { id: '...', name: body.name });
  } catch (err) {
    return error(err);
  }
}
```

## Environment Variables

| Variable | Required | Purpose |
|----------|----------|---------|
| `TABLE_NAME` | Yes | DynamoDB table name, injected by CDK |
| `JWT_SECRET` | Yes (Phase 2+) | JWT signing secret for the Lambda authorizer |

## Dependencies

| Package | Purpose |
|---------|---------|
| `@aws-sdk/client-dynamodb` | DynamoDB client (excluded from Lambda bundles at deploy time) |
| `@aws-sdk/lib-dynamodb` | Document client for native JS object marshalling |
| `@types/aws-lambda` | Type definitions for Lambda event/response shapes |

## Type Checking

```bash
cd backend
npm run typecheck   # or: npx tsc --noEmit
```

TypeScript is configured with `strict: true`, ESM modules, and path aliases for `shared/`.
