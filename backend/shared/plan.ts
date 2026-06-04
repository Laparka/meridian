export type UserPlan = 'free' | 'team';

export const FREE_PLAN: UserPlan = 'free';

export function isPaidPlan(plan: string): boolean {
  return plan !== FREE_PLAN;
}
