# Meridian — Current Architecture (Living Digest)

> **Purpose**: A short, frequently-updated description of what is actually running today. Whenever the deeper specs in this folder feel too long, start here.
>
> **Audience**: Anyone (developer or AI agent) joining the project for the first time, or anyone returning after a long break. This document should answer "what does the system look like right now?" in under 5 minutes.
>
> **When to update**: Whenever you change something that contradicts what's written here. The detailed docs (`BACKEND-SYSTEM-DESIGN.md`, `SYSTEM-OF-RECORDS.md`, etc.) follow; this digest leads.

---

## 1. One-line summary

A serverless multi-tenant scheduling/availability app with a Vite SPA frontend, an AWS Lambda + DynamoDB backend, and a 3-stack CDK deployment. JWTs in `httpOnly` cookies; same-origin via CloudFront `/api/*` proxy.

## 2. System map

```
                    ┌─────────────────────────────────────┐
                    │           User Browser              │
                    └────────────────┬────────────────────┘
                                     │
                                     ▼  HTTPS, same-origin
                    ┌─────────────────────────────────────┐
                    │           CloudFront                │
                    │  /         → S3 (SPA)               │
                    │  /api/*    → API Gateway HTTP API   │
                    └────────┬─────────────────┬──────────┘
                             │                 │
                             ▼                 ▼
                       ┌──────────┐   ┌────────────────────┐
                       │   S3     │   │  API Gateway v2    │
                       │ (SPA)    │   │  + Lambda          │
                       └──────────┘   │    Authorizer      │
                                      └─────────┬──────────┘
                                                │
                       ┌────────────────────────┴─────────────────────────┐
                       │       28 handler Lambdas (one per route)         │
                       │  auth/ workspace/ team-management/               │
                       │  availability/ invitation/                       │
                       └────────────────────────┬─────────────────────────┘
                                                │
                                                ▼
                                  ┌──────────────────────────┐
                                  │ DynamoDB (single table)  │
                                  │  PK + SK + OwnerIdIndex  │
                                  │  Streams (NEW+OLD)       │
                                  └────────────┬─────────────┘
                                               │
                                               ▼
                              ┌─────────────────────────────────┐
                              │  Stream processors (in PlatformStack) │
                              │   MembershipCounter            │
                              │   MemberProfileSync            │
                              └─────────────────────────────────┘
```

## 3. Repository layout (top level)

```
Cursor-Scheduler/
├── meridian/             SPA (Vite + React + TypeScript)
├── backend/              Lambda handlers + modules + shared layer
├── infra/                AWS CDK app (3 stacks + 2 stream processors)
├── docs/                 ← you are here
│   ├── CURRENT-ARCHITECTURE.md   (this file)
│   ├── BACKEND-SYSTEM-DESIGN.md  (system spec)
│   ├── SYSTEM-OF-RECORDS.md      (record map + open issues)
│   ├── AUTH-MODULE.md            (auth deep-dive)
│   ├── MODULE-AVAILABILITY.md    (availability deep-dive)
│   ├── MODULE-INVITATION.md      (invitation deep-dive)
│   └── history/                  (archived planning docs)
├── README.md             (project overview)
└── .cursor/rules/        (project-wide steering rules)
```

## 4. CDK stack inventory

| Stack | Owns | Removal policy |
|---|---|---|
| `MeridianPlatform` | DynamoDB table + LSI + Streams + S3 uploads bucket + 2 stream processors | RETAIN |
| `MeridianBackend` | API Gateway HTTP API v2 + Lambda Authorizer + 28 handler Lambdas | DESTROY |
| `MeridianFrontend` | S3 SPA bucket + CloudFront + ACM + Route 53 + `/api/*` proxy | DESTROY |

Cross-stack data flows **only** through SSM parameters declared in [`infra/lib/ssm-paths.ts`](../infra/lib/ssm-paths.ts).

## 5. Backend module map

| Module | Purpose | Service file | Routes |
|---|---|---|---|
| `auth` | Google OAuth, JWT, getMe, logout | `backend/modules/auth/service.ts` | `POST /api/auth/google`, `GET /api/auth/me`, `POST /api/auth/logout` |
| `workspace` | Workspace CRUD | `backend/modules/workspace/service.ts` | `GET/POST /api/workspaces`, `GET/DELETE /api/workspaces/{wsId}` |
| `team-management` | Member listing, approval, profile updates | `backend/modules/team-management/service.ts` | `GET/PATCH /members/me`, `GET /members`, `GET/DELETE /members/{id}`, `POST .../{approve,reject}` |
| `availability` | Recurring + one-off availability + unavailability | `backend/modules/availability/service.ts` | 8 routes under `/availability` and `/calendar/unavailability` |
| `invitation` | Member + public invitations, accept, decline | `backend/modules/invitation/service.ts` | 5 admin routes + 3 public routes |

Modules never import each other. Cross-entity transactions live in [`backend/shared/transactions/`](../backend/shared/transactions/).

## 6. DynamoDB at a glance

Single table: `MeridianTable`. PK + SK; one LSI (`OwnerIdIndex` on `owner_id`).

| Entity | PK | SK | Purpose |
|---|---|---|---|
| `TenantRecord` | `TenantRecord` | `{tenantId}` | Reserved for future multi-tenancy (currently unused — see [SYSTEM-OF-RECORDS.md P4](./SYSTEM-OF-RECORDS.md#p4-tenant-public-has-no-backing-tenantrecord-by-design--virtual-tenant)) |
| `UserProfileRecord` | `UserProfileRecord#{email}` | `{tenantId}#{userId}` | Cross-tenant profile + `availableWorkspaces` denormalized list |
| `WorkspaceRecord` | `{tenantId}#WorkspaceRecord` | `{workspaceId}` | Workspace metadata + Stream-maintained `memberCount` |
| `WorkspaceMemberRecord` | `{tenantId}#WorkspaceMemberRecord#{wsId}` | `{userId}` | Source of truth for membership + workspace-specific profile fields |
| `AvailabilityRecord` | `{tenantId}#AvailabilityRecord#{wsId}` | `{ownerId}#{WEEKLY|ONCE}#{day-or-date}#{availabilityId}` | Member availability slots |
| `UnavailabilityRecord` | `{tenantId}#UnavailabilityRecord#{wsId}#{ownerId}` | `{date}#{pad4(startMinute)}#{pad4(endMinute)}` | Meetings + deleted-occurrence markers |
| `InvitationRecord` | `{tenantId}#InvitationRecord#{wsId}` | `{invitationId}` | Member + public invitations |

Two stream processors maintain derived data:

- `MembershipCounter` → `WorkspaceRecord.memberCount`
- `MemberProfileSync` → `UserProfileRecord.availableWorkspaces`

See [`infra/lib/stream-processors/README.md`](../infra/lib/stream-processors/README.md) for the loop-safety contract.

## 7. Auth model in 60 seconds

- Google OAuth Authorization Code Flow → server-side code exchange in `googleSignIn`
- Issues HS256 JWT, sets it in `httpOnly`, `Secure`, `SameSite=Lax` cookie `meridian_session`
- Lambda Authorizer (`backend/authorizer/jwt-authorizer.ts`) verifies the cookie, injects `tenantId/userId/email/plan` into `event.requestContext.authorizer.lambda`
- Free-plan users are blocklisted from `POST /api/workspaces` and all `/api/workspaces/{wsId}/*` routes
- See [`AUTH-MODULE.md`](./AUTH-MODULE.md) for the full flow + the `noAuth` note on logout

## 8. Frontend in 60 seconds

- Vite + React + TypeScript SPA in `meridian/`
- Interface-Resolver-Implementation pattern: every domain has an `Interface` (e.g. `IWorkspaceApi`), a resolver (`getWorkspaceApi()`), and currently one HTTP-backed implementation (`HttpWorkspaceApi`). Mock implementations exist for tests.
- `HttpClient` sets `credentials: 'include'` so the cookie travels on every request. Same-origin via the CloudFront `/api/*` proxy means no CORS configuration.
- Detailed walkthrough: [`meridian/AGENTS.md`](../meridian/AGENTS.md)

## 9. Where to read next

| You want to... | Read |
|---|---|
| Understand the overall design and decisions | [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md) |
| See the record schema, derived-data flow, and known issues | [`SYSTEM-OF-RECORDS.md`](./SYSTEM-OF-RECORDS.md) |
| Learn the auth flow in depth | [`AUTH-MODULE.md`](./AUTH-MODULE.md) |
| Understand availability storage and the heatmap query | [`MODULE-AVAILABILITY.md`](./MODULE-AVAILABILITY.md) |
| Understand invitation codes, HMAC, atomic accept | [`MODULE-INVITATION.md`](./MODULE-INVITATION.md) |
| See per-module conventions for backend code | [`backend/.cursor/rules/lambda-function.md`](../backend/.cursor/rules/lambda-function.md) |
| See per-module conventions for CDK | [`infra/.cursor/rules/cdk-stacks.md`](../infra/.cursor/rules/cdk-stacks.md) |
| See project-wide conventions | [`.cursor/rules/project-conventions.md`](../.cursor/rules/project-conventions.md) |
| Deploy the stacks | [`infra/aws-deployment-guide.md`](../infra/aws-deployment-guide.md) |
| Get up and running locally (backend tests) | [`backend/README.md`](../backend/README.md) |
| Run the SPA in dev mode | [`meridian/README.md`](../meridian/README.md) |

## 10. What this document does NOT cover

- Frontend internals (component tree, hooks, state stores) — see [`meridian/AGENTS.md`](../meridian/AGENTS.md)
- Step-by-step deploy instructions — see [`infra/aws-deployment-guide.md`](../infra/aws-deployment-guide.md)
- Historical planning artifacts — see [`docs/history/`](./history/) (banner-warned archives)

If you're updating this file, also check whether you've invalidated:

- The relevant deep-dive doc in this folder
- The relevant `.cursor/rules/*.md`
- The relevant module `README.md` in `backend/modules/*/` or `backend/shared/`
