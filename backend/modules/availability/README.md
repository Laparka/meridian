# Availability Module

Availability + unavailability per workspace member. Most complex SK encoding in the system (recurrence × day/date × ID).

## Service

```ts
interface IAvailabilityService {
  getAuthorAvailability(req): Promise<Availability[]>;       // ?type=author
  getMemberAvailability(req): Promise<Availability[]>;       // ?ownerId={id}
  getAllAvailability(req): Promise<Availability[]>;          // (no params; for client-side heatmap)
  createAvailability(req): Promise<Availability>;
  updateAvailability(req): Promise<Availability>;
  deleteAvailability(req): Promise<void>;
  getUnavailability(req): Promise<UnavailableSlot[]>;
  createUnavailability(req): Promise<UnavailableSlot>;
  deleteUnavailability(req): Promise<void>;
}
```

## Handlers (7 — one Lambda each)

`get-availability.ts` is a **3-in-1 dispatcher** that picks the right service method based on query params:
- `?type=author&weekStart=YYYY-MM-DD` → `getAuthorAvailability`
- `?ownerId={id}` → `getMemberAvailability`
- `?weekStart=YYYY-MM-DD` (no type/ownerId) → `getAllAvailability`

| Handler | Method | Path |
|---|---|---|
| `get-availability.ts` | GET | `/api/workspaces/{wsId}/availability` |
| `create-availability.ts` | POST | `/api/workspaces/{wsId}/availability` |
| `update-availability.ts` | PATCH | `/api/workspaces/{wsId}/availability/{id}` |
| `delete-availability.ts` | DELETE | `/api/workspaces/{wsId}/availability/{id}` |
| `get-unavailability.ts` | GET | `/api/workspaces/{wsId}/calendar/unavailability` |
| `create-unavailability.ts` | POST | `/api/workspaces/{wsId}/calendar/unavailability` |
| `delete-unavailability.ts` | POST | `/api/workspaces/{wsId}/calendar/unavailability/delete` |

`delete-unavailability` is `POST .../delete` (not `DELETE`) because the composite SK (date + start + end) is too long and structured for a clean URL parameter.

## Privacy Projection

The `Availability.type` field is **not stored** — it's computed at read time:
- `ownerId === requestingUserId` → `type: 'author'`, `label` and `color` included
- `ownerId !== requestingUserId` → `type: 'other'`, `label` and `color` stripped to `undefined`

`toAuthorAvailability()` and `toPublicAvailability()` are the two projection helpers.

## Key Encoding (the headline complexity)

`AvailabilityRecord`:
```
PK: {tenantId}#AvailabilityRecord#{workspaceId}
SK (weekly):  {ownerId}#WEEKLY#{day}#{availabilityId}     e.g.  user-001#WEEKLY#mon#abc-123
SK (once):    {ownerId}#ONCE#{date}#{availabilityId}      e.g.  user-001#ONCE#2026-04-14#abc-123
```

`AvailabilityQueryId` provides 4 query factories that all share the same PK but vary the SK condition:
- `weekly(t, ws, owner)` — `begins_with {owner}#WEEKLY#`
- `onceRange(t, ws, owner, startDate, endDate)` — `between {owner}#ONCE#{startDate}` and `{owner}#ONCE#{endDate}\xff`
- `byOwner(t, ws, owner)` — `begins_with {owner}#`
- `all(t, ws)` — `PK = ` only (full partition)

`UnavailabilityRecord`:
```
PK: {tenantId}#UnavailabilityRecord#{workspaceId}#{ownerId}
SK: {date}#{padStart(startMinute,4,'0')}#{padStart(endMinute,4,'0')}    e.g.  2026-04-14#0540#0690
```

Zero-padded minutes give correct lexicographic ordering for SK range queries.

## SK-Change Updates (delete + put)

DynamoDB cannot update PK/SK fields. If `updateAvailability` changes `recurrence` (weekly↔once) or `day`/`date`, the SK changes — the service performs a `TransactWriteItems` with a `Delete` on the old key and a `Put` on the new key. Otherwise (slot-only changes), it does a single `UpdateItem` on `record_data`.

To find the existing record without a full SK lookup, the service issues a `Query` with `begins_with {userId}#` (~5–10 items) and filters by `availabilityId` in code (R13 in the design doc; P6 documents this as a deliberate trade-off).

## Author/Author-Range vs All-Workspace

| Method | Read pattern | Result |
|---|---|---|
| `getAuthorAvailability(weekStart?)` | If `weekStart` provided: 2 parallel queries (weekly + once-range) and merge. Otherwise: 1 query (weekly only). | Author's effective availability for the week |
| `getMemberAvailability(ownerId)` | 1 query `begins_with {ownerId}#` | Specific member's availability with privacy stripped |
| `getAllAvailability(weekStart)` | 1 full-partition query, then filter to `WEEKLY` items + `ONCE` items in `[weekStart, weekStart+6]` | All members' raw availability for client-side heatmap |

The frontend's `buildHeatMap()` consumes `getAllAvailability` output — there's no server-side heatmap endpoint (dropped in Phase 4 — see [`docs/BACKEND-SYSTEM-DESIGN.md`](../../../docs/BACKEND-SYSTEM-DESIGN.md) decision log #24).

## See Also

- [`docs/MODULE-AVAILABILITY.md`](../../../docs/MODULE-AVAILABILITY.md) — full deep dive on SK encoding, edge cases, frontend wiring
- [`docs/BACKEND-SYSTEM-DESIGN.md`](../../../docs/BACKEND-SYSTEM-DESIGN.md) § 5 (AvailabilityRecord, UnavailabilityRecord), § 6 (R6–R10, R13), § 13 endpoints #16–#25
- [`backend/shared/records/availability/record-id.ts`](../../shared/records/availability/record-id.ts) — `AvailabilityRecordId`, `AvailabilityQueryId` factories
