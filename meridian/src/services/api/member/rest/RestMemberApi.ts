import type { CollaborationWindow, TeamMember } from '../../../../types/member.ts';
import type { IMemberApi } from '../types.ts';
import type { HttpClient } from '../../http.ts';
import { ApiError } from '../../http.ts';

/**
 * REST implementation of the member API.
 *
 * User-level vs workspace-level fields:
 *   `timezone` and `collaborationWindows` are conceptually user-level data
 *   (one source of truth per user, observable in every workspace the user
 *   belongs to). The current contract still PATCHes a workspace-scoped path
 *   — `/workspaces/:wsId/members/me` — because the existing server surface
 *   is workspace-oriented. The server is expected to interpret these two
 *   fields as user-profile writes and fan them out to every workspace
 *   membership (projection / stream handler) so reads from sibling
 *   workspaces reflect the change. Mock/Local implementations simulate this
 *   fan-out in-process.
 *
 *   If/when a dedicated user endpoint ships (e.g. PATCH /users/me), migrate
 *   these two methods to it; the interface shape does not change.
 */
class RestMemberApi implements IMemberApi {
  private readonly http: HttpClient;
  private readonly prefix: string;

  constructor(http: HttpClient, workspaceId: string) {
    this.http = http;
    this.prefix = `/api/workspaces/${workspaceId}`;
  }

  getCurrentUser(): Promise<TeamMember> {
    return this.http.get<TeamMember>(`${this.prefix}/members/me`);
  }

  getMembers(): Promise<TeamMember[]> {
    return this.http.get<TeamMember[]>(`${this.prefix}/members`);
  }

  async getMemberById(id: string): Promise<TeamMember | null> {
    try {
      return await this.http.get<TeamMember>(`${this.prefix}/members/${id}`);
    } catch (e: unknown) {
      if (e instanceof ApiError && e.isNotFound) return null;
      throw e;
    }
  }

  async deleteMember(memberId: string): Promise<void> {
    await this.http.delete(`${this.prefix}/members/${memberId}`);
  }

  async approveMember(memberId: string): Promise<void> {
    await this.http.post(`${this.prefix}/members/${memberId}/approve`, {});
  }

  async rejectMember(memberId: string): Promise<void> {
    await this.http.post(`${this.prefix}/members/${memberId}/reject`, {});
  }

  async updateTimezone(timezone: string): Promise<void> {
    await this.http.patch(`${this.prefix}/members/me`, { timezone });
  }

  async updateCollaborationWindows(windows: CollaborationWindow[]): Promise<void> {
    await this.http.patch(`${this.prefix}/members/me`, { collaborationWindows: windows });
  }
}

export function createRestMemberApi(http: HttpClient, workspaceId: string): IMemberApi {
  return new RestMemberApi(http, workspaceId);
}
