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
    validateRequired(wsId, 'wsId');

    const body = JSON.parse(event.body ?? '{}');

    const service = resolveInvitationService();
    const result = await service.createPublicInvitation({
      tenantId,
      workspaceId: wsId,
      userId,
      description: body.description,
      expiresAtUtc: body.expiresAtUtc,
      maxUses: body.maxUses,
      requiresApproval: body.requiresApproval ?? false,
    });

    return success(201, result);
  } catch (err) {
    return error(err);
  }
}
