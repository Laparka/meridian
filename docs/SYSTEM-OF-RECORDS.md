# Meridian — System of Records Analysis

> **Purpose**: Comprehensive mapping of every API endpoint to its Lambda handler, the DynamoDB records it reads and writes, how derived data propagates, and identified problems.
>
> **Date**: 2026-04-26
>
> **Source**: Code analysis of `backend/`, `meridian/src/services/api/`, `infra/lib/`, and design documents.

---

## Table of Contents

1. [Record Catalog (System of Records)](#1-record-catalog-system-of-records)
2. [API-to-Lambda-to-Record Map](#2-api-to-lambda-to-record-map)
3. [Frontend API Calls](#3-frontend-api-calls)
4. [Derived Data Propagation](#4-derived-data-propagation)
5. [Identified Problems](#5-identified-problems)

---

## 1. Record Catalog (System of Records)

Every entity in the system is stored in a single DynamoDB table (`MeridianTable`). Each item has a `PK`, `SK`, `record_data` map containing business fields, and an optional `owner_id` (LSI sort key). The record type is embedded directly in the PK using the class name — there is no separate `record_type` attribute.

**Global records** (not tenant-scoped) have a PK that starts with the class name.
**Tenant-scoped records** have a PK that starts with `{tenantId}#` followed by the class name.

### 1.1 TenantRecord (Global)

| Property | Value |
|---|---|
| **PK** | `TenantRecord` |
| **SK** | `{tenantId}` |
| **Source of truth for** | Tenant identity, plan, status |

| Field | Type | Description |
|---|---|---|
| `name` | String | Tenant display name |
| `plan` | `'free' \| 'team' \| 'enterprise'` | Billing plan |
| `status` | `'active' \| 'deleted'` | Soft-delete |
| `createdAtUtc` | ISO String | |
| `updatedAtUtc` | ISO String | |

**Written by**: Tenant creation (CDK seed / future admin API)
**Read by**: Currently not directly read by any handler (tenant context comes from JWT)

> **Note on `tenant-public`**: This is a **virtual tenant concept**, not a deployable DynamoDB record. The `tenant-public` ID is hardcoded in the auth service as the default tenant for new users. No seed data or `TenantRecord` needs to exist in DynamoDB for it — the ID is used solely as the `tenantId` claim in JWTs and as a PK prefix for user data. A `TenantRecord` for `tenant-public` may optionally be seeded by CDK for consistency, but its absence does not affect functionality.

---

### 1.2 UserProfileRecord (Global, Cross-tenant)

| Property | Value |
|---|---|
| **PK** | `UserProfileRecord#{email_lowercase}` |
| **SK** | `{tenantId}#{userId}` |
| **owner_id** | `email_lowercase` (LSI sort key) |
| **Source of truth for** | User identity, profile, subscription, timezone, collaboration windows (cross-workspace) |

| Field | Type | Description |
|---|---|---|
| `displayName` | String | From Google profile |
| `avatarUrl` | String? | From Google profile |
| `timezone` | String | IANA timezone (user-configured) |
| `collaborationWindows` | `MinuteRange[]` | Preferred hours |
| `subscription` | Object | `{ plan, status, trialEndsAtUtc?, expiresAtUtc? }` |
| `availableWorkspaces` | `ProfileWorkspaceSummary[]` | Maintained by MemberProfileSync stream processor |
| `status` | `'active' \| 'deleted'` | Soft-delete |
| `createdAtUtc` | ISO String | |
| `updatedAtUtc` | ISO String | |

**Written by**:
- `POST /api/auth/google` → `authService.googleSignIn()` — creates on first login, updates displayName/avatarUrl on subsequent logins
- `POST /api/workspaces` → `workspaceService.createWorkspace()` — synchronous availableWorkspaces update
- MemberProfileSync stream processor — maintains `availableWorkspaces` on WorkspaceMemberRecord INSERT/MODIFY/REMOVE

**Read by**:
- `GET /api/auth/me` → `authService.getMe()` — returns full profile as `AuthMeResponse`
- `POST /api/auth/google` → `authService.googleSignIn()` — queries by email to find existing profiles
- `GET /api/workspaces` → `workspaceService.listWorkspaces()` — reads `availableWorkspaces` to get workspace list
- `POST /api/workspaces` → `workspaceService.createWorkspace()` — reads to populate fields on WorkspaceMemberRecord
- `POST /api/invitations/{code}/accept` → `invitationService.acceptInvitation()` — reads to populate fields on WorkspaceMemberRecord

---

### 1.3 WorkspaceRecord (Tenant-scoped)

*Renamed from WorkspaceMetaRecord.*

| Property | Value |
|---|---|
| **PK** | `{tenantId}#WorkspaceRecord` |
| **SK** | `{workspaceId}` |
| **Source of truth for** | Workspace identity, name, slug, description |

| Field | Type | Description |
|---|---|---|
| `slug` | String | URL-safe name |
| `name` | String | Display name |
| `description` | String? | |
| `memberCount` | Number | Maintained by MembershipCounter stream processor |
| `status` | `'active' \| 'deleted'` | Soft-delete |
| `createdAtUtc` | ISO String | |
| `updatedAtUtc` | ISO String | |

**Written by**:
- `POST /api/workspaces` → workspace creation (TransactWriteItems)
- `DELETE /api/workspaces/{wsId}` → soft-delete (UpdateItem, status → deleted)
- MembershipCounter stream processor → atomic ADD/subtract on `memberCount` when active member changes

**Read by**:
- `GET /api/workspaces` → `listWorkspaces()` reads `UserProfileRecord.availableWorkspaces` directly (no per-workspace fetch); `memberCount` is **not** included in the list response
- `GET /api/workspaces/{wsId}` → direct GetItem; `memberCount` returned from `WorkspaceRecord.memberCount` (Stream-maintained)
- `GET /api/invitations/{code}` → `getInvitationInfo()` reads workspace name for display
- `POST /api/invitations/{code}/accept` → `acceptInvitation()` reads workspace name/slug for response

---

### 1.4 WorkspaceMemberRecord (Tenant-scoped — SOURCE OF TRUTH for workspace member data)

| Property | Value |
|---|---|
| **PK** | `{tenantId}#WorkspaceMemberRecord#{workspaceId}` |
| **SK** | `{userId}` |
| **Source of truth for** | Workspace membership + workspace-specific member data |

| Field | Type | Description |
|---|---|---|
| `email` | String | Member's email address |
| `role` | `'admin' \| 'member'` | Workspace role |
| `status` | `'active' \| 'pending' \| 'deleted'` | |
| `joinedAtUtc` | String? | |
| `joinedVia` | String? | Invitation ID |
| `source` | `'imported'?` | From .meridian import |
| `displayName` | String | Workspace-specific profile data |
| `avatarUrl` | String? | Workspace-specific profile data |
| `timezone` | String | Workspace-specific profile data |
| `collaborationWindows` | `MinuteRange[]` | Workspace-specific profile data |

**Written by**:
- `POST /api/workspaces` → workspace creation (TransactWrite, creator as admin)
- `POST /api/invitations/{code}/accept` → new member joins (TransactWrite)
- `PATCH /api/workspaces/{wsId}/members/me` → `updateMemberProfile()` — updates profile fields directly on WorkspaceMemberRecord

**Updated by** (status changes):
- `DELETE /api/workspaces/{wsId}/members/{id}` → status → deleted
- `POST /api/workspaces/{wsId}/members/{id}/approve` → status → active
- `POST /api/workspaces/{wsId}/members/{id}/reject` → status → deleted

**Read by**:
- `GET /api/workspaces/{wsId}/members` → `listMembers()` — Query all members
- `GET /api/workspaces/{wsId}/members/{id}` → `getMember()` — direct GetItem
- `GET /api/workspaces/{wsId}/members/me` → `getCurrentMember()` — reads WorkspaceMemberRecord only (via `verifyWorkspaceAccess`)
- Every workspace-scoped endpoint → `verifyWorkspaceAccess()` reads this to confirm active membership
- `GET /api/invitations/{code}` → reads inviter's member record for `inviterName`

**Stream triggers**:
- MemberProfileSync Lambda → maintains `UserProfileRecord.availableWorkspaces` on INSERT/MODIFY/REMOVE
- MembershipCounter Lambda → maintains `WorkspaceRecord.memberCount` via atomic ADD on active member changes

---

### 1.5 AvailabilityRecord (Tenant-scoped)

| Property | Value |
|---|---|
| **PK** | `{tenantId}#AvailabilityRecord#{workspaceId}` |
| **SK (weekly)** | `{ownerId}#WEEKLY#{day}#{availabilityId}` |
| **SK (once)** | `{ownerId}#ONCE#{date}#{availabilityId}` |
| **Source of truth for** | User availability time blocks |

| Field | Type | Description |
|---|---|---|
| `startMinute` | Number | Slot start |
| `endMinute` | Number | Slot end |
| `timezone` | String | IANA tz the slot was created in |
| `label` | String? | Private (author-only) |
| `color` | String? | Private (author-only) |
| `status` | `'active' \| 'deleted'` | Soft-delete |
| `createdAtUtc` | ISO String | |
| `updatedAtUtc` | ISO String | |

**Not stored**: `type` (`'author'` | `'other'`), `workspaceId`, `ownerId` — derived at read time.

**Written by**:
- `POST /api/workspaces/{wsId}/availability` → `createAvailability()` — PutItem
- `PATCH /api/workspaces/{wsId}/availability/{id}` → `updateAvailability()` — UpdateItem (or TransactWrite delete+put if SK changes)
- `DELETE /api/workspaces/{wsId}/availability/{id}` → `deleteAvailability()` — DeleteItem

**Read by**:
- `GET /api/workspaces/{wsId}/availability?type=author&weekStart=` → two queries: weekly + once-range for the week
- `GET /api/workspaces/{wsId}/availability?ownerId={id}` → Query by owner prefix
- `GET /api/workspaces/{wsId}/availability` (no params) → full partition query (all members, for client-side heatmap)

---

### 1.6 UnavailabilityRecord (Tenant-scoped)

| Property | Value |
|---|---|
| **PK** | `{tenantId}#UnavailabilityRecord#{workspaceId}#{ownerId}` |
| **SK** | `{date}#{padStart(startMinute,4)}#{padStart(endMinute,4)}` |
| **Source of truth for** | Meetings and deleted-occurrences |

| Field | Type | Description |
|---|---|---|
| `slotType` | `'meeting' \| 'deleted-occurrence'` | Discriminator |
| `title` | String? | Meeting title |
| `participantCount` | Number? | |
| `acceptedCount` | Number? | |
| `status` | `'active' \| 'deleted'` | Soft-delete |

**Written by**:
- `POST /api/workspaces/{wsId}/calendar/unavailability` → PutItem
- `POST /api/workspaces/{wsId}/calendar/unavailability/delete` → DeleteItem

**Read by**:
- `GET /api/workspaces/{wsId}/calendar/unavailability?weekStart=` → date-range Query

---

### 1.7 InvitationRecord (Tenant-scoped)

| Property | Value |
|---|---|
| **PK** | `{tenantId}#InvitationRecord#{workspaceId}` |
| **SK** | `{invitationId}` |
| **Source of truth for** | Workspace invitations |

| Field | Type | Description |
|---|---|---|
| `code` | String | Full base64-encoded invite code |
| `email` | String? | Target email (null = public) |
| `status` | `'active' \| 'accepted' \| 'revoked' \| 'expired'` | |
| `description` | String? | |
| `expiresAtUtc` | String? | |
| `maxUses` | Number? | Public invitation cap |
| `useCount` | Number | Current usage |
| `requiresApproval` | Boolean | |
| `createdBy` | String | Creator userId |
| `createdAtUtc` | ISO String | |
| `acceptedBy` | String? | |
| `acceptedAtUtc` | String? | |

**Written by**:
- `POST /api/workspaces/{wsId}/invitations/member` → PutItem (email invitation)
- `POST /api/workspaces/{wsId}/invitations/public` → PutItem (public invitation)
- `DELETE /api/workspaces/{wsId}/invitations/{id}` → UpdateItem (status → revoked)
- `POST /api/invitations/{code}/accept` → UpdateItem within TransactWriteItems (useCount++, acceptedBy, status)

**Read by**:
- `GET /api/workspaces/{wsId}/invitations` → Query all invitations in workspace
- `GET /api/invitations/{code}` → decode code → direct GetItem
- `POST /api/invitations/{code}/accept` → decode code → GetItem for validation

---

## 2. API-to-Lambda-to-Record Map

### 2.1 Auth Module

| # | Route | Handler | Records Read | Records Written | DynamoDB Operations |
|---|---|---|---|---|---|
| 1 | `POST /api/auth/google` | `google-sign-in.ts` | UserProfileRecord (Query by email) | UserProfileRecord (Put or Update) | Query (email lookup), PutItem or UpdateItem |
| 2 | `GET /api/auth/me` | `get-me.ts` | UserProfileRecord (GetItem) | — | GetItem |
| 3 | `POST /api/auth/logout` | `logout.ts` | — | — | None (clears cookie) |

**Google Sign-In flow**:
1. Exchange authorization code with Google → get ID token
2. Verify ID token against Google JWKS
3. Query `PK=UserProfileRecord#{email}` for existing profiles
4. If none → create new `UserProfileRecord` in `tenant-public` with `crypto.randomUUID()` userId
5. If exists → optionally update displayName/avatarUrl if changed
6. Sign Meridian JWT with `{ sub: userId, tid: tenantId, email, plan }`
7. Return `{ user: AuthMeResponse }` + set httpOnly cookie

---

### 2.2 Workspace Module

| # | Route | Handler | Records Read | Records Written | DynamoDB Operations |
|---|---|---|---|---|---|
| 4 | `GET /api/workspaces` | `list-workspaces.ts` | UserProfileRecord (GetItem for availableWorkspaces) | — | GetItem |
| 5 | `POST /api/workspaces` | `create-workspace.ts` | UserProfileRecord (GetItem) | WorkspaceRecord + WorkspaceMemberRecord (+ slug guard) | TransactWriteItems (3 items) |
| 6 | `GET /api/workspaces/{wsId}` | `get-workspace.ts` | WorkspaceRecord (GetItem) | — | GetItem (+ Query × 2 fallback when reading via slug) |
| 7 | `DELETE /api/workspaces/{wsId}` | `delete-workspace.ts` | WorkspaceMemberRecord (via verifyWorkspaceAccess) | WorkspaceRecord | GetItem (access) + UpdateItem |

**listWorkspaces flow**:
1. GetItem `UserProfileRecord` → read `availableWorkspaces` array
2. Return summaries directly from `availableWorkspaces` (id/name/slug/role/status). **No per-workspace GetItem.** **`memberCount` is intentionally omitted from this response** — see [Issue P5b](#p5b-listworkspaces-no-longer-returns-membercount-low) below; if the SPA needs it, it must call `GET /api/workspaces/{wsId}` per workspace.

**getWorkspace flow**:
1. GetItem `WorkspaceRecord` (or fallback Query by slug if route param is not a UUID)
2. Return record including `memberCount` directly from `record_data.memberCount` (maintained by `MembershipCounter` stream processor — see [Section 3.2](#32-derived-data-propagation))

**Create Workspace transaction** (3 items, via `shared/transactions/membership.ts`):
1. Put `WorkspaceRecord` — workspace metadata, `memberCount` initialized to `1`
2. Put `WorkspaceMemberRecord` — creator as admin with profile data from UserProfileRecord
3. Put slug-guard record — `ConditionExpression: attribute_not_exists(PK)` enforces per-tenant slug uniqueness

---

### 2.3 Team Management Module

| # | Route | Handler | Records Read | Records Written | DynamoDB Operations |
|---|---|---|---|---|---|
| 8 | `GET /api/workspaces/{wsId}/members/me` | `get-current-member.ts` | WorkspaceMemberRecord (via verifyAccess) | — | GetItem |
| 9 | `PATCH /api/workspaces/{wsId}/members/me` | `update-member-profile.ts` | WorkspaceMemberRecord (via verifyAccess) | WorkspaceMemberRecord (UpdateItem) | GetItem + UpdateItem |
| 10 | `GET /api/workspaces/{wsId}/members` | `list-members.ts` | WorkspaceMemberRecord (Query) | — | Query |
| 11 | `GET /api/workspaces/{wsId}/members/{id}` | `get-member.ts` | WorkspaceMemberRecord (GetItem) | — | GetItem × 2 |
| 12 | `DELETE /api/workspaces/{wsId}/members/{id}` | `delete-member.ts` | WorkspaceMemberRecord (GetItem × 2) | WorkspaceMemberRecord (status→deleted) | GetItem × 2 + UpdateItem |
| 13 | `POST /api/workspaces/{wsId}/members/{id}/approve` | `approve-member.ts` | WorkspaceMemberRecord (GetItem × 2) | WorkspaceMemberRecord (status→active) | GetItem × 2 + UpdateItem |
| 14 | `POST /api/workspaces/{wsId}/members/{id}/reject` | `reject-member.ts` | WorkspaceMemberRecord (GetItem × 2) | WorkspaceMemberRecord (status→deleted) | GetItem × 2 + UpdateItem |

---

### 2.4 Availability Module

| # | Route | Handler | Records Read | Records Written | DynamoDB Operations |
|---|---|---|---|---|---|
| 15 | `GET .../availability?type=author&weekStart=` | `get-availability.ts` | AvailabilityRecord (2 Queries: weekly + once-range) | — | Query × 2 |
| 16 | `GET .../availability?ownerId={id}` | `get-availability.ts` | AvailabilityRecord (Query by owner) | — | Query |
| 17 | `GET .../availability` (no params) | `get-availability.ts` | AvailabilityRecord (full partition Query) | — | Query |
| 18 | `POST .../availability` | `create-availability.ts` | WorkspaceMemberRecord (verifyAccess) | AvailabilityRecord | GetItem + PutItem |
| 19 | `PATCH .../availability/{id}` | `update-availability.ts` | AvailabilityRecord (Query by owner to find by ID) | AvailabilityRecord | GetItem + Query + UpdateItem (or TransactWrite delete+put if SK changes) |
| 20 | `DELETE .../availability/{id}` | `delete-availability.ts` | AvailabilityRecord (Query by owner to find by ID) | AvailabilityRecord (DeleteItem) | GetItem + Query + DeleteItem |
| 21 | `GET .../calendar/unavailability?weekStart=` | `get-unavailability.ts` | UnavailabilityRecord (date-range Query) | — | GetItem + Query |
| 22 | `POST .../calendar/unavailability` | `create-unavailability.ts` | WorkspaceMemberRecord (verifyAccess) | UnavailabilityRecord | GetItem + PutItem |
| 23 | `POST .../calendar/unavailability/delete` | `delete-unavailability.ts` | WorkspaceMemberRecord (verifyAccess) | UnavailabilityRecord (DeleteItem) | GetItem + DeleteItem |

**Note**: All workspace-scoped availability endpoints include a `verifyWorkspaceAccess()` call which reads `WorkspaceMemberRecord` to confirm active membership.

---

### 2.5 Invitation Module

| # | Route | Handler | Records Read | Records Written | DynamoDB Operations |
|---|---|---|---|---|---|
| 24 | `POST .../invitations/member` | `create-member-invitation.ts` | WorkspaceMemberRecord (verifyAccess, admin) | InvitationRecord | GetItem + PutItem |
| 25 | `POST .../invitations/public` | `create-public-invitation.ts` | WorkspaceMemberRecord (verifyAccess, admin) | InvitationRecord | GetItem + PutItem |
| 26 | `GET .../invitations` | `list-invitations.ts` | WorkspaceMemberRecord (verifyAccess, admin), InvitationRecord (Query) | — | GetItem + Query |
| 27 | `DELETE .../invitations/{id}` | `revoke-invitation.ts` | WorkspaceMemberRecord (verifyAccess, admin), InvitationRecord (GetItem) | InvitationRecord (status→revoked) | GetItem × 2 + UpdateItem |
| 28 | `GET /api/invitations/{code}` | `get-invitation-info.ts` | InvitationRecord, WorkspaceRecord, WorkspaceMemberRecord (inviter) | — | GetItem × 3 (unauthenticated) |
| 29 | `POST /api/invitations/{code}/accept` | `accept-invitation.ts` | InvitationRecord, WorkspaceMemberRecord (existing check), WorkspaceRecord, UserProfileRecord | InvitationRecord (update) + WorkspaceMemberRecord (put) | GetItem × 4 + TransactWriteItems (2 items) |
| 30 | `POST /api/invitations/{code}/decline` | `decline-invitation.ts` | — | — | None (no-op by design) |

**Accept Invitation transaction** (2 items):
1. Update `InvitationRecord` — increment useCount, set acceptedBy/acceptedAtUtc, optionally set status='accepted' (email invitations)
2. Put `WorkspaceMemberRecord` — create new membership with profile data from UserProfileRecord (with `attribute_not_exists(PK)` condition to prevent duplicates)

---

## 3. Frontend API Calls

### 3.1 RestCalendarApi (workspace-scoped, prefix: `/api/workspaces/${wsId}`)

| Method | HTTP Call | When Called |
|---|---|---|
| `getAuthorAvailability(weekStart?)` | `GET /api/workspaces/{wsId}/availability?type=author&weekStart={date}` | `useAuthorAvailability` on mount + week change |
| `getHeatMap(weekStart?, viewerTz?)` | `GET /api/workspaces/{wsId}/availability` (no params) → client-side `buildHeatMap()` | `useHeatMap` on mount + week change |
| `getMemberAvailability(memberId)` | `GET /api/workspaces/{wsId}/availability?ownerId={id}` | `useMemberAvailability` per selected member |
| `createAvailability(request)` | `POST /api/workspaces/{wsId}/availability` | Drag-create on grid |
| `updateAvailability(id, patch)` | `PATCH /api/workspaces/{wsId}/availability/{id}` | Move/resize/edit slot |
| `deleteAvailability(id)` | `DELETE /api/workspaces/{wsId}/availability/{id}` | Delete slot |
| `getUnavailability(weekStart)` | `GET /api/workspaces/{wsId}/calendar/unavailability?weekStart={date}` | `useUnavailability` on mount + week change |
| `createUnavailability(slot)` | `POST /api/workspaces/{wsId}/calendar/unavailability` | Schedule meeting / delete occurrence |
| `deleteUnavailability(slot)` | `POST /api/workspaces/{wsId}/calendar/unavailability/delete` | Delete meeting |
| `onAvailabilityChanged(cb)` | Polling (5s interval) — re-calls `getAuthorAvailability` | Background sync |

### 3.2 RestMemberApi (workspace-scoped, prefix: `/api/workspaces/${wsId}`)

| Method | HTTP Call | When Called |
|---|---|---|
| `getCurrentUser()` | `GET /api/workspaces/{wsId}/members/me` | `WorkspaceContext` initialization |
| `getMembers()` | `GET /api/workspaces/{wsId}/members` | `ParticipantPanel`, `TeamPage` |
| `getMemberById(id)` | `GET /api/workspaces/{wsId}/members/{id}` | Member detail lookups |
| `deleteMember(id)` | `DELETE /api/workspaces/{wsId}/members/{id}` | Admin removes member |
| `approveMember(id)` | `POST /api/workspaces/{wsId}/members/{id}/approve` | Admin approves pending |
| `rejectMember(id)` | `POST /api/workspaces/{wsId}/members/{id}/reject` | Admin rejects pending |
| `updateTimezone(tz)` | `PATCH /api/workspaces/{wsId}/members/me` with `{ timezone }` | Settings page |
| `updateCollaborationWindows(windows)` | `PATCH /api/workspaces/{wsId}/members/me` with `{ collaborationWindows }` | Team page collaboration badge |

### 3.3 RestWorkspaceApi

| Method | HTTP Call | When Called |
|---|---|---|
| `getWorkspaces()` | `GET /api/workspaces` | `AuthGate` workspace resolution |
| `getWorkspaceById(id)` | `GET /api/workspaces/{id}` | `WorkspaceContext` initialization |
| `createWorkspace(name, description?)` | `POST /api/workspaces` with `{ name, description }` | `CreateWorkspacePage` |
| `deleteWorkspace(id)` | `DELETE /api/workspaces/{id}` | Workspace settings (admin) |

### 3.4 RestInviteApi (workspace-scoped, prefix: `/api/workspaces/${wsId}`)

| Method | HTTP Call | When Called |
|---|---|---|
| `createMemberInvitation(request)` | `POST /api/workspaces/{wsId}/invitations/member` | Admin creates email invite |
| `createPublicInvitation(request)` | `POST /api/workspaces/{wsId}/invitations/public` | Admin creates public invite |
| `getInvitations()` | `GET /api/workspaces/{wsId}/invitations` | Admin team page |
| `revokeInvitation(id)` | `DELETE /api/workspaces/{wsId}/invitations/{id}` | Admin revokes invite |
| `getInvitationByCode(code)` | `GET /api/invitations/{code}` | Invitation landing page |
| `acceptInvitation(code, acceptor)` | `POST /api/invitations/{code}/accept` | User accepts invite |
| `declineInvitation(code)` | `POST /api/invitations/{code}/decline` | User declines invite |

### 3.5 Standalone Functions (outside WorkspaceProvider)

| Function | HTTP Call | When Called |
|---|---|---|
| `fetchWorkspaceInvitationInfo(code, mode)` | `GET /api/invitations/{code}` | `InvitationPage` on mount |
| `acceptInvitationPublic(code, mode, user)` | `POST /api/invitations/{code}/accept` | `InvitationPage` accept button |
| `declineInvitationPublic(code, mode)` | `POST /api/invitations/{code}/decline` | `InvitationPage` decline button |

### 3.6 Auth (direct calls in AuthContext/AuthCallbackPage)

| Function | HTTP Call | When Called |
|---|---|---|
| `POST /api/auth/google` | `{ code, redirectUri, timezone }` | `AuthCallbackPage` after Google redirect (prod mode) |
| `GET /api/auth/me` | Cookie-authenticated | `AuthProvider` on mount (prod mode session restore) |
| `POST /api/auth/logout` | — | `AuthContext.logout()` (prod mode) |

---

## 4. Derived Data Propagation

### 4.1 Record Relationships

```
WorkspaceMemberRecord (SOURCE OF TRUTH for workspace member data)
  ├── email, role, status, displayName, avatarUrl, timezone, collaborationWindows
  │
  ├──→ UserProfileRecord.availableWorkspaces (via MemberProfileSync Stream Lambda)
  │     ✅ IMPLEMENTED — maintains workspace list on INSERT/MODIFY/REMOVE
  │
  └──→ WorkspaceRecord.memberCount (via MembershipCounter Stream Lambda)
        ✅ IMPLEMENTED — atomic ADD/subtract on active member changes

UserProfileRecord (SOURCE OF TRUTH for cross-workspace identity)
  ├── displayName, avatarUrl, timezone, collaborationWindows, subscription
  │
  └──→ WorkspaceMemberRecord (profile fan-out)
        ⚠ NOT YET IMPLEMENTED — when user updates profile globally,
        WorkspaceMemberRecords across workspaces are NOT yet updated

InvitationRecord (SOURCE OF TRUTH)
  ├── useCount, status
  │
  └──→ Updated atomically during accept via TransactWriteItems
```

### 4.2 Propagation Matrix

| Source Change | Expected Propagation | Current Status |
|---|---|---|
| WorkspaceMember created (INSERT) | → UserProfile.availableWorkspaces | **✅ IMPLEMENTED** (MemberProfileSync) |
| WorkspaceMember status changes (MODIFY) | → UserProfile.availableWorkspaces (update or remove) | **✅ IMPLEMENTED** (MemberProfileSync) |
| WorkspaceMember removed (REMOVE) | → UserProfile.availableWorkspaces (remove) | **✅ IMPLEMENTED** (MemberProfileSync) |
| WorkspaceMember INSERT with status=active | → WorkspaceRecord.memberCount (+1) | **✅ IMPLEMENTED** (MembershipCounter) |
| WorkspaceMember status change active↔other | → WorkspaceRecord.memberCount (±1) | **✅ IMPLEMENTED** (MembershipCounter) |
| UserProfile.displayName changes | → All WorkspaceMemberRecords for this user | **NOT IMPLEMENTED** (P1/P11) |
| UserProfile.avatarUrl changes | → All WorkspaceMemberRecords for this user | **NOT IMPLEMENTED** (P1/P11) |
| UserProfile.timezone changes | → All WorkspaceMemberRecords for this user | **NOT IMPLEMENTED** (P1/P11) |
| UserProfile.collaborationWindows changes | → All WorkspaceMemberRecords for this user | **NOT IMPLEMENTED** (P1/P11) |

### 4.3 Read Path Notes

| Scenario | Current Behavior |
|---|---|
| `listMembers` shows profile data | Reads directly from WorkspaceMemberRecord (source of truth for workspace-specific data) |
| `getCurrentMember` | Reads WorkspaceMemberRecord only (no UserProfileRecord read needed) |
| `listWorkspaces` gets workspace list | Reads `UserProfileRecord.availableWorkspaces` only — single GetItem, no per-workspace fetch (no `memberCount` in response, see P5b) |
| `getWorkspace` needs memberCount | Reads `WorkspaceRecord.memberCount` directly (Stream-maintained by `MembershipCounter`) |

---

## 5. Identified Problems

### P1: Stale Denormalized Profile Data on WorkspaceMemberRecord (CRITICAL)

**Symptom**: When a user changes their timezone, display name, avatar, or collaboration windows via `PATCH /api/workspaces/{wsId}/members/me`, the change is written to `WorkspaceMemberRecord` in that specific workspace only. All `WorkspaceMemberRecord` items in other workspaces retain the old values.

**Impact**:
- If a user is a member of workspaces A, B, and C, and updates their timezone in workspace A, workspaces B and C show the old timezone
- Team page in other workspaces shows outdated member information
- Heatmap timezone conversion uses stale timezone data for cross-workspace members

**Root cause**: `updateMemberProfile()` updates `WorkspaceMemberRecord` for the current workspace but does not fan out to `WorkspaceMemberRecord` items in other workspaces. A DDB Streams profile fan-out processor is not yet built.

**Workaround**: None — the user must manually update their profile in each workspace.

**Resolution**: Build DDB Streams processor that on `WorkspaceMemberRecord` MODIFY (profile fields changed) → queries user's memberships → batch-updates all other `WorkspaceMemberRecord` items.

---

### ~~P2: `availableWorkspaces` Not Maintained on UserProfileRecord~~ (RESOLVED)

**Resolution**: MemberProfileSync stream processor now maintains `UserProfileRecord.availableWorkspaces` on WorkspaceMemberRecord INSERT/MODIFY/REMOVE.

---

### ~~P3: Stale Workspace Name/Slug on UserMembershipRecord~~ (RESOLVED)

**Resolution**: `UserMembershipRecord` has been deleted entirely. No more denormalized workspace name/slug to go stale.

---

### P4: `tenant-public` Has No Backing `TenantRecord` (BY DESIGN — virtual tenant)

**Symptom**: The `googleSignIn()` service uses a hardcoded `DEFAULT_TENANT_ID = 'tenant-public'` but never verifies or creates a `TenantRecord` for it.

**Current behavior**:
- `tenant-public` is a **virtual tenant**: the JWT `tenantId` claim and the PK prefix for cross-tenant data, with no backing `TenantRecord` required.
- `CDK PlatformStack` does **not** seed any `TenantRecord` — earlier docs claiming a CDK seed exists were aspirational. `bin/infra.ts` does not provision tenants.
- All workspace-scoped flows operate on `WorkspaceRecord` / `WorkspaceMemberRecord` / etc.; none read `TenantRecord` for authorization, so its absence is not observable.

**Reclassification**: Now treated as **BY DESIGN** for the current single-tenant phase. The `TenantRecord` schema is reserved for the eventual multi-tenant rollout but not used today.

**Resolution (deferred)**: When real multi-tenancy is required, add a tenant-resolver step in the auth flow (`email/domain → tenantId`) and a `POST /api/tenants` endpoint that writes `TenantRecord`. Tracked outside the current backlog.

---

### P5b: `listWorkspaces` No Longer Returns `memberCount` (LOW — by design)

**Symptom**: The `GET /api/workspaces` response is built from `UserProfileRecord.availableWorkspaces` summaries, which contain `id/name/slug/role/status` but **not** `memberCount`. The previous implementation that fetched `memberCount` per workspace was removed when N+1 was eliminated.

**Impact**: Workspace cards in the frontend list view cannot show a member count without an additional `GET /api/workspaces/{wsId}` per card.

**Current behavior**: Intentional — the design trades that one extra field for a single-GetItem list endpoint. `getWorkspace()` still returns `memberCount` from the Stream-maintained `WorkspaceRecord.memberCount` for detail views.

**Resolution options** (when needed):
- (a) Add `memberCount` to each `availableWorkspaces` summary, maintained by `MembershipCounter` (requires fan-out write to all `UserProfileRecord` items whose `availableWorkspaces` references the workspace).
- (b) Keep the current contract; have the SPA fetch detail per card lazily.
- (c) Revert to per-workspace GetItem in `listWorkspaces` (regresses the P5 gain).

---

### ~~P5: `listWorkspaces` Has N+1 Query Pattern~~ (RESOLVED)

**Resolution**: `listWorkspaces` now reads `UserProfileRecord.availableWorkspaces` (a single GetItem) and returns its summaries directly. There is no longer any per-workspace GetItem or member-count Query. See [P5b](#p5b-listworkspaces-no-longer-returns-membercount-low--by-design) for the trade-off this introduced (no `memberCount` in the list response).

---

### P6: Availability Update/Delete Requires Full Owner Query (MEDIUM)

**Symptom**: `updateAvailability()` and `deleteAvailability()` cannot do a direct GetItem because they don't know the full SK (which includes recurrence, day/date). They must query all of the owner's availability and filter for the matching `availabilityId`.

**Impact**:
- Each update/delete reads ~5-10 items to find the target
- Extra read capacity consumed
- Slightly higher latency for mutations

**Root cause**: The availability SK encodes `recurrence` and `day/date` which aren't in the URL path. The handler only has `workspaceId` and `availabilityId`.

**Mitigation**: Query is cheap (~5-10 items). Not a performance problem at current scale.

**Resolution**: Accept as a design trade-off. The SK design optimizes reads (weekly vs once partitioning, date-range queries) at the cost of slightly more expensive single-item lookups.

---

### P7: `googleSignIn` Does Not Create Workspace/Membership for New Users (BY DESIGN)

**Symptom**: When a new user signs in for the first time, `googleSignIn()` only creates a `UserProfileRecord`. It does not create any workspace or membership.

**Impact**:
- New user sees empty workspace list
- User must manually create a workspace via `POST /api/workspaces`
- The frontend handles this gracefully (redirects to `/create-workspace`)

**Assessment**: This is intentional — the auth flow is minimal, and workspace creation is a separate user action.

---

### P8: Email Case Sensitivity in Invitation Matching (LOW)

**Symptom**: `createMemberInvitation()` lowercases the email: `request.email.toLowerCase()`. The `UserProfileRecord` PK also uses lowercase email. However, HMAC verification and email matching on accept are not explicitly tested for case sensitivity.

**Impact**: Should be a non-issue since both sides lowercase, but edge cases could occur if a user's Google email case differs from the invitation email case.

**Mitigation**: Both auth and invitation flows normalize to lowercase. Low risk.

---

### P9: No Workspace Rename Endpoint (LOW)

**Symptom**: There is no `PATCH /api/workspaces/{wsId}` endpoint. Once a workspace is created, its name and description cannot be changed.

**Impact**: Users cannot rename workspaces or update descriptions.

**Resolution**: Add `PATCH /api/workspaces/{wsId}` handler that updates `WorkspaceRecord.name`, `description`, and optionally regenerates `slug`.

---

### P10: `verifyWorkspaceAccess` Is Called on Every Workspace-Scoped Request (LOW)

**Symptom**: Every workspace-scoped handler calls `verifyWorkspaceAccess()` which does a GetItem on `WorkspaceMemberRecord`. This is correct for security but adds 1 GetItem (0.5 RCU) per request.

**Impact**: Correct behavior, not a bug. But for high-frequency operations (availability updates during drag), this adds latency.

**Mitigation**: DynamoDB GetItem is fast (~5ms). Lambda warm-start mitigates further. Could cache membership in Lambda memory for the duration of a request batch, but complexity not warranted for v1.

---

### P11: `updateMemberProfile` Writes to WorkspaceMemberRecord but Other Workspaces Show Stale Data (CRITICAL — same as P1)

This is a re-statement of P1 from the frontend perspective:

**Frontend call chain**: Settings → `updateTimezone(tz)` → `PATCH /members/me` → backend updates `WorkspaceMemberRecord.timezone` in current workspace

**What other workspaces see**: `GET /members` in workspace B → reads `WorkspaceMemberRecord` → returns **old** timezone

**What the current workspace sees**: `GET /members` in workspace A → reads `WorkspaceMemberRecord` → returns **fresh** timezone (just updated)

This asymmetry means the user's profile is correct in the workspace where they made the change, but all other workspaces show the old values.

---

### P12: Heatmap Bandwidth at Scale (FUTURE)

**Symptom**: `GET /api/workspaces/{wsId}/availability` (no params) returns ALL members' availability records for the entire workspace — all recurrences, all dates.

**Impact**: For a workspace with 50 members × ~5 entries each = ~250 items. Manageable. For 200 members = ~1000 items. Response size could reach 100-200KB.

**Resolution**: When team size exceeds ~100, consider server-side heatmap computation or pagination by owner.

---

### P13: No Refresh Token Flow (MEDIUM)

**Symptom**: JWT expires after 1 hour. No refresh token endpoint exists.

**Impact**: Users must re-authenticate every hour. Bad UX for long sessions.

**Resolution**: Add `POST /api/auth/refresh` endpoint with refresh token rotation.

---

### P14: Meeting Participants Are Not Validated Against Workspace Members (LOW)

**Symptom**: When creating an `UnavailabilityRecord` with `slotType: 'meeting'`, the `participantCount` and `acceptedCount` fields are accepted without validation. The backend does not verify that participants are workspace members.

**Impact**: Meeting metadata is purely informational — it doesn't create any records for participants. The `participantCount` is just a number stored on the unavailability record.

**Assessment**: By design — meetings in Meridian are visual overlays, not a full meeting management system. Participant counts are author-provided metadata.

---

### P15: No Soft-Delete Cleanup (LOW)

**Symptom**: Soft-deleted records (`status: 'deleted'`) are filtered out by `ACTIVE_ONLY_FILTER` on queries but remain in the table indefinitely.

**Impact**: Table grows unbounded with deleted records. No TTL is configured.

**Resolution**: Add DynamoDB TTL on a `deletedAtUtc` attribute, or build a periodic cleanup Lambda that hard-deletes records with `status: 'deleted'` older than N days.

---

### ~~P16: Membership Counter Stream Processor Is Commented Out~~ (RESOLVED)

**Resolution**: The MembershipCounter stream processor is now functional. It maintains `memberCount` on `WorkspaceRecord` via atomic ADD operations targeting PK `{tenantId}#WorkspaceRecord`, SK `{workspaceId}`.

---

### P17: Type Mismatch on `GET /api/invitations/{code}` Response (MEDIUM)

**Symptom**: The same endpoint `GET /api/invitations/{code}` is consumed with two different TypeScript types:
- `invite/public.ts` → `fetchWorkspaceInvitationInfo()` expects `WorkspaceInvitationInfo` (workspace name, description, inviter name, invitation status, email, requiresApproval)
- `RestInviteApi.getInvitationByCode()` expects `Invitation` (full invitation record with code, useCount, maxUses, timestamps, etc.)

**Impact**: The backend `getInvitationInfo` handler returns a `WorkspaceInvitationInfo` shape (workspace + inviter info). `RestInviteApi.getInvitationByCode()` would receive a shape that doesn't match `Invitation` — missing fields like `id`, `code`, `useCount`, `maxUses`, etc.

**Assessment**: In practice, `getInvitationByCode()` on `RestInviteApi` may not be called in production (the standalone `fetchWorkspaceInvitationInfo` is used instead from `InvitationPage`). But the type mismatch is a latent bug if `getInvitationByCode` is ever used in prod mode.

**Resolution**: Either align the return type of `RestInviteApi.getInvitationByCode()` to `WorkspaceInvitationInfo`, or add a separate authenticated endpoint that returns the full `Invitation` record.

---

### P18: `WorkspaceMemberUpdateBuilder` Exists but Is Never Used (LOW)

**Symptom**: `backend/shared/records/workspace-member/mapper.ts` exports a `WorkspaceMemberUpdateBuilder` with methods for `status`, `displayName`, `avatarUrl`, `timezone`, `collaborationWindows`. However, no service or handler uses it.

**Impact**:
- The builder was likely created in anticipation of the profile fan-out DDB Streams processor
- Currently, `WorkspaceMemberRecord` status changes are done via raw `buildStatusChangeItems` transactions, not through the update builder
- The fan-out processor would need this builder to update denormalized profile fields

**Assessment**: Not a bug — it's scaffolding for the missing Streams processor. Confirms that the infrastructure for P1's resolution exists but the processor hasn't been connected.

---

### P19: `POST /api/auth/logout` Is Marked `noAuth: true` (LOW)

**Symptom**: The logout route in the CDK backend stack is configured with `noAuth: true`, meaning the Lambda authorizer is not attached. The handler simply clears the `meridian_session` cookie and returns 204.

**Impact**: Anyone can call `POST /api/auth/logout` without authentication. Since it only clears a cookie (no server-side session invalidation), this is benign — the cookie is cleared on the response regardless of who sends it.

**Assessment**: Acceptable for v1. If server-side token blocklisting is added later, the logout endpoint should require authentication to identify which token to invalidate.

---

### P20: `updateMemberProfile` Does Not Fan Out to Other Workspaces (CRITICAL — variant of P1)

**Symptom**: `updateMemberProfile` writes profile changes (timezone, displayName, avatarUrl, collaborationWindows) directly to the `WorkspaceMemberRecord` for the current workspace. However, if the user is a member of multiple workspaces, the other `WorkspaceMemberRecord` items across workspaces are not updated.

**Impact**:
- User is in workspaces A, B, and C. Changes timezone in workspace A via `PATCH /members/me`.
- Workspace A shows updated timezone immediately.
- Workspaces B and C continue showing the old timezone until the user manually updates in each.

**Root cause**: No profile fan-out stream processor exists. `WorkspaceMemberRecord` is the source of truth per workspace, but cross-workspace consistency is not maintained.

**Resolution**: Build a DDB Streams processor that on `WorkspaceMemberRecord` MODIFY (when profile fields change) → queries all workspaces the user belongs to (via `UserProfileRecord.availableWorkspaces`) → batch-updates the corresponding `WorkspaceMemberRecord` items in other workspaces.

---

### Summary by Severity

| Severity | Problems |
|---|---|
| **CRITICAL** | P1/P11/P20 (stale profile data across workspaces — no fan-out processor) |
| **BY DESIGN** | P4 (tenant-public is virtual — no TenantRecord needed) |
| **MEDIUM** | P6 (availability lookup trade-off), P13 (no refresh token), P17 (type mismatch on invitation info) |
| **LOW** | P5b (no memberCount in listWorkspaces — by design), P7 (new user has no workspace — by design), P8 (email case), P9 (no workspace rename), P10 (verifyAccess cost), P12 (heatmap bandwidth), P14 (meeting participants), P15 (soft-delete cleanup), P18 (unused update builder), P19 (logout noAuth — by design) |
| **RESOLVED** | ~~P2~~ (availableWorkspaces maintained by MemberProfileSync), ~~P3~~ (UserMembershipRecord deleted), ~~P5~~ (listWorkspaces reads availableWorkspaces), ~~P16~~ (membership counter functional) |
