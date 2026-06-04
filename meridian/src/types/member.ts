import type { MinuteRange } from './calendar.ts';

export type { WorkspaceRole, MembershipStatus } from './membership.ts';

export type CollaborationWindow = MinuteRange;

/**
 * Derived read model: built by joining User + Membership at the API layer.
 * Not stored directly in mock/local stores.
 */
export interface TeamMember {
  id: string;
  displayName: string;
  role?: string;
  avatarUrl?: string;
  timezone?: string;
  workspaceRole: 'admin' | 'member';
  membershipStatus: 'active' | 'pending';
  joinedAtUtc?: string;
  joinedVia?: string;
  source?: 'imported';
  collaborationWindows?: CollaborationWindow[];
}
