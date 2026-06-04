---
description: Project-wide conventions for the Meridian monorepo (backend, infra, meridian)
globs: "**/*.ts,**/*.tsx,**/*.md"
alwaysApply: true
---

# Meridian Project Conventions

## Monorepo Layout

```
Cursor-Scheduler/
├── backend/    # Serverless Lambda handlers + shared DynamoDB layer (Node 20, ESM, TypeScript)
├── infra/      # AWS CDK stacks (Platform, Backend, Frontend) — also Node 20, ESM, TypeScript
├── meridian/   # React 19 + Vite + Tailwind frontend
└── docs/       # Architecture, design, and operations documentation
```

Each project has its own `package.json`, `tsconfig.json`, and `node_modules`. There is **no monorepo tool (no npm workspaces, no pnpm workspaces, no Turborepo)** — each project is independent and built/tested from its own directory.

## ESM Everywhere

`backend`, `infra`, and `meridian` all set `"type": "module"` in `package.json`.

- Use `import`/`export`, never `require()`.
- In CDK code that needs the equivalent of CommonJS `__dirname`, use the polyfill:
  ```ts
  import * as path from 'node:path';
  import { fileURLToPath } from 'node:url';
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  ```
- Lambda handlers are bundled with esbuild `format: OutputFormat.ESM`.

## Module Boundaries

- **Backend modules never import other backend modules.** Cross-module operations go through `shared/transactions/` templates (composed from `shared/records/` and `shared/db.ts`). See `backend/.cursor/rules/lambda-function.md`.
- **Backend handlers never contain business logic.** They validate input, build a typed request, call exactly one service method, return a typed response.
- **CDK stacks never reference each other directly.** Cross-stack data flows through SSM parameters defined in `infra/lib/ssm-paths.ts`.
- **Frontend API implementations never leak HTTP details into UI components.** UI consumes interfaces (`ICalendarApi`, `IMemberApi`, etc.) resolved by mode (`mock` / `local` / `prod`).

## Environment Variables

| Project | Loader | Source File | Notes |
|---|---|---|---|
| `backend/` | None at runtime — values come from Lambda env | `backend/.env` (developer-only, not loaded by code) | `backend/.env.example` documents required keys for local typecheck context |
| `infra/` | `dotenv` in `infra/bin/infra.ts` (path-resolved relative to file) | `infra/.env` | Loaded once at CDK synth/deploy time and injected into Lambda environments via stack code |
| `meridian/` | Vite (`import.meta.env.VITE_*`) | `meridian/.env`, `.env.development`, `.env.production` | Only `VITE_`-prefixed values are exposed to the bundle |

Required at deploy time (read by `infra/lib/backend-stack.ts`): `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `INVITATION_HMAC_SECRET`. The stack hard-fails if any are missing during a real deploy (passes through synth/diff that aren't deploying).

## Definition of Done — every change

Before declaring a change complete, run the relevant verifications:

| Project | Command(s) |
|---|---|
| `backend/` | `npx tsc --noEmit` and `npx vitest run` |
| `infra/` | `npx tsc --noEmit` (CDK synth requires Docker for esbuild bundling) |
| `meridian/` | `npx tsc --noEmit -p tsconfig.app.json` and `npx vite build` |

## Documentation Sync Rules

- **Steering rules live in `.cursor/rules/`**, scoped to the right glob. The root rule is project-wide; per-project rules add specifics.
- **Reference docs live next to code** as `README.md`, with deeper architecture in `docs/`.
- **Historical docs live in `docs/history/`** with a banner at the top. Never link to them as if they're current state.
- **When code changes invalidate a doc**, update the doc in the same change. Do not let docs drift.

## Commit and PR Conventions

- One concern per commit. Doc updates that accompany a code change ride along with that commit.
- The `meridian/` frontend has its own AGENTS.md with frontend-specific guidance — defer to it for frontend work.
- Never commit `.env` files, secrets, AWS credentials, or `cdk.out/` artifacts (already in `.gitignore`).

## Anti-Patterns

- DI containers, mediator libraries, decorator metadata — avoid. Use plain ES module imports.
- A "god handler" routing multiple operations — every handler handles exactly one operation.
- Bundling `@aws-sdk/*` into Lambda — it's pre-installed in Node.js 20 runtime; keep it in `externalModules`.
- Reading `process.env.TABLE_NAME` directly in shared code paths — use the `tableName()` accessor pattern in `db.ts` (deferred resolution helps test isolation).
- Re-counting members at query time when the stream-maintained `WorkspaceRecord.memberCount` is available.
