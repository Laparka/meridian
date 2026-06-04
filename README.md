# Meridian — Team Availability Scheduler

Meridian is a full-stack team availability scheduling application. Members join workspaces, set recurring availability windows, mark time-off, and coordinate schedules. The stack is a React SPA backed by serverless AWS infrastructure (Lambda, API Gateway, DynamoDB, CloudFront).

## Project Structure

```
meridian/        # React 19 + Vite + Tailwind CSS frontend
backend/         # Serverless Lambda handlers + shared DynamoDB layer (Node 20)
infra/           # AWS CDK stacks (Platform, Backend, Frontend) + DDB stream processors
docs/            # Authoritative system docs (current + archived planning artifacts)
.cursor/rules/   # Project-wide steering rules for AI agents
```

Each top-level project has its own `README.md`, and [`docs/README.md`](docs/README.md) is the index for cross-cutting documentation.

## Prerequisites

- **Node.js 20+** and **npm**
- **AWS CLI** configured with credentials (for deployment)
- A **Google OAuth 2.0** client ID/secret (see [AUTH-MODULE.md](docs/AUTH-MODULE.md))

## Quick Start

### Frontend (local development)

```bash
cd meridian
cp .env.example .env
npm install
npm run dev
```

Runs at `http://localhost:5173` in local/mock mode by default.

### Backend (type-check & tests)

```bash
cd backend
cp .env.example .env    # fill in secrets
npm install
npm run typecheck
npx vitest run
```

The backend runs as AWS Lambda functions — there is no local server. Use `VITE_API_MODE=local` in the frontend for offline development.

### Infrastructure (deploy to AWS)

Deployment uses AWS SSO for authentication — no long-lived access keys needed.

```bash
cd infra
npm install

# 1. Configure your AWS SSO profile (one-time setup)
#    Copy infra/aws-sso-config.example into ~/.aws/config
#    and fill in your SSO portal URL, account ID, and role name.

# 2. Log in via SSO (opens browser)
npm run login

# 3. Set application secrets (see backend/.env.example)
#    export JWT_SECRET="..." GOOGLE_CLIENT_ID="..." etc.

# 4. Deploy all stacks
npm run deploy
```

See [aws-deployment-guide.md](infra/aws-deployment-guide.md) for full step-by-step instructions including SSO setup.

## Documentation

Start at [`docs/README.md`](docs/README.md) for the full index. Quick links:

| Document | Read this when... |
|----------|-------------------|
| [docs/CURRENT-ARCHITECTURE.md](docs/CURRENT-ARCHITECTURE.md) | You want a 5-minute snapshot of the live system |
| [docs/BACKEND-SYSTEM-DESIGN.md](docs/BACKEND-SYSTEM-DESIGN.md) | You need the authoritative backend spec (schema, routes, design decisions) |
| [docs/SYSTEM-OF-RECORDS.md](docs/SYSTEM-OF-RECORDS.md) | You're tracing how records are read/written, or checking the open-issues list |
| [docs/AUTH-MODULE.md](docs/AUTH-MODULE.md) | You're touching Google OAuth, JWT, or the authorizer |
| [docs/MODULE-AVAILABILITY.md](docs/MODULE-AVAILABILITY.md) | You're working on availability/heatmap logic |
| [docs/MODULE-INVITATION.md](docs/MODULE-INVITATION.md) | You're working on invitations or invitation codes |
| [backend/README.md](backend/README.md) | You need backend project layout, env vars, conventions |
| [backend/shared/README.md](backend/shared/README.md) | You need DynamoDB record catalog, mappers, db.ts API |
| [infra/README.md](infra/README.md) | You need CDK stack inventory, SSM contract, bundling rules |
| [infra/aws-deployment-guide.md](infra/aws-deployment-guide.md) | You're deploying for the first time (SSO setup → first deploy) |
| [meridian/AGENTS.md](meridian/AGENTS.md) | You're working in the SPA |
| [meridian/docs/REST-API-CONTRACT.md](meridian/docs/REST-API-CONTRACT.md) | You need the wire contract |
| [meridian/docs/plans/PRODUCT-ROADMAP.md](meridian/docs/plans/PRODUCT-ROADMAP.md) | You want feature roadmap status |

Archived planning artifacts (build phases, post-implementation audit, frontend wiring plan) live under [docs/history/](docs/history/) and are clearly banner-marked as not maintained.

## License

Private — not licensed for redistribution.
