# Meridian Infrastructure (CDK)

AWS CDK app that deploys Meridian as a 3-stack architecture: Platform, Backend, Frontend. All stacks are independently deployable; cross-stack data flows through SSM parameters.

## Stack Inventory

```
infra/
├── bin/
│   └── infra.ts                    # CDK app entry — instantiates 3 stacks, loads infra/.env via dotenv
├── lib/
│   ├── ssm-paths.ts                # Single source of truth for SSM parameter paths (cross-stack contract)
│   ├── platform-stack.ts           # MeridianPlatform — DynamoDB + LSI + Streams + S3 + 2 stream processors
│   ├── backend-stack.ts            # MeridianBackend — HTTP API v2 + Lambda Authorizer + 28 handler Lambdas
│   ├── frontend-stack.ts           # MeridianFrontend — S3 SPA + CloudFront + ACM + Route 53 + /api/* proxy
│   └── stream-processors/          # See stream-processors/README.md
│       ├── membership-counter.ts   # Maintains WorkspaceRecord.memberCount
│       └── member-profile-sync.ts  # Maintains UserProfileRecord.availableWorkspaces
├── cdk.json                        # CDK config (entry: 'npx tsx bin/infra.ts')
├── cdk.context.json                # Cached HostedZone lookups (commit this)
├── tsconfig.json
├── package.json                    # @meridian/infra
├── .env / .env.example             # Secrets injected into Lambda env at deploy time
└── aws-deployment-guide.md         # Step-by-step SSO setup + first deploy walkthrough
```

## Stack Architecture

| Stack | Owns | RemovalPolicy | Deploy Frequency |
|---|---|---|---|
| `MeridianPlatform` | DynamoDB table (`MeridianTable`), `OwnerIdIndex` LSI, DDB Streams, S3 uploads bucket, 2 stream processors | RETAIN (data survives `cdk destroy`) | Rare (schema changes) |
| `MeridianBackend` | HTTP API v2, Lambda Authorizer, 28 handler Lambdas, throttling | DESTROY (recreated on deploy) | Every backend code change |
| `MeridianFrontend` | S3 SPA bucket, CloudFront distribution, ACM cert, Route 53 alias, `/api/*` proxy behavior, BucketDeployment | DESTROY (rebuilt on deploy) | Every SPA rebuild |

## Cross-Stack Contract (SSM)

Stacks **never** reference each other directly. All shared data flows through SSM parameters declared in [`lib/ssm-paths.ts`](./lib/ssm-paths.ts):

| SSM Path | Producer | Consumer | Purpose |
|---|---|---|---|
| `/meridian/platform/table-name` | PlatformStack | BackendStack (Lambda env) + stream processors | DynamoDB table name |
| `/meridian/platform/table-arn` | PlatformStack | BackendStack (`Table.fromTableArn`) | DynamoDB table ARN for `grantReadWriteData` |
| `/meridian/platform/uploads-bucket-name` | PlatformStack | (future) BackendStack | Presigned upload handlers |
| `/meridian/platform/uploads-bucket-arn` | PlatformStack | (future) BackendStack | Bucket grants |
| `/meridian/backend/api-url` | BackendStack | FrontendStack (CloudFront `/api/*` origin) | API Gateway HTTP API endpoint URL |

When adding a new cross-stack value, **add the path to `ssm-paths.ts` first**, then read/write it via `StringParameter.valueForStringParameter()` and `new StringParameter(this, ...)`.

## Lambda Bundling Strategy

Every handler is its own `NodejsFunction` with esbuild bundling. Shared defaults in `backend-stack.ts`:

```ts
const lambdaDefaults = {
  projectRoot: REPO_ROOT,
  handler: 'handler',
  runtime: Runtime.NODEJS_20_X,
  memorySize: 512,
  timeout: Duration.seconds(15),
  bundling: {
    format: OutputFormat.ESM,            // backend code is ESM-only
    minify: true,
    sourceMap: true,
    externalModules: ['@aws-sdk/*'],     // pre-installed in Node 20 Lambda runtime
  },
};
```

This produces ~10–25KB bundles (each handler tree-shaken to only what it transitively imports from `backend/`).

### Per-Handler Env-Var Injection

`backend-stack.ts` injects extra env vars based on handler path:

| Handler path | Extra env |
|---|---|
| `handlers/auth/*` | `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| `handlers/invitation/*` | `INVITATION_HMAC_SECRET` |
| (all handlers) | `TABLE_NAME` |
| Authorizer | `JWT_SECRET`, `TABLE_NAME` |

To add a new env-var category, extend the if-chain in the route loop in `backend-stack.ts`.

## API Gateway

HTTP API v2 (not REST API v1). One Lambda Authorizer (`HttpLambdaAuthorizer`) with `identitySource: ['$request.header.Cookie']` and 5-minute results cache. Default rate-limit: 10 req/s, 20 burst (per stage).

Routes are declared in a `routes` array in `backend-stack.ts`:

```ts
{ name: 'CreateWorkspace', entry: entry('handlers/workspace/create-workspace.ts'),
  method: HttpMethod.POST, path: '/api/workspaces' }
```

`noAuth: true` skips the authorizer (used for `POST /api/auth/google`, `POST /api/auth/logout`, `GET /api/invitations/{code}`).

## CloudFront

`FrontendStack` adds a behavior on `/api/*` that origins to the API Gateway domain (extracted from the SSM `API_URL` via `Fn.split('/', apiUrl)`). This gives the SPA same-origin requests so `httpOnly` cookies work without CORS configuration.

- `cachePolicy: CachePolicy.CACHING_DISABLED` — never cache API responses
- `originRequestPolicy: ALL_VIEWER_EXCEPT_HOST_HEADER` — forwards auth headers and cookies, drops Host

The default behavior serves `index.html` from S3 with a CloudFront Function (`spaRewrite`) that rewrites any URL without an extension to `/index.html` for SPA client-side routing.

## Stream Processors

Two DynamoDB Streams Lambdas live in `MeridianPlatform` (because they need direct access to the Table construct):

- `MembershipCounter` — maintains `WorkspaceRecord.memberCount`
- `MemberProfileSync` — maintains `UserProfileRecord.availableWorkspaces`

See [`lib/stream-processors/README.md`](./lib/stream-processors/README.md) for the loop-safety contract and how to add a new processor.

## Deployment

```bash
cd infra
npm install

# One-time: set up AWS SSO profile (see aws-deployment-guide.md)
npm run login                          # opens browser, refreshes credentials

# Set required env vars (or populate infra/.env)
export JWT_SECRET="..."
export GOOGLE_CLIENT_ID="..."
export GOOGLE_CLIENT_SECRET="..."
export INVITATION_HMAC_SECRET="..."

# Deploy all stacks (in order: Platform → Backend → Frontend)
npm run deploy

# Or individually
npm run deploy:platform
npm run deploy:backend
npm run deploy:frontend

# Inspect changes without deploying
npm run diff

# Tear down (won't delete DynamoDB data due to RETAIN policy)
npm run destroy
```

See [`aws-deployment-guide.md`](./aws-deployment-guide.md) for the complete first-time setup walkthrough.

## Required Environment Variables (deploy time)

| Variable | Required | Stored in | Used in |
|---|---|---|---|
| `JWT_SECRET` | Yes | Lambda env (Authorizer + auth handlers) | JWT sign/verify |
| `GOOGLE_CLIENT_ID` | Yes | Lambda env (`handlers/auth/*`) | OAuth code exchange |
| `GOOGLE_CLIENT_SECRET` | Yes | Lambda env (`handlers/auth/*`) | OAuth code exchange (server-side only) |
| `INVITATION_HMAC_SECRET` | Yes | Lambda env (`handlers/invitation/*`) | Invitation HMAC sign/verify |
| `CDK_DEFAULT_ACCOUNT` | Synth | CDK build | Stack `env.account` |
| `CDK_DEFAULT_REGION` | Synth | CDK build (defaults `us-east-1`) | Stack `env.region` |

`requireEnv()` in `backend-stack.ts` only enforces presence during real deploys (detected via `aws:cdk:bundling-stacks` context) — `cdk synth` and `cdk diff` work without secrets, returning empty strings.

## Domain Configuration

Pass via CDK context (or hard-code defaults in `bin/infra.ts`):

```bash
npx cdk deploy --all --context domainName=mydomain.com --context subdomain=meridian
```

`HostedZone.fromLookup` requires a Route 53 hosted zone for `domainName` to exist in the target account. The lookup is cached in `cdk.context.json` (commit it).

## Conventions

See [`.cursor/rules/cdk-stacks.md`](./.cursor/rules/cdk-stacks.md) for the full ruleset (auto-attached to `infra/**/*.ts`):

- 3 stacks, no more no less
- SSM-only cross-stack refs, declared in `ssm-paths.ts`
- Per-handler `NodejsFunction` with ESM + `externalModules: ['@aws-sdk/*']`
- ESM `__dirname` polyfill in every stack file
- Stream processors live in PlatformStack (need direct Table reference) and document loop safety in their headers

## Operational Concerns

| Concern | Status | Reference |
|---|---|---|
| Tenant seeding (`tenant-public`) | **Not seeded** — auth service treats it as virtual | [`docs/SYSTEM-OF-RECORDS.md`](../docs/SYSTEM-OF-RECORDS.md) P4 |
| Monitoring/alarms | Not configured | TD/future work |
| Per-tenant rate limiting | Default global throttling only (10 rps / 20 burst) | [`docs/IMPLEMENTATION-AUDIT.md`](../docs/history/IMPLEMENTATION-AUDIT.md) §8.12 |
| DynamoDB point-in-time recovery | Not enabled | TD |
| CloudWatch log retention | Default (never expire) | TD |
| Secret rotation (`JWT_SECRET`) | Manual: redeploy with new value | TD |
