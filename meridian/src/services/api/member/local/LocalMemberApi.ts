import type { CollaborationWindow, TeamMember, WorkspaceRole } from '../../../../types/member.ts';
import type { IMemberApi } from '../types.ts';
import type { LocalStore } from '../../local/local-store.ts';
import { getLocalStore } from '../../local/local-store.ts';
import { ApiError } from '../../http.ts';
import { assertAdmin } from '../../shared/validation.ts';

class LocalMemberApi implements IMemberApi {
  private readonly store: LocalStore;
  private readonly workspaceId: string;
  private readonly currentUserId: string;
  private readonly workspaceRole: WorkspaceRole;

  constructor(userId: string, workspaceId: string, currentUserId: string, workspaceRole: WorkspaceRole) {
    this.store = getLocalStore(userId);
    this.workspaceId = workspaceId;
    this.currentUserId = currentUserId;
    this.workspaceRole = workspaceRole;
  }

  async getCurrentUser(): Promise<TeamMember> {
    const member = this.store.resolveTeamMember(this.workspaceId, this.currentUserId);
    if (!member) throw new ApiError(404, 'Not Found', { message: 'Current user not found' });
    return member;
  }

  async getMembers(): Promise<TeamMember[]> {
    return this.store.resolveTeamMembers(this.workspaceId);
  }

  async getMemberById(id: string): Promise<TeamMember | null> {
    return this.store.resolveTeamMember(this.workspaceId, id);
  }

  async deleteMember(memberId: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    this.store.deleteMembership(this.workspaceId, memberId);
  }

  async approveMember(memberId: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    const m = this.store.getMembership(this.workspaceId, memberId);
    if (m) {
      m.status = 'active';
      this.store.putMembership(m);
    }
  }

  async rejectMember(memberId: string): Promise<void> {
    assertAdmin(this.workspaceRole);
    this.store.deleteMembership(this.workspaceId, memberId);
  }

  async updateTimezone(timezone: string): Promise<void> {
    const user = this.store.getUserById(this.currentUserId);
    if (!user) return;
    user.timezone = timezone;
    user.updatedAtUtc = new Date().toISOString();
    this.store.putUser(user);
  }

  async updateCollaborationWindows(windows: CollaborationWindow[]): Promise<void> {
    const user = this.store.getUserById(this.currentUserId);
    if (!user) return;
    user.collaborationWindows = windows.map((w) => ({ ...w }));
    user.updatedAtUtc = new Date().toISOString();
    this.store.putUser(user);
  }
}

export function createLocalMemberApi(
  userId: string,
  workspaceId: string,
  currentUserId: string,
  workspaceRole: WorkspaceRole = 'admin',
): IMemberApi {
  return new LocalMemberApi(userId, workspaceId, currentUserId, workspaceRole);
}
