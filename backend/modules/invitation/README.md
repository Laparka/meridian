# Invitation Module

Workspace invitations: email-targeted and public, with HMAC-signed codes and atomic accept transactions.

## Service

```ts
interface IInvitationService {
  createMemberInvitation(req): Promise<InvitationResponse>;     // admin only, email-targeted
  createPublicInvitation(req): Promise<InvitationResponse>;     // admin only, no email, optional maxUses
  listInvitations(req): Promise<InvitationResponse[]>;           // admin only
  revokeInvitation(req): Promise<void>;                          // admin only
  getInvitationInfo(req): Promise<WorkspaceInvitationInfo>;      // unauthenticated — for public landing page
  acceptInvitation(req): Promise<AcceptResult>;                  // authenticated — joins the user
  declineInvitation(req): Promise<void>;                         // no-op by design
}
```

## Handlers

| Handler | Method | Path | Auth |
|---|---|---|---|
| `create-member-invitation.ts` | POST | `/api/workspaces/{wsId}/invitations/member` | Admin |
| `create-public-invitation.ts` | POST | `/api/workspaces/{wsId}/invitations/public` | Admin |
| `list-invitations.ts` | GET | `/api/workspaces/{wsId}/invitations` | Admin |
| `revoke-invitation.ts` | DELETE | `/api/workspaces/{wsId}/invitations/{id}` | Admin |
| `get-invitation-info.ts` | GET | `/api/invitations/{code}` | **None** |
| `accept-invitation.ts` | POST | `/api/invitations/{code}/accept` | JWT (no workspace check) |
| `decline-invitation.ts` | POST | `/api/invitations/{code}/decline` | JWT (no-op) |

## Invitation Code Format

```
btoa("tenantId:workspaceId:invitationId.hmacSignature")
```

The base64 payload carries everything needed for a direct DynamoDB lookup — **no GSI or table scan required**. The handler:
1. Decodes the base64 → `{ tenantId, workspaceId, invitationId, signature }`
2. Verifies the signature via `verifyHmac()` (constant-time `crypto.timingSafeEqual`)
3. `GetItem` on PK `{tenantId}#InvitationRecord#{workspaceId}`, SK `{invitationId}` (single 0.5 RCU read)

## HMAC

Server-side HMAC uses `INVITATION_HMAC_SECRET` (a 256-bit secret in Lambda env, sourced from `infra/.env`).

```
HMAC-SHA256(INVITATION_HMAC_SECRET, "tenantId:workspaceId:invitationId")
```

The frontend has its own client-side HMAC for UX (predictable keys like `"public"` or `email.toLowerCase()`) — that signature is **ignored by the backend**. The backend only trusts its own server-side signature.

## Accept Flow (atomic 2-item TransactWriteItems)

The most complex operation in the system.

1. Decode + HMAC verify
2. `GetItem` `InvitationRecord` — validate: status active, not expired, not at capacity, email match (if email-targeted)
3. Parallel: `GetItem` existing `WorkspaceMemberRecord`, `WorkspaceRecord`, `UserProfileRecord` for the accepting user
4. Reject if already an active member (409 ALREADY_MEMBER)
5. `TransactWriteItems`:
   - **Update** `InvitationRecord`: increment `useCount`, set `acceptedBy`/`acceptedAtUtc` (email invites only), set `status: 'accepted'` (email invites only)
   - **Put** `WorkspaceMemberRecord` with `attribute_not_exists(PK)` — prevents duplicate membership in case of concurrent accept attempts; populated with denormalized profile fields from `UserProfileRecord`
6. If invitation requires approval, member status is `pending`; otherwise `active`. Returns `AcceptResult` with `status: 'joined' | 'pending_approval'`.

Atomicity is the point — without the transaction, you could end up with a `useCount` increment without a member record (or vice versa).

## Edge Cases

- **Email invitations vs public**: email-targeted invitations transition `status` to `'accepted'` after first use; public invitations keep `status: 'active'` until `useCount >= maxUses` or admin revokes.
- **Already-member detection**: handled at two layers — pre-flight `GetItem` (fast 409) and the `attribute_not_exists(PK)` condition on the transaction (race-safe 409).
- **Decline is a no-op**: by design, no record is written. The admin is not notified. This matches the design log decision (#16 in BACKEND-SYSTEM-DESIGN.md).
- **Expired/revoked**: detected pre-flight; rejected with `ForbiddenError` and a specific error code (`INVITATION_EXPIRED`, `INVITATION_REVOKED`, `INVITATION_FULL`).
- **Public invitation `maxUses` race**: the `useCount` is incremented in the transaction. Concurrent accepts can both pass the pre-flight check and proceed; the second will fail at the transaction step (the membership conflict) rather than at the `useCount` cap. Acceptable for v1.

## See Also

- [`docs/MODULE-INVITATION.md`](../../../docs/MODULE-INVITATION.md) — deeper guide on HMAC strategy, accept transaction details, frontend wiring
- [`docs/BACKEND-SYSTEM-DESIGN.md`](../../../docs/BACKEND-SYSTEM-DESIGN.md) § 5 (InvitationRecord), § 9 (Invitation Flow), § 13 endpoints #26–#32
- [`backend/modules/invitation/hmac.ts`](./hmac.ts) — server-side HMAC implementation
- [`backend/modules/invitation/code.ts`](./code.ts) — base64 encode/decode
- [`backend/shared/transactions/accept-invitation.ts`](../../shared/transactions/accept-invitation.ts) — `buildAcceptInvitationItems` template
