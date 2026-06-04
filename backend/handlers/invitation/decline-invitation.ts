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
    extractAuthContext(event);
    const code = event.pathParameters?.code;
    validateRequired(code, 'code');

    const service = resolveInvitationService();
    await service.declineInvitation({ code });

    return success(204);
  } catch (err) {
    return error(err);
  }
}
