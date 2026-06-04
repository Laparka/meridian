import type { Availability } from '../../../../types/calendar.ts';
import { generateMemberAvailability, makeAvailabilityId } from '../availability-generator.ts';
import { SEED_MEMBERSHIPS } from './memberships.ts';
import { SEED_USERS } from './users.ts';
import { WS_DEMO } from './workspaces.ts';

const BROWSER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const DEMO_USER_ID = 'demo-user';
const now = new Date().toISOString();

function userTimezone(userId: string): string {
  return SEED_USERS.find((u) => u.id === userId)?.timezone ?? BROWSER_TZ;
}

function buildAuthorAvailability(workspaceId: string, ownerId: string, timezone: string): Availability[] {
  return [
    {
      id: makeAvailabilityId(), workspaceId, ownerId,
      type: 'author', recurrence: 'weekly',
      slot: { day: 'mon', startMinute: 540, endMinute: 690, timezone },
      label: 'Morning Focus', createdAtUtc: now, updatedAtUtc: now,
    },
    {
      id: makeAvailabilityId(), workspaceId, ownerId,
      type: 'author', recurrence: 'weekly',
      slot: { day: 'wed', startMinute: 600, endMinute: 720, timezone },
      label: 'Mid-Week Sync', createdAtUtc: now, updatedAtUtc: now,
    },
    {
      id: makeAvailabilityId(), workspaceId, ownerId,
      type: 'author', recurrence: 'weekly',
      slot: { day: 'thu', startMinute: 840, endMinute: 960, timezone },
      label: 'Afternoon Session', createdAtUtc: now, updatedAtUtc: now,
    },
  ];
}

/**
 * Build all seed availability from memberships.
 *
 * Stable seed index offsets per workspace keep generated availability
 * deterministic and matching the old per-workspace files:
 *   Demo = base 0, Acme = base 100, Side = base 200
 */
const WORKSPACE_INDEX_OFFSET: Record<string, number> = {
  '00000000-0000-4000-a000-000000000001': 0,
  '00000000-0000-4000-a000-000000000002': 100,
  '00000000-0000-4000-a000-000000000003': 200,
};

function buildSeedAvailability(): Availability[] {
  const entries: Availability[] = [];

  SEED_MEMBERSHIPS.forEach((m, index) => {
    if (m.status !== 'active') return;

    const tz = userTimezone(m.userId);
    const offset = WORKSPACE_INDEX_OFFSET[m.workspaceId] ?? 0;
    const memberIndex = offset + (index % 100);

    if (m.userId === DEMO_USER_ID) {
      const isDemoWs = m.workspaceId === WS_DEMO;
      if (isDemoWs) {
        entries.push(...buildAuthorAvailability(m.workspaceId, m.userId, tz));
      } else {
        entries.push(...generateMemberAvailability(m.workspaceId, m.userId, memberIndex, tz));
      }
    } else {
      entries.push(...generateMemberAvailability(m.workspaceId, m.userId, memberIndex, tz));
    }
  });

  return entries;
}

export const SEED_AVAILABILITY: Availability[] = buildSeedAvailability();
