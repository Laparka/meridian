import type { UserPlan } from './subscription.ts';

export interface Tenant {
  id: string;
  name: string;
  plan: UserPlan;
  createdAtUtc: string;
  updatedAtUtc: string;
}
