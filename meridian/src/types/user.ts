import type { CollaborationWindow } from './member.ts';
import type { Subscription } from './subscription.ts';

export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  timezone: string;
  collaborationWindows: CollaborationWindow[];
  subscription: Subscription;
  createdAtUtc: string;
  updatedAtUtc: string;
}
