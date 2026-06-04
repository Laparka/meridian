export type WorkspaceRole = 'admin' | 'member';
export type MembershipStatus = 'active' | 'pending';

export interface Membership {
  userId: string;
  workspaceId: string;
  role: WorkspaceRole;
  status: MembershipStatus;
  joinedAtUtc?: string;
  joinedVia?: string;
  source?: 'imported';
}
