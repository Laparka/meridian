# Meridian — Team Availability Scheduler

A single-page React application for declaring and visualizing team availability across time zones. Users place time blocks on a weekly grid, see teammate overlaps via individual availability strips, and get "Best Slot" suggestions for optimal shared free time.

## Quick Start

```bash
cd meridian
npm install
npm run dev
```

The app starts in **local mode** by default — data is persisted to localStorage. The login page offers two paths:

- **"Sign in with Google"** — mock provider, creates a local-mode session with localStorage persistence
- **"See Demo"** — ephemeral in-memory demo with seeded data (3 workspaces, 60+ members)

## Type Checking

```bash
npx tsc --noEmit -p tsconfig.app.json
```

The root `tsconfig.json` has an empty `files` array — always target `tsconfig.app.json` for type checking.

## Production Build

```bash
npx vite build
```

Output goes to `meridian/dist/`.

## API Modes

| Mode | Env Variable | Data Source | Persistence |
|------|-------------|------------|-------------|
| `local` (default) | `VITE_API_MODE=local` | `LocalStore` (localStorage) | Survives reload |
| `mock` | Set in-memory via "See Demo" | `MockStore` (in-memory Maps) | Lost on reload |
| `prod` | `VITE_API_MODE=prod` | `Rest*Api` (HTTP to backend) | DynamoDB |

All three modes implement the same API interfaces (`ICalendarApi`, `IMemberApi`, `IWorkspaceApi`, `IInviteApi`). The resolver pattern selects the implementation at runtime — UI code is mode-agnostic.

## Architecture

See [`AGENTS.md`](./AGENTS.md) for the complete frontend architecture, including:

- Project structure and file map
- API layer design (Interface → Resolver → Implementation)
- Type definitions
- Interaction model and visual rendering
- Timezone system
- Invitation system
- Lessons learned

## Backend

The backend follows a 7-phase implementation plan. **All 7 phases are complete** — the DynamoDB access layer, all 9 typed domain records, mapper registry, auth module (Google OAuth + JWT), workspace CRUD, team management (7 handlers), availability CRUD with privacy stripping, the full invitation system (7 handlers with HMAC-signed codes and atomic accept flow), CDK 3-stack infrastructure (Platform, Backend, Frontend), and frontend production wiring (OAuth redirect flow, cookie auth, API mode switching) are built and type-check cleanly.

- [`backend/shared/README.md`](../backend/shared/README.md) — shared layer developer guide (how it works, how to extend)
- [`docs/BACKEND-SYSTEM-DESIGN.md`](../docs/BACKEND-SYSTEM-DESIGN.md) — complete backend specification (DynamoDB schema, Lambda handlers, API contract, auth flow)
- [`docs/IMPLEMENTATION-PHASES.md`](../docs/IMPLEMENTATION-PHASES.md) — phased implementation plan with acceptance criteria
- [`docs/FRONTEND-WIRING-PHASES.md`](../docs/FRONTEND-WIRING-PHASES.md) — frontend-backend wiring phases (W1–W5: path prefixes, type alignment, auth callback, workspace API cleanup)
- [`infra/aws-deployment-guide.md`](../infra/aws-deployment-guide.md) — AWS CDK deployment guide

## Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Runtime | React | 19 |
| Language | TypeScript | 6 (strict) |
| Build | Vite | 8 |
| Styling | Tailwind CSS | 4 |
| Animation | framer-motion | 12 |
