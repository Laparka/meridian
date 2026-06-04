# Invitation Module — Deep Dive

> **Audience**: Developers and AI agents extending or debugging the invitation flow.
> **Source code**: [`backend/modules/invitation/`](../backend/modules/invitation/) · [`backend/shared/transactions/accept-invitation.ts`](../backend/shared/transactions/accept-invitation.ts) · [`backend/shared/records/invitation/`](../backend/shared/records/invitation/)
> **High-level overview**: [`backend/modules/invitation/README.md`](../backend/modules/invitation/README.md)
> **Related**: [`SYSTEM-OF-RECORDS.md`](./SYSTEM-OF-RECORDS.md) §1.7, §2.5 · [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md) §9

---

## 1. Overview

The Invitation Module owns the full lifecycle of joining a workspace from outside. It supports two flavours:

- **Member invitation** — single-use, targeted at one email; once accepted, the invitation is marked `accepted`.
- **Public invitation** — multi-use; bounded by an optional `maxUses` cap; remains `active` until revoked, expired, or full.

Public read endpoints (`GET /api/invitations/{code}`, `POST /api/invitations/{code}/accept`, etc.) are routed through the API Gateway with `noAuth: true` so an unauthenticated visitor can resolve a workspace from a code; the authorizer is applied to admin-side routes (`POST/DELETE /api/workspaces/{wsId}/invitations/...`) where workspace membership is required.

---

## 2. Component Map

| File | Responsibility |
|---|---|
| `service.ts` | `IInvitationService` implementation — all business logic |
| `types.ts` | `IInvitationService` interface, request/response types |
| `code.ts` | `encodeInvitationCode()` / `decodeInvitationCode()` — base64url envelope |
| `hmac.ts` | `generateHmac()` / `verifyHmac()` — server-side integrity (timing-safe compare) |
| `index.ts` | Barrel export |
| `../../shared/transactions/accept-invitation.ts` | `buildAcceptInvitationItems()` — TransactWriteItems for the atomic accept |
| `../../shared/records/invitation/` | `InvitationRecord`, `InvitationRecordId`, `InvitationQueryId`, mapper, `InvitationUpdateBuilder` |

Handlers (`backend/handlers/invitation/*.ts`) are thin adapters that extract auth context, call exactly one service method, and translate exceptions to HTTP responses via `shared/http-response.ts`.

---

## 3. Invitation Code Format

```
base64url( "{tenantId}:{workspaceId}:{invitationId}.{signature}" )
```

The payload uses `:` as a field separator and `.` as the signature separator. Decoder uses `lastIndexOf('.')` so any signature length works without ambiguity. Encoding is `base64url` (URL-safe, no padding); the decoder also falls back to standard `base64` when `lastIndexOf('.') === -1` after the first decode (defensive — handles older clients/copy-paste).

`signature` is `HMAC-SHA256( "{tenantId}:{workspaceId}:{invitationId}", INVITATION_HMAC_SECRET )` rendered as lowercase hex. The same three fields are present both in the signed payload and outside it; this is intentional so the integrity check covers exactly the routing tuple.

### Why HMAC instead of opaque IDs?

The code is designed to be **publicly resolvable without a database lookup**: `decodeInvitationCode()` returns the routing tuple and the verifier rejects forged codes before any DynamoDB call. This means a clearly-malformed code (random base64) responds 403 from the auth check rather than 404 after a wasted GetItem, and we don't expose enumerable `invitationId`s in URLs.

### What the HMAC does *not* protect

- **Replay**: a valid code keeps working until the invitation is `expired`, `revoked`, or at capacity. The expiry/usage checks live in `getInvitationInfo`/`acceptInvitation`, not in the HMAC.
- **Targeting**: the HMAC does not bind the code to a particular email. The `email` field on the `InvitationRecord` is the targeting mechanism for member invitations and is enforced server-side at accept time.

### Secret rotation

Rotating `INVITATION_HMAC_SECRET` invalidates **all** outstanding invitation codes immediately. If we ever need rotation without invalidating, we'd need to either store a key id alongside `signature` or carry a list of acceptable historical secrets and try each in `verifyHmac` (lower priority — not implemented).

---

## 4. Lifecycle States

`InvitationRecord.status` ∈ `'active' | 'accepted' | 'revoked' | 'expired'`.

```
                   create
                     │
                     ▼
                 ┌────────┐  revokeInvitation
                 │ active │ ──────────────────► revoked
                 └───┬────┘
              accept │  (member invitation)            │  expiry passed
                     ▼                                 ▼
                 accepted                          expired (computed at read time, not stored)
```

- `active` is set on create and is the only state that can be accepted.
- `accepted` is reached **only for member invitations** when the atomic accept transaction commits. Public invitations stay `active` and increment `useCount` per accept until they hit `maxUses`.
- `revoked` is set by `revokeInvitation` (admin-only). It's a one-way transition and the update has a conditional check `record_data.#s = :active` so a race never overwrites a more terminal state.
- `expired` is **not a stored state** — `isExpired()` compares `expiresAtUtc` to `new Date()` at read time. We never patch the record to `expired`. This avoids needing a TTL/cron and keeps the list-invitations response computable without a write step.

---

## 5. Flows

### 5.1 Create (member invitation)

`POST /api/workspaces/{wsId}/invitations/member`

1. `verifyWorkspaceAccess(tenantId, workspaceId, userId, 'admin')` — caller must be an active admin
2. `crypto.randomUUID()` → `invitationId`
3. `generateHmac(tenantId, workspaceId, invitationId)` → `signature`
4. `encodeInvitationCode(...)` → `code` (full self-contained envelope)
5. Build `InvitationRecord` with `email = request.email.toLowerCase()`, `maxUses: null` (single-use)
6. `put(record, { conditionExpression: 'attribute_not_exists(PK)' })` — collision is theoretically impossible (UUID v4) but the guard is defensive

### 5.2 Create (public invitation)

`POST /api/workspaces/{wsId}/invitations/public` — same as above except `email: null` and `maxUses: request.maxUses ?? null`. `null` `maxUses` means unlimited; the active-check at accept time still enforces revocation/expiry.

### 5.3 Resolve (public read)

`GET /api/invitations/{code}` — **no auth required** (route has `noAuth: true`).

1. `decodeInvitationCode(code)` — throws `ValidationError` for malformed input (→ 400)
2. `verifyHmac(...)` — throws `ForbiddenError` for tampered signature (→ 403). `timingSafeEqual` prevents byte-level timing leaks.
3. `get(InvitationRecordId(...))` → `NotFoundError` if the invitation was deleted, or has `status !== 'active'`, or expired, or at capacity
4. `Promise.all([get(WorkspaceRecord), get(WorkspaceMemberRecord(invitation.createdBy))])` — workspace metadata + inviter display name
5. Return `WorkspaceInvitationInfo` (workspace name/description, inviter name, status, optional email/expiry/maxUses, `requiresApproval`)

The deliberate choice to return `NotFoundError` (not `Forbidden`) for non-active invitations prevents an attacker from distinguishing "doesn't exist" vs "already accepted" vs "revoked" without the secret.

### 5.4 Accept (atomic)

`POST /api/invitations/{code}/accept` — **requires auth** (the user must already be signed in for `userId` and `email` to be on the request context).

```
                ┌──────────────────────────┐
                │ decodeInvitationCode     │
                │ verifyHmac               │
                └────────────┬─────────────┘
                             │
                             ▼
                ┌──────────────────────────┐
                │ get(InvitationRecord)    │
                │ → status === 'active'    │
                │ → not expired            │
                │ → not at capacity        │
                │ → email matches if email │
                │   invitation             │
                └────────────┬─────────────┘
                             │
                             ▼
       ┌──────────────────────────────────────────┐
       │ Promise.all([                            │
       │   get(existingMember),                   │
       │   get(workspace),                        │
       │   get(profile),                          │
       │ ])                                       │
       │ → reject if member already exists        │
       │ → reject if workspace deleted            │
       └─────────────────┬────────────────────────┘
                         │
                         ▼
       ┌──────────────────────────────────────────┐
       │ TransactWriteItems:                      │
       │  Item 1: Update InvitationRecord         │
       │    SET useCount, acceptedBy, acceptedAt, │
       │        (status='accepted' if member inv) │
       │    CONDITION: attribute_exists(PK)       │
       │  Item 2: Put WorkspaceMemberRecord       │
       │    CONDITION: attribute_not_exists(PK)   │
       └─────────────────┬────────────────────────┘
                         │
                         ▼
                   Stream events fire
              (MemberProfileSync, MembershipCounter)
```

Built by `shared/transactions/accept-invitation.ts::buildAcceptInvitationItems`. Two-item transaction; either both succeed or both fail.

### Member-status assignment

```ts
const memberStatus = invitation.requiresApproval ? 'pending' : 'active';
```

If `requiresApproval` is true, the member is `pending` and only counts toward `memberCount` after an admin runs `POST /api/workspaces/{wsId}/members/{id}/approve`. The `MembershipCounter` stream processor uses status transitions — see [`infra/lib/stream-processors/README.md`](../infra/lib/stream-processors/README.md).

### Email-vs-public divergence in the Update

```ts
const isEmailInvitation = invitation.email !== null;

invitationUpdate: {
  useCount: invitation.useCount + 1,
  acceptedBy: isEmailInvitation ? request.userId : null,
  acceptedAtUtc: isEmailInvitation ? now : null,
  ...(isEmailInvitation ? { status: 'accepted' as const } : {}),
}
```

- Member invitations: `useCount` will go 0 → 1, `status` flips to `accepted`, and the next accept attempt fails the active-check.
- Public invitations: only `useCount` increments; `status` stays `active`. `acceptedBy`/`acceptedAtUtc` stay `null` because there's no single accepter to record.

### Race conditions

| Scenario | Outcome |
|---|---|
| Two callers accept the same member invitation simultaneously | One transaction wins; the other fails (the loser sees the second-pass active-check fail in the next attempt or the conditional-check failure on member Put if both happened to read `active`). The handler maps `ConditionalCheckFailed` inside `TransactionCanceledException` to `ConflictError` (`ALREADY_MEMBER`). |
| User accepts then deletes their own membership then re-accepts | The previous member record has `status='deleted'`. The pre-flight check `existingMember && existingMember.status !== 'deleted'` allows reuse, but the `Put` with `attribute_not_exists(PK)` rejects the second insert because the soft-deleted record still occupies the key. **Known limitation** — see §7. |
| Public invitation hits `maxUses` mid-flight | The capacity check is best-effort; concurrent accepts can exceed `maxUses` by a few because `useCount` is increment-on-success. The transaction does not enforce `maxUses` in the condition. **Acceptable trade-off** at current scale; tighten with a conditional `useCount < maxUses` if needed. |

---

## 6. Security Properties

| Property | How it's enforced |
|---|---|
| Tamper-resistant codes | `verifyHmac` over the routing tuple, `timingSafeEqual` for constant-time comparison |
| Email-targeting (member invitations) | Server-side `invitation.email !== request.email.toLowerCase()` — frontend cannot bypass |
| One-shot member invitations | `status='active'` precondition + `status='accepted'` write inside the transaction |
| No secret in the code | The signature is a hex digest of an HMAC; the secret never leaves the server |
| Constant-time signature compare | `crypto.timingSafeEqual` |
| Email enumeration | `getInvitationInfo` returns the same `NotFoundError` for "no such invitation", "revoked", "expired", "full" — only "tampered" returns 403 |

---

## 7. Known Limitations

1. **Soft-deleted member can't re-accept the same workspace** — `Put` with `attribute_not_exists(PK)` rejects re-insertion. Workaround: an admin must hard-delete the soft record first, or the user must accept a new invitation that reuses the same userId. Backlog.
2. **`maxUses` is not transactionally enforced** — concurrent public-invitation accepts can race past the cap. Quantitatively bounded by request rate; not exploitable for free workspace access because each accept still records a member record.
3. **No `expired` write-back** — invitations stay `status='active'` after `expiresAtUtc` passes; we filter at read time. Fine for cost; ugly for downstream analytics that read the table directly.
4. **Decline is a no-op** — `declineInvitation` performs no DB writes and the admin gets no signal. By design; if we ever want decline visibility, we'd need to write an event record.
5. **HMAC secret rotation invalidates all live codes** — see §3.

---

## 8. Operational Notes

- `INVITATION_HMAC_SECRET` is a deploy-time env var; injected via `infra/lib/backend-stack.ts` only on `handlers/invitation/*` Lambdas and the authorizer doesn't need it.
- The HMAC secret is independent from `JWT_SECRET` so a JWT compromise does not let an attacker mint invitation codes.
- `getInvitationInfo` is the only public-readable route in the entire API. Anything that adds new public routes should follow the same pattern (no auth, no DB writes, validate input first, then DB).
- Adding new fields to `InvitationRecord` requires updating `InvitationRecordMapper`, `InvitationUpdateBuilder` (for partial updates), and the `WorkspaceInvitationInfo` projection if it should be exposed publicly. The mapper round-trip test (`backend/tests/shared/records/mapper-roundtrip.test.ts`) catches schema drift.
