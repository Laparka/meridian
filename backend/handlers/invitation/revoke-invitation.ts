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
    const { tenantId, userId } = extractAuthContext(event);
    const wsId = event.pathParameters?.wsId;
    const invitationId = event.pathParameters?.id;
    validateRequired(wsId, 'wsId');
    validateRequired(invitationId, 'id');

    const service = resolveInvitationService();
    await service.revokeInvitation({
      tenantId,
      workspaceId: wsId,
      userId,
      invitationId,
    });

    return success(204);
  } catch (err) {
    return error(err);
  }
}
