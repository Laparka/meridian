import type { Membership } from '../../../../types/membership.ts';
import { WS_DEMO, WS_ACME, WS_SIDE } from './workspaces.ts';

/**
 * Flat list of every user-workspace pair.
 * Role and status are workspace-scoped — the same user can be admin in
 * one workspace and member in another.
 */
export const SEED_MEMBERSHIPS: Membership[] = [
  // ── Demo Workspace ──────────────────────────────────────────────────
  // Named members
  { userId: 'demo-user', workspaceId: WS_DEMO, role: 'admin',  status: 'active', joinedAtUtc: '2025-08-01T10:00:00Z' },
  { userId: 'user-001',  workspaceId: WS_DEMO, role: 'admin',  status: 'active', joinedAtUtc: '2025-09-01T10:00:00Z' },
  { userId: 'user-002',  workspaceId: WS_DEMO, role: 'member', status: 'active', joinedAtUtc: '2025-09-15T14:00:00Z' },
  { userId: 'user-003',  workspaceId: WS_DEMO, role: 'member', status: 'active', joinedAtUtc: '2025-10-02T09:00:00Z' },
  { userId: 'user-004',  workspaceId: WS_DEMO, role: 'member', status: 'active', joinedAtUtc: '2025-10-20T11:00:00Z' },
  // Generated members (user-005 through user-048)
  ...Array.from({ length: 44 }, (_, i) => ({
    userId: `user-${String(i + 5).padStart(3, '0')}`,
    workspaceId: WS_DEMO,
    role: 'member' as const,
    status: 'active' as const,
    joinedAtUtc: new Date(2025, 10, 1 + i).toISOString(),
  })),
  // Pending members
  { userId: 'user-pending-001', workspaceId: WS_DEMO, role: 'member', status: 'pending', joinedAtUtc: '2026-04-10T08:30:00Z' },
  { userId: 'user-pending-002', workspaceId: WS_DEMO, role: 'member', status: 'pending', joinedAtUtc: '2026-04-11T15:45:00Z' },

  // ── Acme Engineering ────────────────────────────────────────────────
  { userId: 'demo-user', workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-08-01T10:00:00Z' },
  { userId: 'user-002',  workspaceId: WS_ACME, role: 'admin',  status: 'active', joinedAtUtc: '2025-08-10T09:00:00Z' },
  { userId: 'user-001',  workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-09-20T10:00:00Z' },
  { userId: 'user-005',  workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-11-01T10:00:00Z' },
  { userId: 'user-006',  workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-11-05T10:00:00Z' },
  { userId: 'user-007',  workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-11-10T10:00:00Z' },
  { userId: 'user-008',  workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-11-15T10:00:00Z' },
  { userId: 'user-009',  workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-12-01T10:00:00Z' },
  { userId: 'user-010',  workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2025-12-05T10:00:00Z' },
  { userId: 'user-acme-001', workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2026-01-10T09:00:00Z' },
  { userId: 'user-acme-002', workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2026-01-15T09:00:00Z' },
  { userId: 'user-acme-003', workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2026-02-01T09:00:00Z' },
  { userId: 'user-acme-004', workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2026-02-10T09:00:00Z' },
  { userId: 'user-acme-005', workspaceId: WS_ACME, role: 'member', status: 'active', joinedAtUtc: '2026-03-01T09:00:00Z' },

  // ── Side Project ────────────────────────────────────────────────────
  { userId: 'demo-user', workspaceId: WS_SIDE, role: 'member', status: 'active', joinedAtUtc: '2025-09-15T10:00:00Z' },
  { userId: 'user-003',  workspaceId: WS_SIDE, role: 'admin',  status: 'active', joinedAtUtc: '2025-10-02T09:00:00Z' },
  { userId: 'user-001',  workspaceId: WS_SIDE, role: 'member', status: 'active', joinedAtUtc: '2025-11-10T10:00:00Z' },
  { userId: 'user-004',  workspaceId: WS_SIDE, role: 'member', status: 'active', joinedAtUtc: '2025-11-01T10:00:00Z' },
  { userId: 'user-011',  workspaceId: WS_SIDE, role: 'member', status: 'active', joinedAtUtc: '2025-12-15T10:00:00Z' },
  { userId: 'user-side-001', workspaceId: WS_SIDE, role: 'member', status: 'active', joinedAtUtc: '2026-01-05T09:00:00Z' },
];
