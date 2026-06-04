import type { Invitation } from '../../../../types/invitation.ts';
import { DEFAULT_TENANT_ID } from './tenants.ts';
import { WS_DEMO, WS_ACME, WS_SIDE } from './workspaces.ts';

export const SEED_INVITATIONS: Invitation[] = [
  // ── Demo Workspace ──────────────────────────────────────────────────
  {
    id: '10000000-0000-4000-b000-000000000001',
    workspaceId: WS_DEMO, tenantId: DEFAULT_TENANT_ID,
    email: 'alice@acme.com',
    description: 'Hey Alice, join our engineering workspace!',
    code: btoa(`mock:${DEFAULT_TENANT_ID}:${WS_DEMO}:10000000-0000-4000-b000-000000000001.mock-sig-alice`),
    status: 'active', createdBy: 'user-001',
    createdAtUtc: '2026-04-01T09:00:00.000Z',
    expiresAtUtc: '2026-05-01T09:00:00.000Z',
    useCount: 0, requiresApproval: false,
  },
  {
    id: '10000000-0000-4000-b000-000000000002',
    workspaceId: WS_DEMO, tenantId: DEFAULT_TENANT_ID,
    description: 'Open invite for anyone to join the demo workspace.',
    code: btoa(`mock:${DEFAULT_TENANT_ID}:${WS_DEMO}:10000000-0000-4000-b000-000000000002.mock-sig-public`),
    status: 'active', createdBy: 'user-001',
    createdAtUtc: '2026-04-05T14:30:00.000Z',
    maxUses: 10, useCount: 3, requiresApproval: true,
  },
  {
    id: '10000000-0000-4000-b000-000000000003',
    workspaceId: WS_DEMO, tenantId: DEFAULT_TENANT_ID,
    email: 'bob@acme.com',
    description: 'Welcome aboard, Bob!',
    code: btoa(`mock:${DEFAULT_TENANT_ID}:${WS_DEMO}:10000000-0000-4000-b000-000000000003.mock-sig-bob`),
    status: 'accepted', createdBy: 'user-001',
    createdAtUtc: '2026-03-20T10:00:00.000Z',
    acceptedBy: 'user-004', acceptedAtUtc: '2026-03-21T08:15:00.000Z',
    useCount: 1, requiresApproval: false,
  },

  // ── Acme Engineering ────────────────────────────────────────────────
  {
    id: '10000000-0000-4000-b000-000000000004',
    workspaceId: WS_ACME, tenantId: DEFAULT_TENANT_ID,
    email: 'charlie@acme.com',
    description: 'Join us on the Acme engineering team!',
    code: btoa(`mock:${DEFAULT_TENANT_ID}:${WS_ACME}:10000000-0000-4000-b000-000000000004.mock-sig-charlie`),
    status: 'active', createdBy: 'user-002',
    createdAtUtc: '2026-04-08T11:00:00.000Z',
    useCount: 0, requiresApproval: false,
  },
  {
    id: '10000000-0000-4000-b000-000000000005',
    workspaceId: WS_ACME, tenantId: DEFAULT_TENANT_ID,
    description: 'Public link for the Acme onboarding sprint.',
    code: btoa(`mock:${DEFAULT_TENANT_ID}:${WS_ACME}:10000000-0000-4000-b000-000000000005.mock-sig-public`),
    status: 'active', createdBy: 'user-002',
    createdAtUtc: '2026-04-10T09:30:00.000Z',
    expiresAtUtc: '2026-04-30T09:30:00.000Z',
    maxUses: 20, useCount: 5, requiresApproval: false,
  },

  // ── Side Project ────────────────────────────────────────────────────
  {
    id: '10000000-0000-4000-b000-000000000006',
    workspaceId: WS_SIDE, tenantId: DEFAULT_TENANT_ID,
    email: 'dana@example.com',
    description: 'Weekend project — come hack with us!',
    code: btoa(`mock:${DEFAULT_TENANT_ID}:${WS_SIDE}:10000000-0000-4000-b000-000000000006.mock-sig-dana`),
    status: 'revoked', createdBy: 'user-003',
    createdAtUtc: '2026-03-15T16:00:00.000Z',
    useCount: 0, requiresApproval: false,
  },
];
