import type { IRecord } from '../base';
import type { MinuteRange } from '../user-profile/record';
import { WorkspaceMemberRecordId } from './record-id';

export class WorkspaceMemberRecord implements IRecord<WorkspaceMemberRecordId> {
  tenantId: string;
  workspaceId: string;
  userId: string;
  email: string;
  role: 'admin' | 'member';
  status: 'active' | 'pending' | 'deleted';
  joinedAtUtc: string | null;
  joinedVia: string | null;
  source: 'imported' | null;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  collaborationWindows: MinuteRange[];

  constructor(params: {
    tenantId: string;
    workspaceId: string;
    userId: string;
    email: string;
    role: 'admin' | 'member';
    status: 'active' | 'pending' | 'deleted';
    joinedAtUtc: string | null;
    joinedVia: string | null;
    source: 'imported' | null;
    displayName: string;
    avatarUrl: string | null;
    timezone: string;
    collaborationWindows: MinuteRange[];
  }) {
    this.tenantId = params.tenantId;
    this.workspaceId = params.workspaceId;
    this.userId = params.userId;
    this.email = params.email;
    this.role = params.role;
    this.status = params.status;
    this.joinedAtUtc = params.joinedAtUtc;
    this.joinedVia = params.joinedVia;
    this.source = params.source;
    this.displayName = params.displayName;
    this.avatarUrl = params.avatarUrl;
    this.timezone = params.timezone;
    this.collaborationWindows = params.collaborationWindows;
  }

  getRecordId(): WorkspaceMemberRecordId {
    return new WorkspaceMemberRecordId(this.tenantId, this.workspaceId, this.userId);
  }
}
