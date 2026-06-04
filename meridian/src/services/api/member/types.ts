import type { CollaborationWindow, TeamMember } from '../../../types/member.ts';

export interface IMemberApi {
  getCurrentUser(): Promise<TeamMember>;
  getMembers(): Promise<TeamMember[]>;
  getMemberById(id: string): Promise<TeamMember | null>;
  deleteMember(memberId: string): Promise<void>;
  approveMember(memberId: string): Promise<void>;
  rejectMember(memberId: string): Promise<void>;
  updateTimezone(timezone: string): Promise<void>;
  updateCollaborationWindows(windows: CollaborationWindow[]): Promise<void>;
}
