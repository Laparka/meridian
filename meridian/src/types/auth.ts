import type { WorkspaceRole } from './membership.ts';

export type ApiMode = 'mock' | 'local' | 'prod';
export type AuthStatus = 'loading' | 'unauthenticated' | 'membership-required' | 'ready';

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  status: 'active' | 'pending';
}

export interface AuthMeResponse {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  plan: string;
  tenantId: string;
  availableWorkspaces: WorkspaceSummary[];
}
