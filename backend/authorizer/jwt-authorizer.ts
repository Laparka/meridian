import type {
  APIGatewayRequestAuthorizerEventV2,
  APIGatewaySimpleAuthorizerWithContextResult,
} from 'aws-lambda';
import { verifyJwt } from '../modules/auth/jwt';
import type { UserPlan } from '../shared/plan';
import { FREE_PLAN } from '../shared/plan';

interface AuthorizerContext {
  tenantId: string;
  userId: string;
  email: string;
  plan: UserPlan;
}

type AuthorizerResult = APIGatewaySimpleAuthorizerWithContextResult<AuthorizerContext>;

const FREE_PLAN_BLOCKLIST: readonly string[] = [
  'POST /api/workspaces',
];

function extractToken(event: APIGatewayRequestAuthorizerEventV2): string | null {
  const authHeader = event.headers?.authorization ?? event.headers?.Authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }

  const cookies = event.cookies;
  if (cookies) {
    for (const cookie of cookies) {
      const [name, ...rest] = cookie.split('=');
      if (name === 'meridian_session') {
        return rest.join('=');
      }
    }
  }

  return null;
}

const DENIED: AuthorizerResult = { isAuthorized: false, context: {} as AuthorizerContext };

export async function handler(
  event: APIGatewayRequestAuthorizerEventV2,
): Promise<AuthorizerResult> {
  console.log('[authorizer] cookies:', JSON.stringify(event.cookies ?? []));
  console.log('[authorizer] auth header present:', !!event.headers?.authorization);
  console.log('[authorizer] JWT_SECRET set:', !!process.env.JWT_SECRET, 'length:', process.env.JWT_SECRET?.length ?? 0);

  const token = extractToken(event);
  if (!token) {
    console.log('[authorizer] no token found — rejecting');
    return DENIED;
  }

  console.log('[authorizer] token found, length:', token.length);

  try {
    const claims = await verifyJwt(token);
    console.log('[authorizer] verified — userId:', claims.sub, 'email:', claims.email, 'plan:', claims.plan);

    if (claims.plan === FREE_PLAN && FREE_PLAN_BLOCKLIST.includes(event.routeKey)) {
      console.log('[authorizer] free plan blocked for route:', event.routeKey);
      return DENIED;
    }

    return {
      isAuthorized: true,
      context: {
        tenantId: claims.tid,
        userId: claims.sub,
        email: claims.email,
        plan: claims.plan as UserPlan,
      },
    };
  } catch (err) {
    console.log('[authorizer] verify failed:', (err as Error).message);
    return DENIED;
  }
}
