# Availability Module — Deep Dive

> **Audience**: Developers and AI agents extending or debugging availability/unavailability logic.
> **Source code**: [`backend/modules/availability/`](../backend/modules/availability/) · [`backend/shared/records/availability/`](../backend/shared/records/availability/) · [`backend/shared/records/unavailability/`](../backend/shared/records/unavailability/)
> **High-level overview**: [`backend/modules/availability/README.md`](../backend/modules/availability/README.md)
> **Related**: [`SYSTEM-OF-RECORDS.md`](./SYSTEM-OF-RECORDS.md) §1.5–1.6, §2.4 · [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md) §6 · [`meridian/AGENTS.md`](../meridian/AGENTS.md) (heatmap)

---

## 1. Overview

The Availability Module manages two related but distinct concepts:

- **Availability** — a member's "I'm normally free" time blocks. Either **weekly** (recurring on a day-of-week) or **once** (a specific date). Stored in `AvailabilityRecord`. Includes private fields (`label`, `color`) that the author sees but other members do not.
- **Unavailability** — concrete blockers: meetings on a specific date or "deleted occurrences" of a recurring availability. Stored in `UnavailabilityRecord`. Always tied to a specific `date` + minute range.

The two are written and read through the same module so the heatmap and member-detail views can compose them cheaply.

---

## 2. Component Map

| File | Responsibility |
|---|---|
| `service.ts` | `IAvailabilityService` implementation — all business logic, projection rules, SK construction |
| `types.ts` | `IAvailabilityService` interface, request/response types |
| `index.ts` | Barrel export |
| `../../shared/records/availability/record-id.ts` | `AvailabilityRecordId` (exact key) + `AvailabilityQueryId` (4 query factories) |
| `../../shared/records/availability/record.ts` | `AvailabilityRecord` class |
| `../../shared/records/availability/mapper.ts` | Mapper + `AvailabilityUpdateBuilder` |
| `../../shared/records/unavailability/record-id.ts` | `UnavailabilityRecordId` (per-owner partition) + `UnavailabilityQueryId` (date-range) |
| `../../shared/records/unavailability/record.ts` | `UnavailabilityRecord` class |

Handlers (`backend/handlers/availability/*.ts`) are thin adapters. The unique one is [`get-availability.ts`](../backend/handlers/availability/get-availability.ts) — see §6.

---

## 3. Key Schema

### AvailabilityRecord

```
PK = {tenantId}#AvailabilityRecord#{workspaceId}
SK depends on recurrence:
  weekly:  {ownerId}#WEEKLY#{day}#{availabilityId}     (day ∈ mon..sun)
  once:    {ownerId}#ONCE#{date}#{availabilityId}      (date ISO yyyy-mm-dd)
```

**Why this SK shape?**

- The leading `{ownerId}` segment lets us cheaply query "all availability for one owner" without an LSI.
- The recurrence discriminator (`WEEKLY` vs `ONCE`) is wedged between owner and day/date so that:
  - `begins_with({ownerId}#WEEKLY#)` → all weekly entries for that owner
  - `between({ownerId}#ONCE#{startDate}, {ownerId}#ONCE#{endDate}\xff)` → just the dated entries within a week
- The trailing `availabilityId` makes each entry uniquely addressable inside a `(day, recurrence)` slot — multiple slots on the same Monday are valid.

**Storage trade-off**: `AvailabilityRecord` does **not** store `workspaceId` or `ownerId` in `record_data` — they live entirely in the keys. The mapper's `fromDynamoKey()` rebuilds them from PK/SK on read. This shaves ~50 bytes per item but means the record class needs the keys reconstructed before it's useful.

### UnavailabilityRecord

```
PK = {tenantId}#UnavailabilityRecord#{workspaceId}#{ownerId}
SK = {date}#{pad4(startMinute)}#{pad4(endMinute)}
```

**Why per-owner partition (PK includes `ownerId`)?**
Unlike availability, unavailability is always queried per-owner per-week (no "all members in workspace" use case yet). Including `ownerId` in PK keeps the partition smaller and lets the date-range query operate on a tightly-bounded keyspace. The cost is that you can't `Query` across all owners' unavailability cheaply — fine, because the heatmap only needs availability.

**Why `pad4` minutes in the SK?**
Lexicographic SK comparison must match numeric ordering. `0420` < `0500` < `1230` works lexicographically because both sides are padded; `420 < 500 < 1230` does not.

---

## 4. Privacy Projection Rules

Two projection helpers live in `service.ts`:

```ts
toAuthorAvailability(record)     // includes label + color
toPublicAvailability(record)     // strips label + color, sets type='other'
```

`toAuthorAvailability` is used:
- For all results in `getAuthorAvailability` (caller is the author)
- For records where `r.ownerId === request.userId` in `getMemberAvailability` and `getAllAvailability`

`toPublicAvailability` is used everywhere else.

The split is purely a *response* concern; both projections come from the same record. We don't store a "private" copy and a "public" copy.

---

## 5. Read Patterns

The module exposes three GET shapes, all through `GET /api/workspaces/{wsId}/availability`:

| Query string | Service method | DynamoDB ops | Projection |
|---|---|---|---|
| `?type=author` (no `weekStart`) | `getAuthorAvailability` | 1× Query (`weekly` partition) | `toAuthorAvailability` |
| `?type=author&weekStart=YYYY-MM-DD` | `getAuthorAvailability` | 2× Query in parallel (`weekly` + `onceRange`) | `toAuthorAvailability` |
| `?ownerId={id}` | `getMemberAvailability` | 1× Query (`byOwner`, all recurrences) | author or public depending on owner |
| `?weekStart=YYYY-MM-DD` (no other params) | `getAllAvailability` | 1× Query (full partition) + filter in-process | author or public depending on owner |

`getAllAvailability` queries the entire `{tenantId}#AvailabilityRecord#{workspaceId}` partition and filters `ONCE` items to the requested week in JavaScript. This is the pattern used to power the frontend heatmap.

**Why filter in-process for the heatmap?**
DynamoDB does not support `between` on a partial SK in the middle of compound segments unless the prefix is fixed. Since the heatmap needs *all owners* (not a single owner), we'd need a Scan-equivalent without a leading owner discriminator. The chosen shape — wide Query + JS filter — is straightforward and the partition is small (bounded by users × workspaces).

---

## 6. The 3-in-1 GET Handler

`backend/handlers/availability/get-availability.ts` dispatches on query parameters:

```
?type=author                  → getAuthorAvailability (returns weekly only)
?type=author&weekStart=<date> → getAuthorAvailability (returns weekly + once for that week)
?ownerId=<id>                 → getMemberAvailability
(no params, weekStart=<date>) → getAllAvailability  (heatmap data)
```

This is the only handler in the codebase that switches on query params. The reason is the SPA's mental model — it sees a single endpoint with three "modes" — so the API mirrors that. The trade-off is that the handler needs to be kept in lock-step with `IAvailabilityService` if a new mode is added; the service's three corresponding methods are independent.

`weekStart` is **required for `getAllAvailability`** (heatmap mode) but **optional for `getAuthorAvailability`**. If `getAuthorAvailability` is called without `weekStart`, it returns weekly entries only — useful for showing "your recurring blocks" on the profile screen without any date context.

---

## 7. Create / Update / Delete

### Create

```ts
recurrence ∈ {'weekly','once'}; default 'weekly'
weekly:  request.slot.day must be in {mon..sun}
once:    request.date is required (ISO yyyy-mm-dd)

new AvailabilityRecord({ ..., availabilityId: crypto.randomUUID() })
put(record, { conditionExpression: 'attribute_not_exists(PK)' })
```

`recurrence` is stored uppercase in the SK (`WEEKLY` / `ONCE`) but exposed lowercase on the API. The service handles the case conversion at the boundary.

### Update (the SK-changes-or-not branch)

`updateAvailability` is the most subtle piece in the module:

```
1. Query the owner's full availability list (begins_with(ownerId))
2. Find the record by availabilityId in JS
3. Compute newRecurrence + newDayOrDate from the request
4. If neither changed → in-place UpdateItem (UpdateBuilder)
5. If either changed → TransactWriteItems(Delete old, Put new)
```

**Why the lookup-by-Query pattern?**
The URL only carries `availabilityId` — the SK has `recurrence` and `dayOrDate` that aren't in the URL. We can't `GetItem` directly. The Query of `begins_with(ownerId)` is bounded by an owner's number of slots (~5–20 in practice), so the cost is acceptable.

**Why Delete+Put when the SK changes?**
DynamoDB does not support changing a sort key with `UpdateItem` — the SK is part of the primary key. The atomic alternative is `TransactWriteItems(Delete, Put)`, which we use. Without the transaction, a crash between steps would either lose the record or leave duplicates.

**Why no condition on the `Put` after a delete?**
The `Delete + Put` is inside a transaction with the same `availabilityId`. If a concurrent writer created a new record at the new SK before our transaction committed, we'd want to fail — but the transaction already serializes the two operations atomically. Adding `attribute_not_exists` would require us to handle the rare collision-with-self case (deleting then re-putting the exact same record). The current code is correct, but a defensive `attribute_not_exists` could be added.

### Delete

Same lookup pattern as update — Query, find by `availabilityId`, then `del(current.getRecordId())`.

---

## 8. Soft Delete vs Hard Delete

`AvailabilityRecord` and `UnavailabilityRecord` carry a `status: 'active' | 'deleted'` field, but the current implementation **hard-deletes** with `DeleteItem`. The `status` field is only consulted via `ACTIVE_ONLY_FILTER` in queries — for new records it's always `'active'`.

Why hard-delete? Cleanup is cheap; we don't need an audit trail of deleted slots. The `status` column exists so a future "recoverable trash" feature can be added without a schema change, and so that the standard `ACTIVE_ONLY_FILTER` in `queryAll` works the same way it does for member/workspace records.

---

## 9. Unavailability Helpers

`UnavailabilityRecord.slotType ∈ {'meeting','deleted-occurrence'}`:

- `meeting` — explicit meeting blocking the slot. Carries `title`, `participantCount`, `acceptedCount` for the UI.
- `deleted-occurrence` — represents "skip this week's instance of an otherwise-recurring availability". Lets the SPA model exceptions to weekly availability without mutating the recurring record.

Reads (`getUnavailability`) return both types in the same array; the SPA discriminates by `slotType`.

`createUnavailability` and `deleteUnavailability` rely on the date+minute SK being deterministic from the input — there's no `unavailabilityId` to look up. Two slots with identical `(date, startMinute, endMinute)` are by design impossible (they'd collide on PK/SK).

---

## 10. Known Limitations & Trade-offs

1. **Update/Delete cost an extra Query.** `availabilityId` alone isn't enough to address the SK; the service queries the owner's full list and finds the record in JS. Acceptable at current scale.
2. **Heatmap query reads everyone's availability.** `getAllAvailability` is a full-partition Query bounded by users × workspaces. If this gets too large, options include adding an LSI keyed on `recurrence#date` or splitting into a per-owner fan-out + client merge.
3. **`pad4` only works up to 9999 minutes.** A day has 1440 minutes, so 4-digit padding is sufficient. Don't change `endMinute` to allow seconds without revisiting padding.
4. **No conflict detection between availability and unavailability.** Frontend handles overlap merging; backend stores them as independent records.
5. **No cross-tenant guards inside the service.** All access checks happen in `verifyWorkspaceAccess` at the entry of each method; the keys themselves carry `tenantId`, so a mis-scoped Query would simply return zero items in another tenant's partition.

---

## 11. Adding a New Availability Pattern (e.g. monthly)

To add a `monthly` recurrence:

1. Extend `recurrence` to `'WEEKLY' | 'ONCE' | 'MONTHLY'` everywhere (record, types, mapper).
2. Define the SK shape (e.g. `{ownerId}#MONTHLY#{dayOfMonth}#{availabilityId}`).
3. Add an `AvailabilityQueryId.monthly()` factory.
4. Update `getAuthorAvailability` and `getAllAvailability` to query the new partition slice or filter in-JS.
5. Update the SPA's `Availability` type and recurrence handling.

The store is shape-flexible; the painful part is keeping the SPA's heatmap merge logic in sync.
