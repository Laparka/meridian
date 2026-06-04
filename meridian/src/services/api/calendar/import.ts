import type { ApiMode } from '../../../types/auth.ts';
import type { Availability, AvailabilityType } from '../../../types/calendar.ts';
import type { MeridianExport, MeridianAvailabilityEntry } from '../../../lib/meridian-file.ts';
import { filterImportAvailability } from '../../../lib/meridian-file.ts';
import * as mockStore from '../mock/mock-store.ts';
import { getLocalStore } from '../local/local-store.ts';
import { ApiError } from '../http.ts';

function toAvailability(
  entries: MeridianAvailabilityEntry[],
  workspaceId: string,
  ownerId: string,
  type: AvailabilityType,
): Availability[] {
  const now = new Date().toISOString();
  return entries.map((e, i) => ({
    id: `imported-${ownerId}-${Date.now()}-${i}`,
    workspaceId,
    ownerId,
    type,
    slot: e.slot,
    recurrence: e.recurrence,
    date: e.date,
    label: e.label,
    createdAtUtc: now,
    updatedAtUtc: now,
  }));
}

function ensureUserExists(
  getUser: (id: string) => import('../../../types/user.ts').User | null,
  putUser: (u: import('../../../types/user.ts').User) => void,
  authorId: string,
  displayName: string,
  timezone?: string,
): void {
  if (getUser(authorId)) return;
  putUser({
    id: authorId,
    email: '',
    displayName,
    timezone: timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    collaborationWindows: [],
    subscription: { plan: 'free', status: 'active' },
    createdAtUtc: new Date().toISOString(),
    updatedAtUtc: new Date().toISOString(),
  });
}

export function applyImport(
  mode: ApiMode,
  currentUserId: string,
  workspaceId: string,
  parsed: MeridianExport,
): void {
  const filtered = filterImportAvailability(parsed.availability);
  const authorId = parsed.author.userId;
  const isOwnData = authorId === currentUserId;
  const type: AvailabilityType = isOwnData ? 'author' : 'other';

  if (mode === 'mock') {
    const ws = mockStore.getWorkspaceById(workspaceId);
    if (!ws) throw new ApiError(404, 'Not Found', { message: 'Workspace not found' });

    const existing = mockStore.getMembership(workspaceId, authorId);
    if (existing) {
      mockStore.deleteAvailabilityByOwner(workspaceId, authorId);
    } else {
      ensureUserExists(mockStore.getUserById, mockStore.putUser, authorId, parsed.author.displayName, parsed.author.timezone);
      mockStore.putMembership({
        userId: authorId, workspaceId, role: 'member', status: 'active',
        joinedAtUtc: new Date().toISOString(), source: 'imported',
      });
    }

    for (const a of toAvailability(filtered, workspaceId, authorId, type)) {
      mockStore.putAvailability(a);
    }
  } else if (mode === 'local') {
    const store = getLocalStore(currentUserId);
    const ws = store.getWorkspaceById(workspaceId);
    if (!ws) throw new ApiError(404, 'Not Found', { message: 'Workspace not found' });

    const existing = store.getMembership(workspaceId, authorId);
    if (!existing) {
      ensureUserExists(store.getUserById.bind(store), store.putUser.bind(store), authorId, parsed.author.displayName, parsed.author.timezone);
      store.putMembership({
        userId: authorId, workspaceId, role: 'member', status: 'active',
        joinedAtUtc: new Date().toISOString(), source: 'imported',
      });
    }

    for (const a of toAvailability(filtered, workspaceId, authorId, type)) {
      store.putAvailability(a);
    }
  }
}
