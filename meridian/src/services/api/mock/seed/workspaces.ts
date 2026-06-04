import type { WorkspaceRecord } from '../../../../types/workspace.ts';
import { DEFAULT_TENANT_ID } from './tenants.ts';

export const WS_DEMO  = '00000000-0000-4000-a000-000000000001';
export const WS_ACME  = '00000000-0000-4000-a000-000000000002';
export const WS_SIDE  = '00000000-0000-4000-a000-000000000003';

export const DEFAULT_WORKSPACE_ID = WS_DEMO;

export const SEED_WORKSPACES: WorkspaceRecord[] = [
  {
    id: WS_DEMO,
    tenantId: DEFAULT_TENANT_ID,
    slug: 'demo-workspace',
    name: 'Demo Workspace',
    description: 'Default workspace for demonstration',
    createdAtUtc: '2025-08-01T10:00:00Z',
    updatedAtUtc: '2025-08-01T10:00:00Z',
  },
  {
    id: WS_ACME,
    tenantId: DEFAULT_TENANT_ID,
    slug: 'acme-engineering',
    name: 'Acme Engineering',
    description: 'Acme Corp engineering team',
    createdAtUtc: '2025-08-10T09:00:00Z',
    updatedAtUtc: '2025-08-10T09:00:00Z',
  },
  {
    id: WS_SIDE,
    tenantId: DEFAULT_TENANT_ID,
    slug: 'side-project',
    name: 'Side Project',
    description: 'Weekend side project crew',
    createdAtUtc: '2025-10-02T09:00:00Z',
    updatedAtUtc: '2025-10-02T09:00:00Z',
  },
];
