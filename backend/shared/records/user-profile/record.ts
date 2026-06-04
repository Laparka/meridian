import type { IRecord } from '../base';
import type { UserPlan } from '../../plan';
import { UserProfileRecordId } from './record-id';

export type MinuteRange = {
  startMinute: number;
  endMinute: number;
};

export type UserSubscription = {
  plan: UserPlan;
  status: 'active' | 'expired' | 'trial';
  trialEndsAtUtc?: string;
  expiresAtUtc?: string;
};

export type ProfileWorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  role: 'admin' | 'member';
  status: 'active' | 'pending';
};

export class UserProfileRecord implements IRecord<UserProfileRecordId> {
  tenantId: string;
  userId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  timezone: string;
  collaborationWindows: MinuteRange[];
  subscription: UserSubscription;
  availableWorkspaces: ProfileWorkspaceSummary[];
  status: 'active' | 'deleted';
  createdAtUtc: string;
  updatedAtUtc: string;

  constructor(params: {
    tenantId: string;
    userId: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    timezone: string;
    collaborationWindows: MinuteRange[];
    subscription: UserSubscription;
    availableWorkspaces: ProfileWorkspaceSummary[];
    status: 'active' | 'deleted';
    createdAtUtc: string;
    updatedAtUtc: string;
  }) {
    this.tenantId = params.tenantId;
    this.userId = params.userId;
    this.email = params.email;
    this.displayName = params.displayName;
    this.avatarUrl = params.avatarUrl;
    this.timezone = params.timezone;
    this.collaborationWindows = params.collaborationWindows;
    this.subscription = params.subscription;
    this.availableWorkspaces = params.availableWorkspaces;
    this.status = params.status;
    this.createdAtUtc = params.createdAtUtc;
    this.updatedAtUtc = params.updatedAtUtc;
  }

  getRecordId(): UserProfileRecordId {
    return new UserProfileRecordId(this.email, this.tenantId, this.userId);
  }
}
