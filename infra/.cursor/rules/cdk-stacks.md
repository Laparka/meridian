---
description: AWS CDK conventions — 3-stack architecture, SSM cross-stack pattern, Lambda bundling
globs: "infra/**/*.ts"
alwaysApply: false
---

# CDK Stack Rules

## Stack Inventory

The Meridian infrastructure is split into exactly **3 independently deployable stacks**:

| Stack | File | Owns | Removal Policy |
|---|---|---|---|
| `MeridianPlatform` | `lib/platform-stack.ts` | DynamoDB table (`MeridianTable`) + LSI + Streams + S3 uploads bucket + 2 stream processors | RETAIN (data survives `cdk destroy`) |
| `MeridianBackend` | `lib/backend-stack.ts` | HTTP API v2 + Lambda Authorizer + 28 handler Lambdas | DESTROY (recreated on every deploy) |
| `MeridianFrontend` | `lib/frontend-stack.ts` | S3 SPA bucket + CloudFront + ACM cert + Route 53 alias | DESTROY (rebuilt with each SPA deploy) |

Stacks declare deploy order via `addDependency()` in `bin/infra.ts`. Stacks **never reference each other directly** — all cross-stack data flows through SSM parameters defined in `lib/ssm-paths.ts`.

## SSM Cross-Stack Contract

`lib/ssm-paths.ts` is the single source of truth for parameter paths:

| Path | Producer | Consumer |
|---|---|---|
| `/meridian/platform/table-name` | PlatformStack | BackendStack (Lambda env), stream processors |
| `/meridian/platform/table-arn` | PlatformStack | BackendStack (`Table.fromTableArn`) |
| `/meridian/platform/uploads-bucket-name` | PlatformStack | (future) BackendStack uploads handler |
| `/meridian/platform/uploads-bucket-arn` | PlatformStack | (future) BackendStack uploads handler |
| `/meridian/backend/api-url` | BackendStack | FrontendStack (CloudFront `/api/*` origin) |

**Rule**: when adding a new cross-stack value, define the path in `ssm-paths.ts` first. Never hard-code SSM paths in stack code.

## Per-Handler Lambda Bundling

Each Lambda is a `NodejsFunction` with esbuild bundling. The shared defaults live in `lib/backend-stack.ts` as `lambdaDefaults`:

```ts
const lambdaDefaults = {
  projectRoot: REPO_ROOT,
  handler: 'handler',
  runtime: Runtime.NODEJS_20_X,
  memorySize: 512,
  timeout: Duration.seconds(15),
  bundling: {
    format: OutputFormat.ESM,
    minify: true,
    sourceMap: true,
    externalModules: ['@aws-sdk/*'],   // pre-installed in Node 20 Lambda runtime
  },
};
```

**Always**:
- Set `format: OutputFormat.ESM` — backend code is ESM-only
- Exclude `@aws-sdk/*` from the bundle — it's in the runtime
- Use `projectRoot: REPO_ROOT` so esbuild resolves dependencies from the right `node_modules`

## Adding a New Handler Route

To add a Lambda handler to `MeridianBackend`:

1. Implement the handler in `backend/handlers/<module>/<verb-entity>.ts`
2. Add an entry to the `routes` array in `lib/backend-stack.ts`:
   ```ts
   { name: 'MyHandlerName', entry: entry('handlers/<module>/<verb-entity>.ts'),
     method: HttpMethod.POST, path: '/api/<route>' }
   ```
3. If the route is unauthenticated (e.g. accepting an invitation by code), set `noAuth: true`
4. If the handler needs additional env vars (e.g. OAuth secrets), the path-based injection logic at the top of the loop handles `handlers/auth/*` and `handlers/invitation/*`. For new env-bundle categories, extend the if-chain.
5. Run `npx tsc --noEmit` to verify compilation.

## Stream Processors

Stream processors live in `lib/stream-processors/` and are wired in `PlatformStack` (because they need direct access to the Table construct, not just the ARN). See `lib/stream-processors/README.md` for the loop-safety contract.

**Filter pattern**: DynamoDB Stream filters cannot use `contains` for substring matches and the tenant-prefixed PK precludes `prefix`-based filtering. The current filter is intentionally broad (`PK exists`) and each processor applies its own application-level guard (`isMemberRecord()`, etc.). When adding a new processor, follow the same pattern and document the loop-safety guarantee in the processor's header comment.

## ESM `__dirname` Polyfill

CDK code is ESM but file-relative paths are still needed (e.g. for `entry(...)` and `Source.asset(...)`). The polyfill is required in **every** stack file:

```ts
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
```

Forgetting this triggers a `__dirname is not defined in ES module scope` error at synth time.

## Environment Variable Loading

`bin/infra.ts` loads `infra/.env` via `dotenv` using a path computed from `import.meta.url` so it works regardless of the working directory:

```ts
dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env') });
```

Required variables for a real deploy: `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `INVITATION_HMAC_SECRET`. The `requireEnv()` helper in `backend-stack.ts` skips the requirement during synth/diff (when `aws:cdk:bundling-stacks` context indicates a non-deploy operation), so `cdk synth` can run without secrets.

## CloudFront `/api/*` Proxy

`FrontendStack` adds a behavior on `/api/*` that forwards to the API Gateway domain (extracted from the SSM `API_URL` via `Fn.split('/', apiUrl)`). This gives the SPA same-origin requests so `httpOnly` cookies work without CORS.

- `cachePolicy: CachePolicy.CACHING_DISABLED` — never cache API responses
- `originRequestPolicy: ALL_VIEWER_EXCEPT_HOST_HEADER` — forward auth headers and cookies, drop the Host header

## Anti-Patterns

- Hard-coding stack-to-stack ARNs or names in code
- Adding `Table.fromTableName()` for cross-stack reads — always use ARN with `fromTableArn` so resources are correctly cross-stack-importable
- Bundling `@aws-sdk/*` into a Lambda
- Using CommonJS-only Node patterns (`__dirname` without polyfill, `require()`)
- Putting business logic in CDK code — code under `lib/stream-processors/` is the only Lambda-runtime code in `infra/`; everything else is infrastructure declaration
