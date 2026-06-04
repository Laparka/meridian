export type UserPlan = 'free' | 'team';

export interface Subscription {
  plan: UserPlan;
  status: 'active' | 'expired' | 'trial';
  trialEndsAtUtc?: string;
  expiresAtUtc?: string;
}
