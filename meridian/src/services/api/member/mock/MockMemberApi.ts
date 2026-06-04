import type { CollaborationWindow, TeamMember, WorkspaceRole } from '../../../../types/member.ts';
import type { IMemberApi } from '../types.ts';
import {
  resolveTeamMember, resolveTeamMembers, getUserById, putUser,
  getMembership, deleteMembership, putMembership,
  DEMO_USER_ID,
} from '../../mock/mock-store.ts';
import { ApiError } from '../../http.ts';
import { assertAdmin } from '../../shared/validation.ts';

class MockMemberApi implements IMemberApi {
  private readonly workspaceId: string;
  private readonly currentUserId: string;
  private readonly workspaceRole: WorkspaceRole;

  constructor(workspaceId: string, currentUserId: string, workspaceRole: WorkspaceRole) {
    this.workspaceId = workspaceId;
    this.currentUserId = currentUserId;
    this.workspaceRole = workspaceRole;
  }

  async getCurrentUser(): Promise<TeamMember> {
    const member = resolveTeamMember(this.workspaceId, this.currentUserId);
    if (!member) throw new ApiError(404, 'Not Found', { message: 'Current user not found in workspace' });
    return member;
  }

  async getMembers(): Promise<TeamMember[]> {
    return resolveTeamMembers(this.workspaceId);
  }

  async getMemberById(id: string): Promise<TeamMember | null> {
    return resolveTeamMember(this.workspaceId, id);
  }

  async deleteMember(memberId: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    deleteMembership(this.workspaceId, memberId);
  }

  async approveMember(memberId: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    const m = getMembership(this.workspaceId, memberId);
    if (m) {
      m.status = 'active';
      putMembership(m);
    }
  }

  async rejectMember(memberId: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    deleteMembership(this.workspaceId, memberId);
  }

  async updateTimezone(timezone: string): Promise<void> {
    const user = getUserById(this.currentUserId);
    if (!user) return;
    user.timezone = timezone;
    user.updatedAtUtc = new Date().toISOString();
    putUser(user);
  }

  async updateCollaborationWindows(windows: CollaborationWindow[]): Promise<void> {
    const user = getUserById(this.currentUserId);
    if (!user) return;
    user.collaborationWindows = windows.map((w) => ({ ...w }));
    user.updatedAtUtc = new Date().toISOString();
    putUser(user);
  }
}

export function createMockMemberApi(
  workspaceId: string,
  currentUserId: string = DEMO_USER_ID,
  workspaceRole: WorkspaceRole = 'admin',
): IMemberApi {
  return new MockMemberApi(workspaceId, currentUserId, workspaceRole);
}
