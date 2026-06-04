import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveInvitationService } from '../../modules/invitation';
import { extractAuthContext } from '../../shared/auth-context';
import { success, error } from '../../shared/http-response';
import { validateRequired } from '../../shared/validation';

type AuthorizerContext = {
  tenantId?: string;
  userId?: string;
  email?: string;
  plan?: string;
};

export async function handler(
  event: APIGatewayProxyEventV2WithLambdaAuthorizer<AuthorizerContext>,
): Promise<APIGatewayProxyResultV2> {
  try {
    const { tenantId, userId, email } = extractAuthContext(event);
    const code = event.pathParameters?.code;
    validateRequired(code, 'code');

    const service = resolveInvitationService();
    const result = await service.acceptInvitation({
      tenantId,
      userId,
      email,
      code,
    });

    return success(200, result);
  } catch (err) {
    return error(err);
  }
}
