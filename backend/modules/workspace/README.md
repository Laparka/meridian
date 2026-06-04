# Workspace Module

Workspace CRUD. Workspaces are tenant-scoped containers for members, availability, unavailability, and invitations.

## Service

```ts
interface IWorkspaceService {
  createWorkspace(request: CreateWorkspaceRequest): Promise<Workspace>;
  listWorkspaces(request: ListWorkspacesRequest, email: string): Promise<Workspace[]>;
  getWorkspace(request: GetWorkspaceRequest): Promise<Workspace>;
  deleteWorkspace(request: DeleteWorkspaceRequest): Promise<void>;
}
```

## Handlers

| Handler | Method | Path | Auth | Service Call |
|---|---|---|---|---|
| `create-workspace.ts` | POST | `/api/workspaces` | JWT (paid plan only — `FREE_PLAN_BLOCKLIST`) | `createWorkspace` |
| `list-workspaces.ts` | GET | `/api/workspaces` | JWT | `listWorkspaces` |
| `get-workspace.ts` | GET | `/api/workspaces/{wsId}` | JWT + workspace member | `getWorkspace` |
| `delete-workspace.ts` | DELETE | `/api/workspaces/{wsId}` | JWT + workspace **admin** | `deleteWorkspace` |

## Records Touched

| Record | Operation | When |
|---|---|---|
| `WorkspaceRecord` | Put (transactional) | `createWorkspace` |
| `WorkspaceMemberRecord` | Put (transactional, attribute_not_exists) | `createWorkspace` (creator → admin) |
| `UserProfileRecord` | Get | `createWorkspace` (read denormalized profile fields), `listWorkspaces` (read `availableWorkspaces`) |
| `WorkspaceRecord` | Get | `getWorkspace` |
| `WorkspaceRecord` | BatchGet | `listWorkspaces` (one per workspace in profile's `availableWorkspaces`) |
| `WorkspaceRecord` | Update (status → 'deleted') | `deleteWorkspace` (soft delete) |

## Key Flows

### Create Workspace (TransactWriteItems × 2)

1. Read caller's `UserProfileRecord` to populate denormalized fields on `WorkspaceMemberRecord` (displayName, avatarUrl, timezone, collaborationWindows).
2. Generate `workspaceId` (UUID), compute `slug` from name via `toSlug()`.
3. Atomic `TransactWriteItems`:
   - **Put** `WorkspaceRecord` with `attribute_not_exists(PK)` (prevents accidental overwrite)
   - **Put** `WorkspaceMemberRecord` for the creator with `role: 'admin'`, `status: 'active'`, populated profile fields
4. Return `Workspace` with `memberCount: 1` and `mode: 'prod'`.

The `MembershipCounter` stream processor will subsequently increment `WorkspaceRecord.memberCount` from 0 to 1, but the create path returns 1 immediately for UX.

### List Workspaces

Reads `UserProfileRecord.availableWorkspaces` (maintained by `MemberProfileSync` stream processor) for the workspace IDs the user belongs to, then `BatchGet`s the `WorkspaceRecord` items. The `memberCount` field on each record is the stream-maintained value — no per-workspace count query is performed.

If the profile's `availableWorkspaces` is empty (e.g. brand-new user), returns `[]`.

### Get Workspace

`verifyWorkspaceAccess(tenantId, wsId, userId)` first (returns 403 if not an active member). Then a single `GetItem` on `WorkspaceRecord` and returns it with `memberCount` from the record (stream-maintained, eventually consistent — sub-second lag in practice).

### Delete Workspace (soft)

Admin-only. Updates `WorkspaceRecord.status = 'deleted'`. Member records, availability records, and invitations are not cascaded — listing queries with `ACTIVE_ONLY_FILTER` will skip them, but they remain in the table. See [`docs/SYSTEM-OF-RECORDS.md`](../../../docs/SYSTEM-OF-RECORDS.md) P15 (no soft-delete cleanup).

## Edge Cases

- **Duplicate workspace name within tenant**: not enforced. Two workspaces with the same name (and therefore same slug) can coexist; clients should disambiguate by ID.
- **Deleted member in `availableWorkspaces`**: `listWorkspaces` filters out workspaces whose `WorkspaceRecord.status === 'deleted'` after the BatchGet.
- **Stale `availableWorkspaces`**: if the stream processor lags, a freshly-joined user may see a slightly older list. Tolerable for the Apr 2026 traffic profile.

## See Also

- [`docs/BACKEND-SYSTEM-DESIGN.md`](../../../docs/BACKEND-SYSTEM-DESIGN.md) § 5 (WorkspaceRecord, WorkspaceMemberRecord), § 6 (R2, R3, W3, W5)
- [`backend/shared/transactions/membership.ts`](../../shared/transactions/membership.ts) — `buildCreateMembershipItems`, `buildStatusChangeItems`
- [`backend/shared/workspace-access.ts`](../../shared/workspace-access.ts) — `verifyWorkspaceAccess()` reusable helper
