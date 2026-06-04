import type { Tenant } from '../../../../types/tenant.ts';

export const SEED_TENANTS: Tenant[] = [
  {
    id: 'tenant-public',
    name: 'Demo Organization',
    plan: 'free',
    createdAtUtc: '2025-08-01T00:00:00Z',
    updatedAtUtc: '2025-08-01T00:00:00Z',
  },
];

export const DEFAULT_TENANT_ID = 'tenant-public';
