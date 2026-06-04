---
description: Lambda function implementation rules — architecture, structure, naming
globs: "**/backend/**/*.ts"
alwaysApply: false
---

# Lambda Function Rules

## Architecture

- Each Lambda function serves exactly ONE operation (e.g., CreateWorkspace, ListWorkspaces).
- Each Lambda handler resolves its module's service instance and calls exactly ONE method on it.
- Lambda handlers are thin API Gateway adapters — validate input, convert to typed request, call the service method, return the response. Zero business logic.
- Module packages are host-independent. They work identically whether called from a Lambda handler, Express route, or a test.

## Module Structure

Modules are organized by bounded context. Each module is a separate package exposing a service interface and its implementation.

```
backend/
├── modules/                         # Business logic (host-independent)
│   ├── workspace/                   # Workspace bounded context
│   │   ├── service.ts               # IWorkspaceService interface + implementation
│   │   ├── types.ts                 # Request/response types for all workspace operations
│   │   └── index.ts                 # Public API barrel
│   ├── availability/
│   ├── team-management/
│   ├── invitation/
│   └── auth/
├── handlers/                        # Lambda entry points (each = esbuild entry)
│   ├── workspace/
│   │   ├── create-workspace.ts      → .build/create-workspace/index.js
│   │   ├── list-workspaces.ts       → .build/list-workspaces/index.js
│   │   ├── get-workspace.ts         → .build/get-workspace/index.js
│   │   └── delete-workspace.ts      → .build/delete-workspace/index.js
│   ├── availability/                # 10 handlers → 10 bundles
│   ├── team-management/
│   │   ├── get-current-member.ts    → .build/get-current-member/index.js
│   │   ├── update-member-profile.ts → .build/update-member-profile/index.js
│   │   ├── list-members.ts          → .build/list-members/index.js
│   │   ├── get-member.ts            → .build/get-member/index.js
│   │   ├── delete-member.ts         → .build/delete-member/index.js
│   │   ├── approve-member.ts        → .build/approve-member/index.js
│   │   └── reject-member.ts         → .build/reject-member/index.js
│   ├── invitation/                  # 7 handlers → 7 bundles
│   └── auth/                        # 3 handlers → 3 bundles
├── shared/                          # Cross-cutting (tree-shaken per handler)
│   ├── db.ts                        # DynamoDB client, key composer, record serializer, QueryFilter, ACTIVE_ONLY_FILTER
│   ├── auth-context.ts              # extractAuthContext(event) → { tenantId, userId, email, plan }
│   ├── errors.ts                    # Typed error classes (NotFound, Forbidden, Conflict, Validation)
│   ├── http-response.ts             # success() and error() Lambda response builders
│   ├── validation.ts                # Input validation helpers (validateRequired, validateString, ...)
│   ├── slug.ts                      # toSlug(name) — URL-safe slug generation
│   ├── plan.ts                      # UserPlan type, FREE_PLAN constant, isPaidPlan()
│   ├── workspace-access.ts          # verifyWorkspaceAccess(tenantId, wsId, userId, requiredRole?)
│   ├── records/                     # 7 entity folders (record-id.ts, record.ts, mapper.ts, index.ts)
│   └── transactions/
│       ├── membership.ts            # Templates: buildCreateMembershipItems, buildStatusChangeItems
│       └── accept-invitation.ts     # Template: buildAcceptInvitationItems (W4 transaction)
└── authorizer/
    └── jwt-authorizer.ts            # Lambda authorizer (bundled separately, FREE_PLAN_BLOCKLIST)
```

## Handler Rules

1. Every handler file exports a single `handler` function that accepts an API Gateway proxy event and returns an API Gateway proxy response.
2. The handler validates the incoming event (path parameters, query strings, body) and constructs a typed request object.
3. The handler calls exactly one service method with the typed request.
4. The handler maps the service return value to an API Gateway response (status code, JSON body, headers).
5. Error handling in the handler catches service errors and maps them to appropriate HTTP status codes.
6. Handlers never import from other modules — only from their own module and `shared/`.

## Soft-Delete Convention

Delete operations use `update(recordId, { status: 'deleted' })`, not `del()`. All listing queries pass `ACTIVE_ONLY_FILTER` to exclude soft-deleted records at the DynamoDB level. Point reads (`get`) must check `status !== 'deleted'` in application code.

```typescript
// handlers/workspace/create-workspace.ts
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { resolveWorkspaceService } from '../../modules/workspace';
import type { CreateWorkspaceRequest } from '../../modules/workspace';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const body = JSON.parse(event.body ?? '{}');
  const request: CreateWorkspaceRequest = {
    name: body.name,
    tenantId: body.tenantId,
    description: body.description,
  };
  const workspaceService = resolveWorkspaceService();
  const result = await workspaceService.createWorkspace(request);
  return { statusCode: 201, body: JSON.stringify(result) };
}
```

## Module Rules

1. A module exposes a service interface (TypeScript type), a concrete implementation, and a `resolve*Service()` factory function.
2. Service methods accept a typed request and return a typed response. They never see API Gateway types.
3. Modules import from `shared/` for persistence, auth context, and common types. Modules never import from other modules.
4. Each module has a `types.ts` with all its request/response types and an `index.ts` barrel re-exporting the public API (service interface, resolver, request/response types).

```typescript
// modules/workspace/types.ts
export interface IWorkspaceService {
  createWorkspace(request: CreateWorkspaceRequest): Promise<CreateWorkspaceResponse>;
  listWorkspaces(request: ListWorkspacesRequest): Promise<ListWorkspacesResponse>;
  // ...one method per operation
}

export interface CreateWorkspaceRequest {
  name: string;
  tenantId: string;
  description?: string;
}

export interface CreateWorkspaceResponse {
  id: string;
  name: string;
  slug: string;
  createdAtUtc: string;
}
```

```typescript
// modules/workspace/service.ts
import type { IWorkspaceService, CreateWorkspaceRequest, CreateWorkspaceResponse } from './types';

export function resolveWorkspaceService(): IWorkspaceService {
  return {
    async createWorkspace(request) {
      // business logic + persistence calls
    },
    async listWorkspaces(request) {
      // ...
    },
  };
}
```

## Packaging Rules — Per-Handler Bundling

Each handler file is an independent **esbuild entry point**. CDK's `NodejsFunction` construct runs esbuild per handler at synth/deploy time, producing a self-contained bundle containing only the handler's transitive imports.

1. Each handler file produces its own bundle: `handlers/workspace/create-workspace.ts` → `.build/create-workspace/index.js`.
2. esbuild follows the import graph from the handler entry point — it pulls in only the service methods called, the record classes used, and the shared utilities referenced. Unreferenced code is tree-shaken out.
3. Each Lambda in CDK is a separate `NodejsFunction` pointing to its handler entry file with `handler: 'handler'`.
4. `@aws-sdk/*` is listed in `externalModules` — SDK v3 is pre-installed in the Lambda Node.js 20.x runtime and must not be bundled.
5. The bundle contains code from the handler's own module and `shared/` — nothing from other modules.
6. Cross-entity transactions use templates in `shared/transactions/` (e.g. `accept-invitation.ts`, `membership.ts`), composed from `shared/records/` and `shared/db.ts`.
7. Per-handler env-var injection happens in `infra/lib/backend-stack.ts` based on the handler path (e.g. `handlers/auth/*` gets `JWT_SECRET_ARN`; `handlers/auth/google-sign-in.ts` additionally gets `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET_ARN`; `handlers/invitation/*` gets `INVITATION_HMAC_SECRET_ARN`). Handlers with `access: 'rw'` or `'r'` also get `TABLE_NAME`; handlers with `access: 'none'` (e.g. `Logout`) get neither `TABLE_NAME` nor a DynamoDB grant. Secret values themselves are stored in AWS Secrets Manager; resolve them via `shared/secrets.ts` `getSecret(envKey, arnEnvKey)` which falls back to the plaintext env var when present (used by unit tests).

```typescript
new NodejsFunction(this, 'CreateWorkspace', {
  entry: 'backend/handlers/workspace/create-workspace.ts',
  handler: 'handler',
  runtime: Runtime.NODEJS_20_X,
  bundling: {
    format: OutputFormat.ESM,
    minify: true,
    sourceMap: true,
    externalModules: ['@aws-sdk/*'],
  },
});
```

## Naming Conventions

| Item | Pattern | Example |
|---|---|---|
| Module folder | kebab-case bounded context | `team-management/` |
| Handler file | kebab-case verb-entity | `create-workspace.ts` |
| Service interface | `I{Module}Service` | `IWorkspaceService` |
| Service resolver | `resolve{Module}Service()` | `resolveWorkspaceService()` |
| Service method | camelCase verb + entity | `createWorkspace()` |
| Request type | PascalCase `{Verb}{Entity}Request` | `CreateWorkspaceRequest` |
| Response type | PascalCase `{Verb}{Entity}Response` | `CreateWorkspaceResponse` |
| Build output | `.build/{handler-name}/index.js` | `.build/create-workspace/index.js` |
| Handler export | always `handler` | `export async function handler(...)` |

## Do NOT

- Put business logic in handler files.
- Import API Gateway types in module code.
- Import one module from another module.
- Create a single "god handler" that routes multiple operations.
- Bundle `@aws-sdk/*` — it is pre-installed in the Lambda runtime.
- Create a single deployment package containing all handlers — each handler is bundled independently.
- Use DI containers, mediator libraries, or decorator patterns — use plain ES module imports.
