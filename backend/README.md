# Meridian Backend

Serverless API for Meridian. Each operation is a single AWS Lambda function backed by a single DynamoDB table. There is **no local server** — handlers run on AWS Lambda in production and inside vitest for unit tests.

## Layout

```
backend/
├── handlers/                # Lambda entry points (28 total) — thin API Gateway adapters
│   ├── auth/                # 3 handlers (google-sign-in, get-me, logout)
│   ├── workspace/           # 4 handlers (create, list, get, delete)
│   ├── team-management/     # 7 handlers (members CRUD + approve/reject)
│   ├── availability/        # 7 handlers (3-in-1 GET + CRUD + unavailability)
│   └── invitation/          # 7 handlers (create email/public, list, revoke, get-info, accept, decline)
├── modules/                 # Business logic (host-independent)
│   ├── auth/                # IAuthService — Google OAuth code exchange, JWT issuance
│   ├── workspace/           # IWorkspaceService — workspace CRUD
│   ├── team-management/     # ITeamService — member operations
│   ├── availability/        # IAvailabilityService — availability + unavailability
│   └── invitation/          # IInvitationService — invitations + HMAC + accept transaction
├── shared/                  # Cross-cutting (tree-shaken per handler)
│   ├── db.ts                # DynamoDB access layer (get, put, del, queryAll, queryPaged, update, transactWrite, batchGet)
│   ├── auth-context.ts      # extractAuthContext(event) → { tenantId, userId, email, plan }
│   ├── errors.ts            # AppError hierarchy: ValidationError, ForbiddenError, NotFoundError, ConflictError
│   ├── http-response.ts     # success(), error() Lambda response builders
│   ├── validation.ts        # validateRequired, validateString, validateIsoDate, validateMinuteRange
│   ├── slug.ts              # toSlug() — URL-safe slug generation
│   ├── plan.ts              # UserPlan type, FREE_PLAN, isPaidPlan()
│   ├── workspace-access.ts  # verifyWorkspaceAccess() — workspace membership + role check
│   ├── records/             # 7 entity folders: tenant, user-profile, workspace-record,
│   │                        # workspace-member, availability, unavailability, invitation
│   └── transactions/        # accept-invitation.ts, membership.ts (TransactWriteItems builders)
├── authorizer/
│   └── jwt-authorizer.ts    # Lambda Authorizer — JWT verify + free-plan blocklist
├── tests/                   # vitest test suite (see tests/README.md)
└── package.json
```

## How a Request Flows

1. CloudFront receives `/api/*` and proxies to API Gateway HTTP API v2.
2. API Gateway invokes the **Lambda Authorizer** (`authorizer/jwt-authorizer.ts`) which:
   - Extracts the JWT from the `Cookie` header (`meridian_session`) or `Authorization: Bearer ...`
   - Verifies signature + expiry via `jose`
   - Enforces the free-plan blocklist (e.g. `POST /api/workspaces` requires a paid plan)
   - Returns `{ isAuthorized, context: { tenantId, userId, email, plan } }`
3. API Gateway invokes the **handler Lambda** with the authorizer context attached.
4. The handler:
   - Calls `extractAuthContext(event)` to read the typed context
   - Validates path/query/body input via `shared/validation.ts`
   - Calls exactly one method on the resolved service (`resolveXxxService()`)
   - Returns `success(...)` or, on error, `error(err)`
5. The service:
   - Verifies workspace access (for workspace-scoped routes) via `verifyWorkspaceAccess()`
   - Reads/writes records through `shared/db.ts`
   - Composes cross-entity transactions via `shared/transactions/` templates
6. Stream processors (defined in `infra/`) react asynchronously to writes — see [Streams docs](../infra/lib/stream-processors/README.md).

## Documentation

| File | Audience | Content |
|---|---|---|
| [`shared/README.md`](./shared/README.md) | Developers extending the data layer | Single-table design, IRecordId/IRecord/IRecordMapper interfaces, all 7 entities, db.ts API surface, "Adding a New Entity" recipe |
| [`.cursor/rules/lambda-function.md`](./.cursor/rules/lambda-function.md) | Cursor agents (alwaysApply globbed to `backend/**/*.ts`) | Handler/module/shared layering, naming, packaging, anti-patterns |
| [`modules/auth/README.md`](./modules/auth/README.md) | Auth maintainers | Service overview (deeper guide: [`docs/AUTH-MODULE.md`](../docs/AUTH-MODULE.md)) |
| [`modules/workspace/README.md`](./modules/workspace/README.md) | Workspace module maintainers | Service contract, key flows |
| [`modules/team-management/README.md`](./modules/team-management/README.md) | Team module maintainers | Approve/reject lifecycle, profile updates |
| [`modules/availability/README.md`](./modules/availability/README.md) | Availability maintainers | Service overview (deeper guide: [`docs/MODULE-AVAILABILITY.md`](../docs/MODULE-AVAILABILITY.md)) |
| [`modules/invitation/README.md`](./modules/invitation/README.md) | Invitation maintainers | Service overview (deeper guide: [`docs/MODULE-INVITATION.md`](../docs/MODULE-INVITATION.md)) |
| [`tests/README.md`](./tests/README.md) | Anyone running or extending tests | Test categories, current state, gaps |
| [`../docs/BACKEND-SYSTEM-DESIGN.md`](../docs/BACKEND-SYSTEM-DESIGN.md) | All audiences | Authoritative architecture spec |
| [`../docs/SYSTEM-OF-RECORDS.md`](../docs/SYSTEM-OF-RECORDS.md) | All audiences | API → Lambda → record map, problems registry |

## Running Locally

```bash
cd backend
cp .env.example .env       # placeholders for typecheck only — real values are in infra/.env
npm install
npm run typecheck          # tsc --noEmit
npm test                   # vitest run
```

There is no `npm run dev` / no local server. The backend is invoked via:
- **Tests** — `vitest` exercises module logic directly with mocked DynamoDB
- **Frontend local mode** — `meridian` running with `VITE_API_MODE=local` uses an in-memory mock store
- **Frontend prod mode** — `meridian` running with `VITE_API_MODE=prod` calls the deployed Lambda functions through API Gateway

## Required Environment Variables

In deployed Lambdas, secret *values* live in AWS Secrets Manager and the stack
injects only the secret's ARN. `shared/secrets.ts` resolves a secret by trying
the plaintext env var first (used by unit tests and local dev) and otherwise
fetching+caching the value from Secrets Manager via `GetSecretValue`.

| Variable | Required at | Source | Used By |
|---|---|---|---|
| `TABLE_NAME` | Lambda runtime | CDK (PlatformStack → SSM → BackendStack injection) | All RW/R handlers via `db.ts` (omitted on `Logout`) |
| `GOOGLE_CLIENT_ID` | Lambda runtime | `infra/.env` → BackendStack (`google-sign-in` only) | `google-sign-in` handler |
| `JWT_SECRET_ARN` | Lambda runtime | SSM (`/meridian/backend/jwt-secret-arn`) → BackendStack | Authorizer + `handlers/auth/*` (except `Logout`) |
| `GOOGLE_CLIENT_SECRET_ARN` | Lambda runtime | SSM (`/meridian/backend/google-client-secret-arn`) → BackendStack | `google-sign-in` handler only |
| `INVITATION_HMAC_SECRET_ARN` | Lambda runtime | SSM (`/meridian/backend/invitation-hmac-secret-arn`) → BackendStack | `handlers/invitation/*` |
| `JWT_SECRET` / `GOOGLE_CLIENT_SECRET` / `INVITATION_HMAC_SECRET` | Local + tests | `backend/.env` | Plaintext fallback for `getSecret()` — short-circuits the Secrets Manager call |

See [`backend/.env.example`](./.env.example) for the full list.

## Conventions Snapshot

- **One Lambda per operation.** No god-handler. No router.
- **Handlers are thin.** Validate, build typed request, call one service method, return response. Zero business logic.
- **Modules never import other modules.** Cross-entity work goes through `shared/transactions/`.
- **`@aws-sdk/*` is `external`** in every Lambda bundle — it's pre-installed in the Node 20 runtime.
- **Soft delete.** Listing queries pass `ACTIVE_ONLY_FILTER`; point reads check `status !== 'deleted'` in code.
- **Privacy projection.** Availability `label` and `color` are stripped at read time when `ownerId !== requestingUserId`.

See [`.cursor/rules/lambda-function.md`](./.cursor/rules/lambda-function.md) for the full ruleset.
