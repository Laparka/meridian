# Backend Tests

Unit-level tests for the Meridian backend. Run with `npx vitest run` or `npm test` from the `backend/` directory.

## Layout

```
tests/
├── authorizer/
│   └── jwt-authorizer.test.ts       # Token extraction (Bearer / cookie), JWT verify, free-plan blocklist
├── modules/
│   ├── auth/
│   │   └── jwt.test.ts              # signJwt + verifyJwt roundtrip, expiry, signature mismatch
│   └── invitation/
│       ├── code.test.ts             # encodeInvitationCode + decodeInvitationCode
│       └── hmac.test.ts             # generateHmac + verifyHmac with timing-safe equal
└── shared/
    └── records/
        ├── key-composition.test.ts  # composeKey / decomposeKey / exactSortKey
        └── mapper-roundtrip.test.ts # toDynamo → fromDynamo for all 7 entities
```

## Test Categories

| Category | Files | Purpose | DB Required |
|---|---|---|---|
| **Mapper roundtrip** | `shared/records/mapper-roundtrip.test.ts` | Verifies every entity's `toDynamo` then `fromDynamo` produces an equivalent record. Catches PK/SK encoding bugs and `record_data` field drift. | No |
| **Key composition** | `shared/records/key-composition.test.ts` | `composeKey`/`decomposeKey` symmetry, sort-key edge cases | No |
| **JWT** | `modules/auth/jwt.test.ts` | HS256 sign + verify, expiry rejection, claim shape | No |
| **HMAC** | `modules/invitation/hmac.test.ts` | Server-side invitation HMAC generate + constant-time verify | No |
| **Invitation code** | `modules/invitation/code.test.ts` | base64 encode/decode of `tenantId:workspaceId:invitationId.signature` | No |
| **Authorizer** | `authorizer/jwt-authorizer.test.ts` | Cookie + Bearer token extraction; free-plan blocklist enforcement | No |

All tests are pure-unit — they do not call DynamoDB, Google's OAuth servers, or any other external service. The `db.ts` module is not exercised here.

## What's NOT Covered

| Gap | Why it matters | Suggested approach |
|---|---|---|
| **Service-layer tests** (workspace, availability, invitation, team-management) | Most business logic lives here | Add tests with a mocked `docClient` (the `DynamoDBDocumentClient` in `shared/db.ts`) |
| **Stream-processor tests** | `infra/lib/stream-processors/{membership-counter,member-profile-sync}.ts` are critical for derived-data integrity | Extract the per-record handler function and unit-test it with synthetic `DynamoDBStreamEvent` inputs |
| **End-to-end smoke** | Catches regressions across the CDK→Lambda→DynamoDB chain | Run after `cdk deploy` against a sandbox account using the deployed API URL |
| **Frontend-backend contract tests** | Type drift between `meridian/src/types/*` and backend response shapes | Generate types from a single source (e.g. zod schema) — see `docs/SYSTEM-OF-RECORDS.md` P17 |

## Known Pre-Existing Failures

As of the last test run (Apr 2026), the suite has **3 failures** that exist on `main` and are not caused by recent code changes:

1. `tests/shared/records/mapper-roundtrip.test.ts > UserProfileRecord roundtrip` — error: `[UserProfileRecord] required field 'status' is missing`. The test fixture is missing the `status` field that the current mapper requires. **Fix**: add `status: 'active'` to the fixture's `record_data`.
2. `tests/authorizer/jwt-authorizer.test.ts > blocks a free-plan token on GET /api/workspaces` — the test expects the route to be blocked, but `FREE_PLAN_BLOCKLIST` in `authorizer/jwt-authorizer.ts` only includes `'POST /api/workspaces'`. **Fix**: either expand the blocklist (intentional product decision) or remove this assertion.
3. `tests/authorizer/jwt-authorizer.test.ts > blocks a free-plan token on workspace sub-routes` — same root cause. **Fix**: same as above.

These should be triaged with product before mass-fixing. Document drift: `IMPLEMENTATION-AUDIT.md` claims "41 tests pass" but the suite has grown to 64 tests.

## Adding a New Test

Tests use vitest. Place files under the directory that mirrors the production layout. Prefer pure-unit tests — if you need to test a service method, extract pure helper functions where possible, or accept that you must inject a fake `docClient`.

```ts
import { describe, it, expect } from 'vitest';
import { toSlug } from '../../shared/slug';

describe('toSlug', () => {
  it('lowercases and dashifies', () => {
    expect(toSlug('My Workspace')).toBe('my-workspace');
  });
});
```

## Running

```bash
cd backend
npx vitest run                       # one-shot
npx vitest                           # watch mode
npx vitest run tests/modules/auth    # filter by path
```
