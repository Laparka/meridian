import type { User } from '../../../types/user.ts';
import type { Tenant } from '../../../types/tenant.ts';
import type { Workspace, WorkspaceRecord } from '../../../types/workspace.ts';
import type { Membership } from '../../../types/membership.ts';
import type { Availability, UnavailableSlot } from '../../../types/calendar.ts';
import type { Invitation, WorkspaceInvitationInfo } from '../../../types/invitation.ts';
import type { TeamMember } from '../../../types/member.ts';
import type { ApiMode } from '../../../types/auth.ts';

import { SEED_USERS, DEMO_USER_ID, CURRENT_USER_ID } from './seed/users.ts';
import { SEED_TENANTS, DEFAULT_TENANT_ID } from './seed/tenants.ts';
import { SEED_WORKSPACES, DEFAULT_WORKSPACE_ID } from './seed/workspaces.ts';
import { SEED_MEMBERSHIPS } from './seed/memberships.ts';
import { SEED_AVAILABILITY } from './seed/availability.ts';
import { SEED_INVITATIONS } from './seed/invitations.ts';

// ---------------------------------------------------------------------------
// Store shape — flat collections mirroring DynamoDB tables
// ---------------------------------------------------------------------------

interface StoreData {
  users: Map<string, User>;
  tenants: Map<string, Tenant>;
  workspaces: Map<string, WorkspaceRecord>;
  memberships: Map<string, Membership>;        // key: "ws#userId"
  availability: Map<string, Availability>;      // key: availability.id
  unavailability: Map<string, UnavailableSlot>; // key: composite
  invitations: Map<string, Invitation>;         // key: invitation.id
}

function membershipKey(workspaceId: string, userId: string): string {
  return `${workspaceId}#${userId}`;
}

function unavailabilityKey(workspaceId: string, ownerId: string, slotId: string): string {
  return `${workspaceId}#${ownerId}#${slotId}`;
}

// ---------------------------------------------------------------------------
// Deep-clone for seed isolation
// ---------------------------------------------------------------------------

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function buildStoreData(): StoreData {
  const users = new Map(deepClone(SEED_USERS).map((u: User) => [u.id, u]));
  const tenants = new Map(deepClone(SEED_TENANTS).map((t: Tenant) => [t.id, t]));
  const workspaces = new Map(deepClone(SEED_WORKSPACES).map((w: WorkspaceRecord) => [w.id, w]));
  const memberships = new Map(
    deepClone(SEED_MEMBERSHIPS).map((m: Membership) => [membershipKey(m.workspaceId, m.userId), m]),
  );
  const availability = new Map(deepClone(SEED_AVAILABILITY).map((a: Availability) => [a.id, a]));
  const unavailability = new Map<string, UnavailableSlot>();
  const invitations = new Map(deepClone(SEED_INVITATIONS).map((inv: Invitation) => [inv.id, inv]));

  return { users, tenants, workspaces, memberships, availability, unavailability, invitations };
}

// ---------------------------------------------------------------------------
// MockStore — singleton in-memory store
// ---------------------------------------------------------------------------

let data: StoreData = buildStoreData();

export { DEMO_USER_ID, CURRENT_USER_ID, DEFAULT_WORKSPACE_ID, DEFAULT_TENANT_ID };

export function resetMockStore(): void {
  data = buildStoreData();
}

// ---------------------------------------------------------------------------
// User
// ---------------------------------------------------------------------------

export function getUserById(userId: string): User | null {
  return data.users.get(userId) ?? null;
}

export function putUser(user: User): void {
  data.users.set(user.id, user);
}

// ---------------------------------------------------------------------------
// Tenant
// ---------------------------------------------------------------------------

export function getTenantById(tenantId: string): Tenant | null {
  return data.tenants.get(tenantId) ?? null;
}

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export function getWorkspaceById(wsId: string): WorkspaceRecord | null {
  return data.workspaces.get(wsId) ?? null;
}

export function getWorkspacesByTenant(tenantId: string): WorkspaceRecord[] {
  return [...data.workspaces.values()].filter((w) => w.tenantId === tenantId);
}

export function putWorkspace(ws: WorkspaceRecord): void {
  data.workspaces.set(ws.id, ws);
}

// ---------------------------------------------------------------------------
// Membership
// ---------------------------------------------------------------------------

export function getMembership(wsId: string, userId: string): Membership | null {
  return data.memberships.get(membershipKey(wsId, userId)) ?? null;
}

export function getMembershipsByWorkspace(wsId: string): Membership[] {
  return [...data.memberships.values()].filter((m) => m.workspaceId === wsId);
}

export function getMembershipsByUser(userId: string): Membership[] {
  return [...data.memberships.values()].filter((m) => m.userId === userId);
}

export function putMembership(m: Membership): void {
  data.memberships.set(membershipKey(m.workspaceId, m.userId), m);
}

export function deleteMembership(wsId: string, userId: string): void {
  data.memberships.delete(membershipKey(wsId, userId));
}

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

export function getAvailabilityByWorkspace(wsId: string): Availability[] {
  return [...data.availability.values()].filter((a) => a.workspaceId === wsId);
}

export function getAvailabilityByOwner(wsId: string, ownerId: string): Availability[] {
  return [...data.availability.values()].filter(
    (a) => a.workspaceId === wsId && a.ownerId === ownerId,
  );
}

export function getAvailabilityById(id: string): Availability | null {
  return data.availability.get(id) ?? null;
}

export function putAvailability(a: Availability): void {
  data.availability.set(a.id, a);
}

export function deleteAvailability(id: string): void {
  data.availability.delete(id);
}

export function deleteAvailabilityByOwner(wsId: string, ownerId: string): void {
  for (const [key, a] of data.availability) {
    if (a.workspaceId === wsId && a.ownerId === ownerId) {
      data.availability.delete(key);
    }
  }
}

// ---------------------------------------------------------------------------
// Unavailability
// ---------------------------------------------------------------------------

export function getUnavailabilityByOwner(wsId: string, ownerId: string): UnavailableSlot[] {
  const prefix = `${wsId}#${ownerId}#`;
  const result: UnavailableSlot[] = [];
  for (const [key, slot] of data.unavailability) {
    if (key.startsWith(prefix)) result.push(slot);
  }
  return result;
}

export function getUnavailabilityByWorkspace(wsId: string): Map<string, UnavailableSlot[]> {
  const result = new Map<string, UnavailableSlot[]>();
  for (const [key, slot] of data.unavailability) {
    if (key.startsWith(`${wsId}#`)) {
      const ownerId = key.split('#')[1];
      const list = result.get(ownerId) ?? [];
      list.push(slot);
      result.set(ownerId, list);
    }
  }
  return result;
}

export function putUnavailability(wsId: string, ownerId: string, slot: UnavailableSlot): void {
  const id = `${slot.date}-${slot.startMinute}-${slot.endMinute}`;
  data.unavailability.set(unavailabilityKey(wsId, ownerId, id), slot);
}

export function deleteUnavailability(wsId: string, ownerId: string, slot: UnavailableSlot): void {
  const id = `${slot.date}-${slot.startMinute}-${slot.endMinute}`;
  data.unavailability.delete(unavailabilityKey(wsId, ownerId, id));
}

// ---------------------------------------------------------------------------
// Invitation
// ---------------------------------------------------------------------------

export function getInvitationsByWorkspace(wsId: string): Invitation[] {
  return [...data.invitations.values()].filter((inv) => inv.workspaceId === wsId);
}

export function getInvitationById(id: string): Invitation | null {
  return data.invitations.get(id) ?? null;
}

export function getInvitationByCode(code: string): Invitation | null {
  return [...data.invitations.values()].find((inv) => inv.code === code) ?? null;
}

export function putInvitation(inv: Invitation): void {
  data.invitations.set(inv.id, inv);
}

// ---------------------------------------------------------------------------
// Derived join helpers — what a real backend API layer would compute
// ---------------------------------------------------------------------------

/**
 * Join User + Membership into the TeamMember read model that the API returns.
 */
export function resolveTeamMember(wsId: string, userId: string): TeamMember | null {
  const m = getMembership(wsId, userId);
  if (!m) return null;
  const user = getUserById(userId);
  if (!user) return null;

  return {
    id: user.id,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
    collaborationWindows: user.collaborationWindows,
    workspaceRole: m.role,
    membershipStatus: m.status,
    joinedAtUtc: m.joinedAtUtc,
    joinedVia: m.joinedVia,
    source: m.source,
  };
}

/**
 * Bulk resolve all members of a workspace into TeamMember read models.
 */
export function resolveTeamMembers(wsId: string): TeamMember[] {
  const memberships = getMembershipsByWorkspace(wsId);
  const result: TeamMember[] = [];

  for (const m of memberships) {
    const user = getUserById(m.userId);
    if (!user) continue;
    result.push({
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      timezone: user.timezone,
      collaborationWindows: user.collaborationWindows,
      workspaceRole: m.role,
      membershipStatus: m.status,
      joinedAtUtc: m.joinedAtUtc,
      joinedVia: m.joinedVia,
      source: m.source,
    });
  }

  return result;
}

/**
 * Count active memberships for a workspace (replaces Workspace.memberCount).
 */
export function resolveMemberCount(wsId: string): number {
  return getMembershipsByWorkspace(wsId).filter((m) => m.status === 'active').length;
}

/**
 * Enrich a stored WorkspaceRecord with derived fields that the API returns
 * but DynamoDB doesn't store (memberCount, mode).
 */
export function resolveWorkspace(wsId: string, mode: ApiMode): Workspace | null {
  const ws = getWorkspaceById(wsId);
  if (!ws) return null;
  return { ...ws, memberCount: resolveMemberCount(wsId), mode };
}

export function resolveWorkspaces(tenantId: string, mode: ApiMode): Workspace[] {
  return getWorkspacesByTenant(tenantId).map((ws) => ({
    ...ws,
    memberCount: resolveMemberCount(ws.id),
    mode,
  }));
}

/**
 * Build WorkspaceInvitationInfo by joining Invitation + Workspace + User.
 */
export function resolveWorkspaceInvitationInfo(inv: Invitation): WorkspaceInvitationInfo {
  const ws = getWorkspaceById(inv.workspaceId);
  const creator = getUserById(inv.createdBy);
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
