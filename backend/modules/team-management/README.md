# Team Management Module

Workspace member operations: list, get, delete (soft), approve/reject pending, and update own profile.

## Service

```ts
interface ITeamService {
  getCurrentMember(request: GetCurrentMemberRequest): Promise<TeamMember>;
  updateMemberProfile(request: UpdateMemberProfileRequest): Promise<void>;
  listMembers(request: ListMembersRequest): Promise<TeamMember[]>;
  getMember(request: GetMemberRequest): Promise<TeamMember>;
  deleteMember(request: DeleteMemberRequest): Promise<void>;
  approveMember(request: ApproveMemberRequest): Promise<void>;
  rejectMember(request: RejectMemberRequest): Promise<void>;
}
```

## Handlers

| Handler | Method | Path | Auth | Service Call |
|---|---|---|---|---|
| `get-current-member.ts` | GET | `/api/workspaces/{wsId}/members/me` | Member | `getCurrentMember` |
| `update-member-profile.ts` | PATCH | `/api/workspaces/{wsId}/members/me` | Member | `updateMemberProfile` |
| `list-members.ts` | GET | `/api/workspaces/{wsId}/members` | Member | `listMembers` |
| `get-member.ts` | GET | `/api/workspaces/{wsId}/members/{id}` | Member | `getMember` |
| `delete-member.ts` | DELETE | `/api/workspaces/{wsId}/members/{id}` | **Admin** | `deleteMember` |
| `approve-member.ts` | POST | `/api/workspaces/{wsId}/members/{id}/approve` | **Admin** | `approveMember` |
| `reject-member.ts` | POST | `/api/workspaces/{wsId}/members/{id}/reject` | **Admin** | `rejectMember` |

## Records Touched

`WorkspaceMemberRecord` is the **source of truth** for workspace-specific member data. It carries denormalized profile fields (`displayName`, `avatarUrl`, `timezone`, `collaborationWindows`) so listing queries don't need a `BatchGetItem` on `UserProfileRecord`.

| Operation | Records | Method |
|---|---|---|
| `getCurrentMember` | `WorkspaceMemberRecord` | Get (via `verifyWorkspaceAccess` — same call also serves as access check) |
| `updateMemberProfile` | `WorkspaceMemberRecord` | Update (timezone and/or collaborationWindows) |
| `listMembers` | `WorkspaceMemberRecord` | Query (full partition with `ACTIVE_ONLY_FILTER`) |
| `getMember` | `WorkspaceMemberRecord` | Get + `verifyWorkspaceAccess` Get (P10 in SYSTEM-OF-RECORDS — minor double-read) |
| `deleteMember` | `WorkspaceMemberRecord` | TransactWrite update (status → `deleted`) |
| `approveMember` | `WorkspaceMemberRecord` | TransactWrite update (status: `pending` → `active`) |
| `rejectMember` | `WorkspaceMemberRecord` | TransactWrite update (status: `pending` → `deleted`) |

## State Machine for `WorkspaceMemberRecord.status`

```
       create (admin)             accept (no approval req)
                  ↘                    ↓
                   active ←──── active
                       ↑
       accept (req approval)
            ↓
        pending ──→ active   (approveMember)
            └────→ deleted   (rejectMember)
                          
                       ↑
        active ────→ deleted (deleteMember — admin)
```

- `pending` is only set by `acceptInvitation` when `requiresApproval: true` on the invitation.
- `active` is the only status the user sees as a "member"; all listing queries filter to active via `ACTIVE_ONLY_FILTER`.
- `deleted` is permanent (no undelete). The record stays in the table until a future cleanup job hard-deletes it (P15).

## Stream Effects (downstream of this module)

Every status transition triggers stream processors:

- `MembershipCounter` adjusts `WorkspaceRecord.memberCount` when a member's `active`-ness changes
- `MemberProfileSync` adjusts the user's `UserProfileRecord.availableWorkspaces` (adds on activate, removes on delete)

See [`infra/lib/stream-processors/README.md`](../../../infra/lib/stream-processors/README.md).

## Known Limitations

- **No profile fan-out across workspaces** (P1, P11, P20 in SYSTEM-OF-RECORDS): when a user updates their timezone in workspace A, workspaces B/C continue to show the old timezone. Resolution requires a fan-out stream processor on `UserProfileRecord` MODIFY.
- **`WorkspaceMemberUpdateBuilder` exists but isn't fully utilized** (P18). Only `updateMemberProfile` uses it; status transitions go through `buildStatusChangeItems` raw transactions.
- **Self-deletion is forbidden** in `deleteMember` (returns 403). Admins must invite another admin to demote/remove themselves.

## See Also

- [`docs/BACKEND-SYSTEM-DESIGN.md`](../../../docs/BACKEND-SYSTEM-DESIGN.md) § 5 (WorkspaceMemberRecord), § 6 (R4, R5, W5–W7), § 13 endpoints #9–#15
- [`backend/shared/transactions/membership.ts`](../../shared/transactions/membership.ts) — `buildStatusChangeItems`
- [`backend/shared/workspace-access.ts`](../../shared/workspace-access.ts) — `verifyWorkspaceAccess(tenantId, wsId, userId, requiredRole?)`
