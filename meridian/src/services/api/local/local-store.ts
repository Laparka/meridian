import type { User } from '../../../types/user.ts';
import type { Tenant } from '../../../types/tenant.ts';
import type { Workspace, WorkspaceRecord } from '../../../types/workspace.ts';
import type { Membership } from '../../../types/membership.ts';
import type { Availability, UnavailableSlot } from '../../../types/calendar.ts';
import type { Invitation, WorkspaceInvitationInfo } from '../../../types/invitation.ts';
import type { TeamMember } from '../../../types/member.ts';
import { readJSON, writeJSON, ensureSchemaVersion } from './storage.ts';
import { STORAGE_KEYS } from '../../../lib/storage-keys.ts';
import { toSlug } from '../../../lib/slug.ts';

// ---------------------------------------------------------------------------
// Per-collection localStorage keys (no caching — used only by bootstrap)
// ---------------------------------------------------------------------------

function collectionKey(userId: string, collection: string): string {
  return `meridian:local:${userId}:${collection}`;
}

function readCollectionRaw<T>(userId: string, collection: string): T[] {
  return readJSON<T[]>(collectionKey(userId, collection)) ?? [];
}

function writeCollectionRaw<T>(userId: string, collection: string, items: T[]): void {
  writeJSON(collectionKey(userId, collection), items);
}

// ---------------------------------------------------------------------------
// Bootstrap — create default tenant/workspace/user on first access
// ---------------------------------------------------------------------------

function getPersistedDisplayName(): string {
  const raw = localStorage.getItem(STORAGE_KEYS.USER_PROFILE);
  if (raw) {
    try {
      const profile = JSON.parse(raw);
      if (typeof profile.displayName === 'string' && profile.displayName) {
        return profile.displayName;
      }
    } catch { /* corrupted */ }
  }
  throw new Error(
    'Cannot create local tenant: authenticated user profile not found. ' +
    'Ensure login completes before accessing local storage APIs.',
  );
}

function ensureBootstrapped(userId: string): void {
  const tenants = readCollectionRaw<Tenant>(userId, 'tenants');
  if (tenants.length > 0) return;

  const displayName = getPersistedDisplayName();
  const now = new Date().toISOString();
  const wsId = crypto.randomUUID();
  const tenantId = 'local';
  const wsName = 'Offline Workspace';

  const tenant: Tenant = {
    id: tenantId,
    name: 'Local',
    plan: 'free',
    createdAtUtc: now,
    updatedAtUtc: now,
  };

  const workspace: WorkspaceRecord = {
    id: wsId,
    tenantId,
    slug: toSlug(wsName),
    name: wsName,
    createdAtUtc: now,
    updatedAtUtc: now,
  };

  const user: User = {
    id: userId,
    email: '',
    displayName,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    collaborationWindows: [],
    subscription: { plan: 'free', status: 'active' },
    createdAtUtc: now,
    updatedAtUtc: now,
  };

  const membership: Membership = {
    userId,
    workspaceId: wsId,
    role: 'admin',
    status: 'active',
    joinedAtUtc: now,
  };

  writeCollectionRaw(userId, 'tenants', [tenant]);
  writeCollectionRaw(userId, 'workspaces', [workspace]);
  writeCollectionRaw(userId, 'users', [user]);
  writeCollectionRaw(userId, 'memberships', [membership]);
  writeCollectionRaw<Availability>(userId, 'availability', []);
  writeCollectionRaw<UnavailableSlot>(userId, 'unavailability', []);
  writeCollectionRaw<Invitation>(userId, 'invitations', []);
}

// ---------------------------------------------------------------------------
// LocalStore — localStorage-backed, same access patterns as MockStore
// ---------------------------------------------------------------------------

export class LocalStore {
  private readonly userId: string;
  private readonly cache = new Map<string, unknown[]>();

  constructor(userId: string) {
    this.userId = userId;
    ensureSchemaVersion(userId);
    ensureBootstrapped(userId);
  }

  private readCollection<T>(collection: string): T[] {
    const key = collectionKey(this.userId, collection);
    const cached = this.cache.get(key);
    if (cached) return cached as T[];
    const items = readJSON<T[]>(key) ?? [];
    this.cache.set(key, items as unknown[]);
    return items;
  }

  private writeCollection<T>(collection: string, items: T[]): void {
    const key = collectionKey(this.userId, collection);
    writeJSON(key, items);
    this.cache.set(key, items as unknown[]);
  }

  // -- User -----------------------------------------------------------------

  getUserById(id: string): User | null {
    return this.readCollection<User>('users').find((u) => u.id === id) ?? null;
  }

  putUser(user: User): void {
    const users = this.readCollection<User>('users').filter((u) => u.id !== user.id);
    users.push(user);
    this.writeCollection('users', users);
  }

  // -- Tenant ---------------------------------------------------------------

  getTenantById(tenantId: string): Tenant | null {
    return this.readCollection<Tenant>('tenants').find((t) => t.id === tenantId) ?? null;
  }

  getDefaultTenantId(): string {
    const tenants = this.readCollection<Tenant>('tenants');
    return tenants[0]?.id ?? 'local';
  }

  // -- Workspace ------------------------------------------------------------

  getWorkspaceById(wsId: string): WorkspaceRecord | null {
    return this.readCollection<WorkspaceRecord>('workspaces').find((w) => w.id === wsId) ?? null;
  }

  getWorkspacesByTenant(tenantId: string): WorkspaceRecord[] {
    return this.readCollection<WorkspaceRecord>('workspaces').filter((w) => w.tenantId === tenantId);
  }

  putWorkspace(ws: WorkspaceRecord): void {
    const list = this.readCollection<WorkspaceRecord>('workspaces').filter((w) => w.id !== ws.id);
    list.push(ws);
    this.writeCollection('workspaces', list);
  }

  deleteWorkspace(wsId: string): void {
    const list = this.readCollection<WorkspaceRecord>('workspaces').filter((w) => w.id !== wsId);
    this.writeCollection('workspaces', list);
  }

  // -- Membership -----------------------------------------------------------

  getMembership(wsId: string, uid: string): Membership | null {
    return this.readCollection<Membership>('memberships')
      .find((m) => m.workspaceId === wsId && m.userId === uid) ?? null;
  }

  getMembershipsByWorkspace(wsId: string): Membership[] {
    return this.readCollection<Membership>('memberships').filter((m) => m.workspaceId === wsId);
  }

  getMembershipsByUser(uid: string): Membership[] {
    return this.readCollection<Membership>('memberships').filter((m) => m.userId === uid);
  }

  putMembership(m: Membership): void {
    const list = this.readCollection<Membership>('memberships')
      .filter((x) => !(x.workspaceId === m.workspaceId && x.userId === m.userId));
    list.push(m);
    this.writeCollection('memberships', list);
  }

  deleteMembership(wsId: string, uid: string): void {
    const list = this.readCollection<Membership>('memberships')
      .filter((m) => !(m.workspaceId === wsId && m.userId === uid));
    this.writeCollection('memberships', list);
  }

  // -- Availability ---------------------------------------------------------

  getAvailabilityByWorkspace(wsId: string): Availability[] {
    return this.readCollection<Availability>('availability').filter((a) => a.workspaceId === wsId);
  }

  getAvailabilityByOwner(wsId: string, ownerId: string): Availability[] {
    return this.readCollection<Availability>('availability')
      .filter((a) => a.workspaceId === wsId && a.ownerId === ownerId);
  }

  getAvailabilityById(id: string): Availability | null {
    return this.readCollection<Availability>('availability').find((a) => a.id === id) ?? null;
  }

  putAvailability(a: Availability): void {
    const list = this.readCollection<Availability>('availability').filter((x) => x.id !== a.id);
    list.push(a);
    this.writeCollection('availability', list);
  }

  deleteAvailability(id: string): void {
    const list = this.readCollection<Availability>('availability').filter((a) => a.id !== id);
    this.writeCollection('availability', list);
  }

  // -- Unavailability -------------------------------------------------------

  getUnavailabilityByOwner(wsId: string, ownerId: string): UnavailableSlot[] {
    return this.readCollection<UnavailableSlot>('unavailability')
      .filter((u) => u.workspaceId === wsId && u.ownerId === ownerId);
  }

  putUnavailability(wsId: string, ownerId: string, slot: UnavailableSlot): void {
    const stored: UnavailableSlot = { ...slot, workspaceId: wsId, ownerId };
    const list = this.readCollection<UnavailableSlot>('unavailability');
    list.push(stored);
    this.writeCollection('unavailability', list);
  }

  deleteUnavailability(wsId: string, ownerId: string, slot: UnavailableSlot): void {
    const list = this.readCollection<UnavailableSlot>('unavailability')
      .filter((s) => !(
        s.workspaceId === wsId && s.ownerId === ownerId &&
        s.slotType === slot.slotType && s.date === slot.date &&
        s.startMinute === slot.startMinute && s.endMinute === slot.endMinute
      ));
    this.writeCollection('unavailability', list);
  }

  // -- Invitation -----------------------------------------------------------

  getInvitationsByWorkspace(wsId: string): Invitation[] {
    return this.readCollection<Invitation>('invitations').filter((inv) => inv.workspaceId === wsId);
  }

  getInvitationByCode(code: string): Invitation | null {
    return this.readCollection<Invitation>('invitations').find((inv) => inv.code === code) ?? null;
  }

  putInvitation(inv: Invitation): void {
    const list = this.readCollection<Invitation>('invitations').filter((x) => x.id !== inv.id);
    list.push(inv);
    this.writeCollection('invitations', list);
  }

  // -- Derived join helpers -------------------------------------------------

  resolveTeamMember(wsId: string, uid: string): TeamMember | null {
    const m = this.getMembership(wsId, uid);
    if (!m) return null;
    const user = this.getUserById(uid);
    if (!user) return null;
    return this._joinMember(user, m);
  }

  resolveTeamMembers(wsId: string): TeamMember[] {
    const members: TeamMember[] = [];
    for (const m of this.getMembershipsByWorkspace(wsId)) {
      const user = this.getUserById(m.userId);
      if (!user) continue;
      members.push(this._joinMember(user, m));
    }
    return members;
  }

  private _joinMember(user: User, m: Membership): TeamMember {
    return {
      id: user.id,
      displayName: user.displayName,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      timezone: user.timezone,
      collaborationWindows: user.collaborationWindows,
      workspaceRole: m.role,
      membershipStatus: m.status,
      ...(m.joinedAtUtc ? { joinedAtUtc: m.joinedAtUtc } : {}),
      ...(m.joinedVia ? { joinedVia: m.joinedVia } : {}),
      ...(m.source ? { source: m.source } : {}),
    };
  }

  resolveMemberCount(wsId: string): number {
    return this.getMembershipsByWorkspace(wsId).filter((m) => m.status === 'active').length;
  }

  resolveWorkspace(wsId: string): Workspace | null {
    const ws = this.getWorkspaceById(wsId);
    if (!ws) return null;
    return { ...ws, memberCount: this.resolveMemberCount(wsId), mode: 'local' as const };
  }

  resolveWorkspaces(tenantId: string): Workspace[] {
    return this.getWorkspacesByTenant(tenantId).map((ws) => ({
      ...ws,
      memberCount: this.resolveMemberCount(ws.id),
      mode: 'local' as const,
    }));
  }

  resolveWorkspaceInvitationInfo(inv: Invitation): WorkspaceInvitationInfo {
    const ws = this.getWorkspaceById(inv.workspaceId);
    const creator = this.getUserById(inv.createdBy);
    return {
      workspaceName: ws?.name ?? 'Unknown Workspace',
      workspaceDescription: ws?.description,
      inviterName: creator?.displayName ?? 'Unknown',
      description: inv.description,
      status: inv.status,
      email: inv.email,
      expiresAtUtc: inv.expiresAtUtc,
      maxUses: inv.maxUses,
      requiresApproval: inv.requiresApproval,
    };
  }
}

// ---------------------------------------------------------------------------
// Singleton factory — shared instance per userId across all API consumers
// ---------------------------------------------------------------------------

const instances = new Map<string, LocalStore>();

export function getLocalStore(userId: string): LocalStore {
  let store = instances.get(userId);
  if (!store) {
    store = new LocalStore(userId);
    instances.set(userId, store);
  }
  return store;
}

export function resetLocalStore(userId?: string): void {
  if (userId) {
    instances.delete(userId);
  } else {
    instances.clear();
  }
}
