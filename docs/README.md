# Meridian Docs Index

> All documentation for the Meridian platform lives here or under module-level READMEs. This index lists the docs in `docs/` and points to the module/stack-level READMEs in the rest of the repo.

## Start here

| File | Read this when... |
|---|---|
| [`CURRENT-ARCHITECTURE.md`](./CURRENT-ARCHITECTURE.md) | You're new, or returning to the project after a break, or want a 5-minute refresher on what is actually deployed today |
| [`../README.md`](../README.md) | You want a project-level overview, prerequisites, and quick start |

## Authoritative specifications (current)

| File | Scope |
|---|---|
| [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md) | Full backend architecture: API Gateway, authorizer, DynamoDB schema, record catalog, access patterns, Lambda module map, streams, invitation flow, tenant isolation, REST contract, design decisions |
| [`SYSTEM-OF-RECORDS.md`](./SYSTEM-OF-RECORDS.md) | Record-by-record map of who reads/writes what; derived-data propagation; numbered Identified Problems list (P1–P20 + P5b) |
| [`AUTH-MODULE.md`](./AUTH-MODULE.md) | Authentication and authorization in depth: Google OAuth, JWT issuance, cookie strategy, authorizer, plan-based access control, logout `noAuth` rationale |
| [`MODULE-AVAILABILITY.md`](./MODULE-AVAILABILITY.md) | Availability + unavailability: SK schema, the 3-in-1 GET handler, the SK-changes update branch, heatmap query trade-offs |
| [`MODULE-INVITATION.md`](./MODULE-INVITATION.md) | Invitation codes, HMAC strategy, atomic accept transaction, lifecycle states, security and rotation |

## Module-level docs (in code tree)

| File | Scope |
|---|---|
| [`../backend/README.md`](../backend/README.md) | Backend project overview: layout, request flow, env vars, conventions snapshot |
| [`../backend/shared/README.md`](../backend/shared/README.md) | Shared layer (DynamoDB single-table design, IRecordId/IRecord/IRecordMapper, db.ts, errors, validation, auth context) |
| [`../backend/tests/README.md`](../backend/tests/README.md) | Test layout, categories, what's not covered, known pre-existing failures |
| [`../backend/modules/auth/README.md`](../backend/modules/auth/README.md) | Auth module overview |
| [`../backend/modules/workspace/README.md`](../backend/modules/workspace/README.md) | Workspace module overview |
| [`../backend/modules/team-management/README.md`](../backend/modules/team-management/README.md) | Team-management module overview |
| [`../backend/modules/availability/README.md`](../backend/modules/availability/README.md) | Availability module overview |
| [`../backend/modules/invitation/README.md`](../backend/modules/invitation/README.md) | Invitation module overview |
| [`../infra/README.md`](../infra/README.md) | CDK app overview: 3 stacks, SSM cross-stack contract, bundling, env vars |
| [`../infra/lib/stream-processors/README.md`](../infra/lib/stream-processors/README.md) | DynamoDB Streams loop-safety contract; how to add a processor |
| [`../infra/aws-deployment-guide.md`](../infra/aws-deployment-guide.md) | Step-by-step CDK deploy walkthrough (SSO setup → first deploy) |
| [`../meridian/AGENTS.md`](../meridian/AGENTS.md) | Frontend architecture (Interface-Resolver-Implementation, HttpClient, hooks, state) |
| [`../meridian/docs/REST-API-CONTRACT.md`](../meridian/docs/REST-API-CONTRACT.md) | Wire contract: every endpoint, request/response shape, error codes |

## Steering rules (auto-attached to code files)

| File | Attaches to |
|---|---|
| [`../.cursor/rules/project-conventions.md`](../.cursor/rules/project-conventions.md) | Whole repo (monorepo layout, ESM-everywhere, env loading, doc sync) |
| [`../backend/.cursor/rules/lambda-function.md`](../backend/.cursor/rules/lambda-function.md) | `backend/**/*.ts` (handler/module/shared structure, naming, packaging) |
| [`../infra/.cursor/rules/cdk-stacks.md`](../infra/.cursor/rules/cdk-stacks.md) | `infra/**/*.ts` (3-stack architecture, SSM contract, bundling, stream processors) |

## Historical / archived

[`./history/`](./history/) contains the original planning artifacts that drove the build. Each file has a banner warning that it is **not** kept current and pointing back here for the live state.

| File | Original purpose |
|---|---|
| [`history/IMPLEMENTATION-PHASES.md`](./history/IMPLEMENTATION-PHASES.md) | The 8-phase backend build plan |
| [`history/IMPLEMENTATION-AUDIT.md`](./history/IMPLEMENTATION-AUDIT.md) | Post-implementation audit (2026-04-26) — drift, tech debt, risks |
| [`history/FRONTEND-WIRING-PHASES.md`](./history/FRONTEND-WIRING-PHASES.md) | Plan for wiring the SPA against the live backend |

These remain useful for understanding **why** things look the way they do, but should not be trusted for **how things work today**.

## Doc-sync checklist

When you change behaviour, walk this list and update the affected doc(s):

- [ ] [`CURRENT-ARCHITECTURE.md`](./CURRENT-ARCHITECTURE.md) — overall picture
- [ ] [`BACKEND-SYSTEM-DESIGN.md`](./BACKEND-SYSTEM-DESIGN.md) — schema / route table / design decisions
- [ ] [`SYSTEM-OF-RECORDS.md`](./SYSTEM-OF-RECORDS.md) — record-by-record map; problems list
- [ ] Module-specific deep dive (`AUTH-MODULE.md`, `MODULE-AVAILABILITY.md`, `MODULE-INVITATION.md`) if applicable
- [ ] Module README in `backend/modules/<name>/` if the surface changed
- [ ] [`../backend/README.md`](../backend/README.md) / [`../infra/README.md`](../infra/README.md) if the project layout/env vars changed
- [ ] Steering rule under `.cursor/rules/` if the **convention** changed
