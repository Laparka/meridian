import type { MinuteRange } from '../../shared/records/user-profile/record';

export interface TeamMember {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  workspaceRole: 'admin' | 'member';
  membershipStatus: 'active' | 'pending';
  joinedAtUtc: string | null;
  joinedVia: string | null;
  source: 'imported' | null;
  collaborationWindows: MinuteRange[];
}

export interface GetCurrentMemberRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  email: string;
}

export interface UpdateMemberProfileRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  email: string;
  timezone?: string;
  collaborationWindows?: MinuteRange[];
}

export interface ListMembersRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
}

export interface GetMemberRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  targetUserId: string;
}

export interface DeleteMemberRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  targetUserId: string;
}

export interface ApproveMemberRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  targetUserId: string;
}

export interface RejectMemberRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  targetUserId: string;
}

export interface ITeamService {
  getCurrentMember(request: GetCurrentMemberRequest): Promise<TeamMember>;
  updateMemberProfile(request: UpdateMemberProfileRequest): Promise<void>;
  listMembers(request: ListMembersRequest): Promise<TeamMember[]>;
  getMember(request: GetMemberRequest): Promise<TeamMember>;
  deleteMember(request: DeleteMemberRequest): Promise<void>;
  approveMember(request: ApproveMemberRequest): Promise<void>;
  rejectMember(request: RejectMemberRequest): Promise<void>;
}
