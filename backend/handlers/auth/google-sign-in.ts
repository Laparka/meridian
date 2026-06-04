import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveAuthService } from '../../modules/auth';
import { validateRequired } from '../../shared/validation';
import { success, error } from '../../shared/http-response';

const COOKIE_MAX_AGE = 3600;

function sessionCookie(token: string): string {
  return `meridian_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${COOKIE_MAX_AGE}`;
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyResultV2> {
  try {
    const body = JSON.parse(event.body ?? '{}');
    validateRequired(body.code, 'code');
    validateRequired(body.redirectUri, 'redirectUri');
    validateRequired(body.timezone, 'timezone');

    const authService = resolveAuthService();
    const result = await authService.googleSignIn({
      code: body.code,
      redirectUri: body.redirectUri,
      timezone: body.timezone,
    });

    return {
      ...success(200, { user: result.user }),
      cookies: [sessionCookie(result.token)],
    };
  } catch (err) {
    return error(err);
  }
}
