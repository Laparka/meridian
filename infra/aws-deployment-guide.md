# AWS CDK Deployment Guide — Meridian SPA

Deploy the Meridian single-page app to `YOUR_SUBDOMAIN.YOUR_DOMAIN` using AWS CDK with S3, CloudFront, ACM, and Route 53.

Replace these placeholders throughout the guide:

| Placeholder | Example | Meaning |
|---|---|---|
| `YOUR_ACCOUNT_ID` | `123456789012` | Your AWS account ID |
| `YOUR_DOMAIN` | `mydomain.com` | Your Route 53 registered domain |
| `YOUR_SUBDOMAIN` | `meridian` | Subdomain prefix for the app |

---

## Prerequisites

- **AWS account** (any type — personal, organizational, or sandbox)
- **AWS CLI v2** installed ([install guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)) — verify with `aws --version`
- **Node.js 20+** and **npm** installed
- **Meridian dependencies** installed (`cd meridian && npm install`)
- **Route 53 hosted zone** for `YOUR_DOMAIN` exists (verify after SSO setup: `aws route53 list-hosted-zones --profile meridian`)
- **Application secrets** ready: `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `INVITATION_HMAC_SECRET` (see [`backend/.env.example`](../backend/.env.example))

> The subdomain (`YOUR_SUBDOMAIN.YOUR_DOMAIN`) does **not** need to exist beforehand. CDK creates the DNS record for it as part of the deployment.

---

## Step 1 — Set Up AWS IAM Identity Center (SSO)

Meridian uses **IAM Identity Center** (formerly AWS SSO) for CLI authentication. Instead of storing long-lived access keys on disk, you log in via your browser each session — the CLI receives short-lived temporary credentials automatically.

> **Already have IAM Identity Center enabled?** Skip to [Step 1d](#1d-configure-the-cli-profile).

### 1a. Enable IAM Identity Center

1. Sign in to the **AWS Management Console** as an admin (root or IAM user with full access)
2. Navigate to **IAM Identity Center** (search for it in the top search bar)
3. Click **Enable**
   - If prompted to create an AWS Organization, accept — Identity Center requires one, and it's free for a single account
   - Choose **Enable with AWS Organizations** (recommended)
4. Wait a few seconds. The IAM Identity Center dashboard appears with your **AWS access portal URL** — it looks like:

   ```
   https://d-9067642d72.awsapps.com/start
   ```

   **Save this URL** — it is your `sso_start_url` for the CLI profile.

### 1b. Create a User

1. In the IAM Identity Center console, go to **Users** → **Add user**
2. Fill in:
   - **Username**: your email or a short alias (e.g. `admin`)
   - **Email**: your email address (for password reset and MFA)
   - **First name** / **Last name**: your name
3. Click **Next** → skip group assignment for now → **Add user**
4. You'll receive an email to set your password. Complete the setup and optionally enable MFA.

### 1c. Create a Permission Set and Assign It

**Create a permission set:**

1. Go to **Permission sets** (under Multi-account permissions) → **Create permission set**
2. Choose **Predefined permission set** → **AdministratorAccess**
3. Set session duration (e.g. 8 hours — this is how long `aws sso login` credentials last)
4. Click **Create**

**Assign it to your account:**

1. Go to **AWS accounts** (under Multi-account permissions)
2. Select your AWS account → **Assign users or groups**
3. Select the **user** you created in step 1b
4. Select the **AdministratorAccess** permission set
5. Click **Submit**

You can now log in at your AWS access portal URL and access the account.

### 1d. Configure the CLI Profile

An example profile template is at [`infra/aws-sso-config.example`](./aws-sso-config.example).

Add the following block to your `~/.aws/config` file (create the file if it doesn't exist), replacing the placeholders with your actual values:

```ini
[profile meridian]
sso_start_url  = https://d-XXXXXXXXXX.awsapps.com/start
sso_region     = us-east-1
sso_account_id = 123456789012
sso_role_name  = AdministratorAccess
region         = us-east-1
output         = json
```

| Field | Value |
|---|---|
| `sso_start_url` | The AWS access portal URL from step 1a |
| `sso_region` | The region where you enabled Identity Center (usually `us-east-1`) |
| `sso_account_id` | Your 12-digit AWS account ID (visible in the console top-right menu) |
| `sso_role_name` | The permission set name from step 1c (e.g. `AdministratorAccess`) |
| `region` | The AWS region for deployments (`us-east-1` recommended — CloudFront needs certs here) |

> **Tip:** You can also run `aws configure sso` and follow the interactive prompts — it writes the profile for you.

### 1e. Log In via SSO

```bash
cd infra
npm run login
```

This runs `aws sso login --profile meridian`. Your browser opens to the SSO portal. Sign in with the user from step 1b, confirm the authorization code displayed in your terminal, and the CLI receives temporary credentials.

### 1f. Verify

```bash
aws sts get-caller-identity --profile meridian
```

You should see output like:

```json
{
    "UserId": "AROA...:admin",
    "Account": "123456789012",
    "Arn": "arn:aws:sts::123456789012:assumed-role/AWSReservedSSO_AdministratorAccess_.../admin"
}
```

If your session expires later, just run `npm run login` again.

---

## Step 2 — Install CDK CLI

```bash
npm install -g aws-cdk
cdk --version
```

---

## Step 3 — Bootstrap CDK (one-time per account/region)

This creates a staging S3 bucket and IAM roles that CDK uses internally for deployments.

```bash
cdk bootstrap aws://YOUR_ACCOUNT_ID/us-east-1 --profile meridian
```

Find your account ID:

```bash
aws sts get-caller-identity --profile meridian --query Account --output text
```

> **Why us-east-1?** CloudFront requires its ACM certificate to be in us-east-1. Putting the entire stack there avoids cross-region complexity.

---

## Step 4 — Scaffold the infra folder

```bash
cd meridian
mkdir infra && cd infra
npx cdk init app --language typescript
```

This creates `bin/`, `lib/`, `cdk.json`, `package.json`, `tsconfig.json`, and a sample stack file.

Delete the auto-generated sample stack (its name depends on the folder name, e.g. `lib/infra-stack.ts`):

```bash
# Check what was generated
ls lib/
# Delete the sample stack file (not needed — we create our own below)
```

Add `cdk.out/` to `.gitignore` inside `infra/`:

```bash
echo "cdk.out/" >> .gitignore
```

---

## Step 5 — Edit `bin/infra.ts`

Replace the contents of `infra/bin/infra.ts` with:

```typescript
import 'source-map-support/register';
import { App } from 'aws-cdk-lib';
import { MeridianStack } from '../lib/meridian-stack';

const app = new App();
new MeridianStack(app, 'MeridianStack', {
  env: { account: 'YOUR_ACCOUNT_ID', region: 'us-east-1' },
  domainName: 'YOUR_DOMAIN',
  subdomain: 'YOUR_SUBDOMAIN',
});
```

---

## Step 6 — Create `lib/meridian-stack.ts`

Create the file `infra/lib/meridian-stack.ts` with:

```typescript
import {
  Stack, StackProps, RemovalPolicy, Duration, CfnOutput,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Bucket, BlockPublicAccess } from 'aws-cdk-lib/aws-s3';
import { Distribution, ViewerProtocolPolicy } from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import {
  Certificate, CertificateValidation,
} from 'aws-cdk-lib/aws-certificatemanager';
import {
  ARecord, HostedZone, RecordTarget,
} from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import { BucketDeployment, Source } from 'aws-cdk-lib/aws-s3-deployment';

interface MeridianStackProps extends StackProps {
  domainName: string;
  subdomain: string;
}

export class MeridianStack extends Stack {
  constructor(scope: Construct, id: string, props: MeridianStackProps) {
    super(scope, id, props);

    const fullDomain = `${props.subdomain}.${props.domainName}`;

    // 1. Look up the existing Route 53 hosted zone for your domain
    const zone = HostedZone.fromLookup(this, 'Zone', {
      domainName: props.domainName,
    });

    // 2. SSL/TLS certificate — validated automatically via Route 53 DNS
    const certificate = new Certificate(this, 'Certificate', {
      domainName: fullDomain,
      validation: CertificateValidation.fromDns(zone),
    });

    // 3. S3 bucket for static files (private — only CloudFront can read)
    const siteBucket = new Bucket(this, 'SiteBucket', {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
    });

    // 4. CloudFront distribution — CDN in front of S3
    const distribution = new Distribution(this, 'Distribution', {
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      domainNames: [fullDomain],
      certificate,
      defaultRootObject: 'index.html',
      // Return index.html for unknown paths so SPA client-side routing works
      errorResponses: [{
        httpStatus: 403,
        responseHttpStatus: 200,
        responsePagePath: '/index.html',
        ttl: Duration.minutes(5),
      }],
    });

    // 5. DNS: YOUR_SUBDOMAIN.YOUR_DOMAIN → CloudFront
    new ARecord(this, 'AliasRecord', {
      zone,
      recordName: props.subdomain,
      target: RecordTarget.fromAlias(new CloudFrontTarget(distribution)),
    });

    // 6. Upload built SPA to S3 and invalidate CloudFront cache
    new BucketDeployment(this, 'DeployWebsite', {
      sources: [Source.asset('../dist')],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ['/*'],
    });

    new CfnOutput(this, 'SiteUrl', { value: `https://${fullDomain}` });
    new CfnOutput(this, 'DistributionId', {
      value: distribution.distributionId,
    });
  }
}
```

---

## Step 7 — Build the SPA

```bash
cd meridian
npm run build
```

Verify `meridian/dist/` contains `index.html` and hashed asset files.

---

## Step 8 — Preview the infrastructure diff

```bash
cd infra
npm run diff
```

Read the output. It should list creation of:

- S3 bucket
- CloudFront distribution
- ACM certificate
- Route 53 A record
- BucketDeployment (Lambda-backed custom resource)

---

## Step 9 — Set Application Secrets and Deploy

CDK reads secrets from `infra/.env` via dotenv at synth/deploy time and injects them into Lambda environment variables. Copy the example and fill in your values:

```bash
cd infra
cp .env.example .env
```

Edit `infra/.env`:

```ini
JWT_SECRET=<generate: node -e "console.log(crypto.randomUUID())">
GOOGLE_CLIENT_ID=<from Google Cloud Console>
GOOGLE_CLIENT_SECRET=<from Google Cloud Console>
INVITATION_HMAC_SECRET=<generate: node -e "console.log(crypto.randomUUID())">
CDK_DEFAULT_ACCOUNT=<your 12-digit AWS account ID>
CDK_DEFAULT_REGION=us-east-1
```

> **Never commit `infra/.env` to git.** It is already in `.gitignore`.

The `.env` file is resolved relative to `infra/bin/infra.ts` (not the working directory), so `npm run deploy` works from any directory.

**Alternative — shell environment variables** (override `.env` values if both are set):

PowerShell: `$env:GOOGLE_CLIENT_ID = "your-id"`
Bash: `export GOOGLE_CLIENT_ID="your-id"`

Then deploy:

```bash
cd infra
npm run login          # SSO login (opens browser)
npm run deploy         # deploys all 3 stacks
```

Or deploy stacks individually:

```bash
npm run deploy:platform   # DynamoDB, S3 — run first on initial deploy
npm run deploy:backend    # Lambda, API Gateway
npm run deploy:frontend   # S3 SPA, CloudFront, ACM, Route 53
```

Type `y` when prompted to approve IAM changes.

> **First deploy takes 15–40 minutes.** Most of the wait is CloudFront distribution creation and ACM certificate DNS validation propagation. Subsequent deploys (code-only changes) take 2–5 minutes.

---

## Step 10 — Verify

- [ ] Visit `https://YOUR_SUBDOMAIN.YOUR_DOMAIN` — app loads
- [ ] Visit `https://YOUR_SUBDOMAIN.YOUR_DOMAIN/workspaces/demo/schedule` — still loads (not 404), confirming SPA routing works
- [ ] Padlock icon shows valid HTTPS certificate
- [ ] `http://` redirects to `https://`

---

## Redeploying after code changes

```bash
npm run login              # if SSO session expired

# Backend changes only
cd infra
npm run deploy:backend

# Frontend changes only
cd meridian && npm run build
cd ../infra
npm run deploy:frontend
```

The `BucketDeployment` construct uploads changed files to S3 and invalidates the CloudFront cache (`distributionPaths: ['/*']`).

---

## Resource Reference

| Resource | What it does |
|---|---|
| **HostedZone.fromLookup** | Finds your existing `YOUR_DOMAIN` zone so CDK can add DNS records to it |
| **Certificate** | Free ACM SSL cert for `YOUR_SUBDOMAIN.YOUR_DOMAIN`, validated by CDK adding a CNAME to your hosted zone |
| **S3 Bucket** | Stores the built `dist/` files. Fully private — only CloudFront can read via Origin Access Control |
| **CloudFront Distribution** | CDN edge network. Terminates HTTPS, caches assets, returns `index.html` for unknown paths (SPA routing) |
| **ARecord** | DNS alias: `YOUR_SUBDOMAIN.YOUR_DOMAIN` points to the CloudFront distribution |
| **BucketDeployment** | Uploads `dist/` contents to S3 and invalidates CloudFront cache on each deploy |

---

## Cost

Assuming you already pay $0.50/month for the Route 53 hosted zone and an annual domain registration fee.

| Service | Monthly cost | Notes |
|---|---|---|
| ACM certificate | $0.00 | Free |
| S3 storage | ~$0.01 | SPA build is ~2–5 MB |
| S3 requests | ~$0.01 | Cache misses + deploy uploads |
| CloudFront | $0.00 | Free tier: 1 TB transfer + 10M requests/month |
| Route 53 queries | ~$0.01 | $0.40 per million queries |
| **Total additional** | **~$0.00–0.03** | On top of existing $0.50/month |

---

## npm Scripts Reference

All scripts in `infra/package.json` pass `--profile meridian` automatically.

| Script | CDK command | What it does |
|---|---|---|
| `npm run login` | `aws sso login` | Open browser for SSO authentication |
| `npm run synth` | `cdk synth` | Output the CloudFormation template (debugging) |
| `npm run diff` | `cdk diff --all` | Show what will change on next deploy |
| `npm run deploy` | `cdk deploy --all` | Deploy all 3 stacks |
| `npm run deploy:platform` | `cdk deploy MeridianPlatform` | Deploy DynamoDB + S3 only |
| `npm run deploy:backend` | `cdk deploy MeridianBackend` | Deploy Lambda + API Gateway only |
| `npm run deploy:frontend` | `cdk deploy MeridianFrontend` | Deploy SPA + CloudFront only |
| `npm run destroy` | `cdk destroy --all` | Tear down all stacks |

---

## Troubleshooting

**`GOOGLE_CLIENT_ID environment variable is not set` (runtime Lambda error)** — The Lambda was deployed with empty secrets. Open `infra/.env` and verify all four secrets (`JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `INVITATION_HMAC_SECRET`) have values. Then redeploy the backend: `cd infra && npm run deploy:backend`. The Lambda environment variables are set at deploy time, not at runtime — a redeploy is required for changes to take effect.

**"The SSO session associated with this profile has expired"** — Run `npm run login` (or `aws sso login --profile meridian`) to re-authenticate. SSO sessions typically last 1–12 hours depending on your IAM Identity Center configuration.

**"Cannot find hosted zone"** — Your AWS CLI credentials must have access to the Route 53 hosted zone. Verify with `aws route53 list-hosted-zones --profile meridian`.

**Certificate validation hangs** — CDK creates a DNS validation CNAME in Route 53. If it does not resolve within 30 minutes, check the Route 53 console for the `_acme-challenge.YOUR_SUBDOMAIN.YOUR_DOMAIN` CNAME record. It should exist and point to an ACM validation endpoint.

**403 after deploy** — CloudFront might still be serving cached content. Wait a few minutes or manually invalidate: `aws cloudfront create-invalidation --distribution-id DIST_ID --paths "/*"`.

**SPA routes return 404** — Confirm the `errorResponses` block in the CloudFront distribution config. The 403-to-200 rewrite is what makes `/workspaces/*/schedule` work.

---

## Future: Multi-Stack Architecture (Platform + Backend + Frontend)

When the backend is ready, the infrastructure splits into **three fully independent stacks**. They communicate through SSM Parameter Store — not constructor props — so each stack can be deployed, destroyed, and redeployed on its own without touching the others.

```
  PlatformStack             BackendStack            FrontendStack
  (deploy once)             (deploy on API          (deploy on SPA
                             code changes)           rebuilds)
  ┌─────────────┐           ┌──────────────┐        ┌──────────────┐
  │ DynamoDB    │──writes──►│              │        │              │
  │ S3 Uploads  │  SSM      │ reads SSM    │        │ reads SSM    │
  │             │  params   │ Lambda       │─writes─► reads API URL│
  └─────────────┘           │ API Gateway  │  SSM   │ CloudFront   │
                            └──────────────┘  param │ S3 SPA       │
                                                    │ ACM + DNS    │
                                                    └──────────────┘
```

### How stacks communicate

Each stack **writes** its outputs to SSM Parameter Store. Downstream stacks **read** those parameters at deploy time. No direct object references, no CDK cross-stack exports.

| SSM Parameter | Written by | Read by |
|---|---|---|
| `/meridian/platform/users-table-name` | PlatformStack | BackendStack |
| `/meridian/platform/users-table-arn` | PlatformStack | BackendStack |
| `/meridian/platform/uploads-bucket-name` | PlatformStack | BackendStack |
| `/meridian/platform/uploads-bucket-arn` | PlatformStack | BackendStack |
| `/meridian/backend/api-url` | BackendStack | FrontendStack |

### Stack responsibilities

| Stack | Contains | Deploy frequency | Deletion risk |
|---|---|---|---|
| **PlatformStack** | DynamoDB tables, uploads S3 bucket | Rarely (schema changes only) | `RETAIN` — data survives `cdk destroy` |
| **BackendStack** | Lambda, API Gateway | On backend code changes | Safe to destroy/recreate — no user data |
| **FrontendStack** | SPA S3 bucket, CloudFront, ACM cert, Route 53 record | On SPA rebuilds | Safe to destroy/recreate — no user data |

### Why this separation matters

- `cdk deploy MeridianBackend` updates Lambda code without touching DynamoDB or CloudFront
- `cdk deploy MeridianFrontend` uploads new SPA files without touching Lambda or DynamoDB
- `cdk destroy MeridianBackend` removes Lambda + API Gateway but DynamoDB tables and uploads survive
- `cdk destroy MeridianFrontend` removes CloudFront but data and API survive
- Each stack can live in its own CDK app or even its own repo if needed later

---

### Shared SSM parameter paths: `lib/ssm-paths.ts`

```typescript
export const SSM = {
  TABLE_NAME: '/meridian/platform/table-name',
  TABLE_ARN:  '/meridian/platform/table-arn',
  UPLOADS_BUCKET_NAME: '/meridian/platform/uploads-bucket-name',
  UPLOADS_BUCKET_ARN:  '/meridian/platform/uploads-bucket-arn',
  API_URL: '/meridian/backend/api-url',
} as const;
```

---

### Entry point: `bin/infra.ts`

No cross-references between stacks. Each is instantiated independently.

```typescript
import 'source-map-support/register';
import { App } from 'aws-cdk-lib';
import { PlatformStack } from '../lib/platform-stack';
import { BackendStack } from '../lib/backend-stack';
import { FrontendStack } from '../lib/frontend-stack';

const app = new App();
const env = { account: 'YOUR_ACCOUNT_ID', region: 'us-east-1' };

new PlatformStack(app, 'MeridianPlatform', { env });
new BackendStack(app, 'MeridianBackend', { env });
new FrontendStack(app, 'MeridianFrontend', {
  env,
  domainName: 'YOUR_DOMAIN',
  subdomain: 'YOUR_SUBDOMAIN',
});
```

---

### `lib/platform-stack.ts` — Data that must survive everything

Creates the single DynamoDB table (`MeridianTable`) and the shared uploads bucket, then writes their names and ARNs to SSM so other stacks can find them. See [`BACKEND-SYSTEM-DESIGN.md` § 4](../docs/BACKEND-SYSTEM-DESIGN.md#4-dynamodb-table-design) for the full table design.

```typescript
import { Stack, StackProps, RemovalPolicy } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Table, BillingMode, AttributeType } from 'aws-cdk-lib/aws-dynamodb';
import { Bucket, BlockPublicAccess } from 'aws-cdk-lib/aws-s3';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { SSM } from './ssm-paths';

export class PlatformStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // Single table design — all entities in one table.
    // PK/SK composition and record_type discriminator are handled
    // by the backend shared/db.ts layer.
    const table = new Table(this, 'MeridianTable', {
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.RETAIN,
      stream: StreamViewType.NEW_AND_OLD_IMAGES,
    });

    const uploadsBucket = new Bucket(this, 'UploadsBucket', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    new StringParameter(this, 'TableNameParam', {
      parameterName: SSM.TABLE_NAME,
      stringValue: table.tableName,
    });
    new StringParameter(this, 'TableArnParam', {
      parameterName: SSM.TABLE_ARN,
      stringValue: table.tableArn,
    });
    new StringParameter(this, 'UploadsBucketNameParam', {
      parameterName: SSM.UPLOADS_BUCKET_NAME,
      stringValue: uploadsBucket.bucketName,
    });
    new StringParameter(this, 'UploadsBucketArnParam', {
      parameterName: SSM.UPLOADS_BUCKET_ARN,
      stringValue: uploadsBucket.bucketArn,
    });
  }
}
```

> `RemovalPolicy.RETAIN` means CloudFormation will **not** delete these resources even if you run `cdk destroy MeridianPlatform`. You would have to delete them manually in the AWS console.

---

### `lib/backend-stack.ts` — Stateless compute, safe to destroy/recreate

Reads platform resource names from SSM, reconstructs references with `fromTableArn` / `fromBucketArn`, creates per-handler Lambda functions with a shared HTTP API, and writes its own API URL to SSM.

The backend uses **one Lambda per operation** (not a single catch-all). Each handler is a separate `NodejsFunction` with its own esbuild entry point. See [`BACKEND-SYSTEM-DESIGN.md` § 7](../docs/BACKEND-SYSTEM-DESIGN.md#7-lambda-module-map) for the full handler list and route table.

```typescript
import { Stack, StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { Table } from 'aws-cdk-lib/aws-dynamodb';
import { Bucket } from 'aws-cdk-lib/aws-s3';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { SSM } from './ssm-paths';

interface HandlerRoute {
  name: string;
  entry: string;
  method: HttpMethod;
  path: string;
}

const routes: HandlerRoute[] = [
  // Auth
  { name: 'GoogleSignIn',      entry: 'backend/handlers/auth/google-sign-in.ts',              method: HttpMethod.POST,   path: '/api/auth/google' },
  { name: 'GetMe',             entry: 'backend/handlers/auth/get-me.ts',                      method: HttpMethod.GET,    path: '/api/auth/me' },
  { name: 'Logout',            entry: 'backend/handlers/auth/logout.ts',                      method: HttpMethod.POST,   path: '/api/auth/logout' },
  // Workspace
  { name: 'ListWorkspaces',    entry: 'backend/handlers/workspace/list-workspaces.ts',        method: HttpMethod.GET,    path: '/api/workspaces' },
  { name: 'CreateWorkspace',   entry: 'backend/handlers/workspace/create-workspace.ts',       method: HttpMethod.POST,   path: '/api/workspaces' },
  { name: 'GetWorkspace',      entry: 'backend/handlers/workspace/get-workspace.ts',          method: HttpMethod.GET,    path: '/api/workspaces/{wsId}' },
  { name: 'DeleteWorkspace',   entry: 'backend/handlers/workspace/delete-workspace.ts',       method: HttpMethod.DELETE,  path: '/api/workspaces/{wsId}' },
  // ... (remaining 24 handlers follow the same pattern — see BACKEND-SYSTEM-DESIGN.md § 7)
];

export class BackendStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const tableName = StringParameter.valueForStringParameter(this, SSM.TABLE_NAME);
    const tableArn = StringParameter.valueForStringParameter(this, SSM.TABLE_ARN);
    const uploadsBucketName = StringParameter.valueForStringParameter(this, SSM.UPLOADS_BUCKET_NAME);
    const uploadsBucketArn = StringParameter.valueForStringParameter(this, SSM.UPLOADS_BUCKET_ARN);

    const table = Table.fromTableArn(this, 'MeridianTable', tableArn);
    const uploadsBucket = Bucket.fromBucketArn(this, 'UploadsBucket', uploadsBucketArn);

    // Lambda Authorizer is implemented in backend-stack.ts (JwtAuthorizer).

    const httpApi = new HttpApi(this, 'HttpApi');

    const bundlingDefaults = {
      format: OutputFormat.ESM,
      minify: true,
      sourceMap: true,
      externalModules: ['@aws-sdk/*'],
    };

    for (const route of routes) {
      const fn = new NodejsFunction(this, route.name, {
        entry: route.entry,
        handler: 'handler',
        runtime: Runtime.NODEJS_20_X,
        environment: {
          TABLE_NAME: tableName,
          UPLOADS_BUCKET: uploadsBucketName,
        },
        bundling: bundlingDefaults,
      });

      table.grantReadWriteData(fn);
      if (route.entry.includes('auth/')) {
        uploadsBucket.grantReadWrite(fn);
      }

      httpApi.addRoutes({
        path: route.path,
        methods: [route.method],
        integration: new HttpLambdaIntegration(`${route.name}Integration`, fn),
      });
    }

    new StringParameter(this, 'ApiUrlParam', {
      parameterName: SSM.API_URL,
      stringValue: httpApi.apiEndpoint,
    });
  }
}
```

> The `routes` array above shows only a sample; the full list of ~31 handlers is defined in [`BACKEND-SYSTEM-DESIGN.md` § 7 Route Table](../docs/BACKEND-SYSTEM-DESIGN.md#route-table). Each handler bundles only its own transitive imports via esbuild, producing ~12–20 KB per function. `@aws-sdk/*` is excluded from bundles because it's pre-installed in the Lambda Node.js 20.x runtime.

---

### `lib/frontend-stack.ts` — SPA hosting, fully independent

Reads the backend API URL from SSM (if it exists). When the backend has not been deployed yet, the `/api/*` behavior is simply omitted — the SPA works standalone.

```typescript
import {
  Stack, StackProps, RemovalPolicy, Duration, CfnOutput, Fn,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Bucket, BlockPublicAccess } from 'aws-cdk-lib/aws-s3';
import {
  Distribution, ViewerProtocolPolicy,
  AllowedMethods, CachePolicy, OriginRequestPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin, HttpOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import {
  Certificate, CertificateValidation,
} from 'aws-cdk-lib/aws-certificatemanager';
import {
  ARecord, HostedZone, RecordTarget,
} from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import { BucketDeployment, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { SSM } from './ssm-paths';

interface FrontendStackProps extends StackProps {
  domainName: string;
  subdomain: string;
}

export class FrontendStack extends Stack {
  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, props);

    const fullDomain = `${props.subdomain}.${props.domainName}`;

    const zone = HostedZone.fromLookup(this, 'Zone', {
      domainName: props.domainName,
    });

    const certificate = new Certificate(this, 'Certificate', {
      domainName: fullDomain,
      validation: CertificateValidation.fromDns(zone),
    });

    const siteBucket = new Bucket(this, 'SiteBucket', {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
    });

    // Read the backend API URL from SSM (written by BackendStack)
    const apiUrl = StringParameter.valueForStringParameter(
      this, SSM.API_URL,
    );
    const apiDomain = Fn.select(2, Fn.split('/', apiUrl));

    const distribution = new Distribution(this, 'Distribution', {
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new HttpOrigin(apiDomain),
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          cachePolicy: CachePolicy.CACHING_DISABLED,
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
      },
      domainNames: [fullDomain],
      certificate,
      defaultRootObject: 'index.html',
      errorResponses: [{
        httpStatus: 403,
        responseHttpStatus: 200,
        responsePagePath: '/index.html',
        ttl: Duration.minutes(5),
      }],
    });

    new ARecord(this, 'AliasRecord', {
      zone,
      recordName: props.subdomain,
      target: RecordTarget.fromAlias(new CloudFrontTarget(distribution)),
    });

    new BucketDeployment(this, 'DeployWebsite', {
      sources: [Source.asset('../dist')],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ['/*'],
    });

    new CfnOutput(this, 'SiteUrl', { value: `https://${fullDomain}` });
    new CfnOutput(this, 'DistributionId', {
      value: distribution.distributionId,
    });
  }
}
```

> **Before the backend exists**: The SSM parameter `/meridian/backend/api-url` won't exist, so `cdk deploy MeridianFrontend` will fail. For the SPA-only phase (Steps 1–9), use the simpler `MeridianStack` from Step 5 which has no `/api/*` behavior. Switch to this `FrontendStack` when you deploy the backend.

---

### Deployment commands

Each stack is independently deployable. No ordering required after initial setup. All `npm run` scripts pass `--profile meridian` automatically.

```bash
cd infra
npm run login              # SSO login (opens browser)

# First time: deploy platform first (creates SSM params that others read)
npm run deploy:platform
npm run deploy:backend
npm run deploy:frontend
```

After initial setup, deploy only what changed:

```bash
# Backend logic changed — does not touch DynamoDB or CloudFront
npm run deploy:backend

# SPA rebuilt — does not touch Lambda or DynamoDB
cd ../meridian && npm run build
cd ../infra && npm run deploy:frontend

# New DynamoDB table or S3 config change (rare)
npm run deploy:platform
```

Destroy a stack without affecting the others:

```bash
# Tear down all stacks
npm run destroy

# Or target a specific stack:
npx cdk destroy MeridianBackend --profile meridian
npx cdk destroy MeridianFrontend --profile meridian
npx cdk destroy MeridianPlatform --profile meridian
```

### Request flow

- `GET  https://meridian.mydomain.com/` → CloudFront → S3 → `index.html`
- `GET  https://meridian.mydomain.com/workspaces/demo/schedule` → CloudFront → S3 → `index.html` (via error response)
- `GET  https://meridian.mydomain.com/api/auth/me` → CloudFront → API Gateway → Lambda → DynamoDB
- `POST https://meridian.mydomain.com/api/availability` → CloudFront → API Gateway → Lambda → DynamoDB

Everything is same-origin from the browser's perspective. No CORS headers needed.

### CloudFront `/api/*` behavior settings

| Setting | Reason |
|---|---|
| `CachePolicy.CACHING_DISABLED` | API responses should not be cached at the edge |
| `OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER` | Forwards query strings, headers, and cookies to API Gateway, but replaces the `Host` header so API Gateway accepts the request |
| `AllowedMethods.ALLOW_ALL` | Allows POST, PUT, DELETE, etc. (default only allows GET/HEAD) |
| `Fn.split` / `Fn.select` | Extracts the hostname from the API Gateway URL at deploy time (not known until CloudFormation creates the resource) |
