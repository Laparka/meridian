import type { APIGatewayProxyEventV2WithLambdaAuthorizer } from 'aws-lambda';
import type { UserPlan } from './plan';
import { ForbiddenError } from './errors';

export interface AuthContext {
  tenantId: string;
  userId: string;
  email: string;
  plan: UserPlan;
}

type AuthorizerContext = {
  tenantId?: string;
  userId?: string;
  email?: string;
  plan?: string;
};

type AuthorizedEvent = APIGatewayProxyEventV2WithLambdaAuthorizer<AuthorizerContext>;

export function extractAuthContext(event: AuthorizedEvent): AuthContext {
  const ctx = event.requestContext?.authorizer?.lambda;

  const tenantId = ctx?.tenantId;
  const userId = ctx?.userId;
  const email = ctx?.email;
  const plan = ctx?.plan;

  if (!tenantId || !userId || !email || !plan) {
    throw new ForbiddenError('Missing required auth context fields');
  }

  return { tenantId, userId, email, plan: plan as UserPlan };
}
