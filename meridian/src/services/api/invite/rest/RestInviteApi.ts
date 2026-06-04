import type { Invitation, AcceptResult, WorkspaceInvitationInfo } from '../../../../types/invitation.ts';
import type { IInviteApi, CreateMemberInvitationRequest, CreatePublicInvitationRequest } from '../types.ts';
import type { AcceptUser } from '../../shared/validation.ts';
import type { HttpClient } from '../../http.ts';
import { ApiError } from '../../http.ts';

class RestInviteApi implements IInviteApi {
  private readonly http: HttpClient;
  private readonly prefix: string;

  constructor(http: HttpClient, workspaceId: string) {
    this.http = http;
    this.prefix = `/api/workspaces/${workspaceId}`;
  }

  createMemberInvitation(request: CreateMemberInvitationRequest): Promise<Invitation> {
    return this.http.post<Invitation>(`${this.prefix}/invitations/member`, request);
  }

  createPublicInvitation(request: CreatePublicInvitationRequest): Promise<Invitation> {
    return this.http.post<Invitation>(`${this.prefix}/invitations/public`, request);
  }

  getInvitations(): Promise<Invitation[]> {
    return this.http.get<Invitation[]>(`${this.prefix}/invitations`);
  }

  async revokeInvitation(id: string): Promise<void> {
    await this.http.delete(`${this.prefix}/invitations/${id}`);
  }

  async getInvitationByCode(code: string): Promise<WorkspaceInvitationInfo | null> {
    try {
      return await this.http.get<WorkspaceInvitationInfo>(`/api/invitations/${encodeURIComponent(code)}`);
    } catch (e: unknown) {
      if (e instanceof ApiError && e.isNotFound) return null;
      throw e;
    }
  }

  acceptInvitation(code: string, _acceptor: AcceptUser): Promise<AcceptResult> {
    return this.http.post<AcceptResult>(`/api/invitations/${encodeURIComponent(code)}/accept`, {});
  }

  async declineInvitation(code: string): Promise<void> {
    await this.http.post(`/api/invitations/${encodeURIComponent(code)}/decline`, {});
  }
}

export function createRestInviteApi(http: HttpClient, workspaceId: string): IInviteApi {
  return new RestInviteApi(http, workspaceId);
}
