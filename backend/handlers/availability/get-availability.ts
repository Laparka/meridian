import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveAvailabilityService } from '../../modules/availability';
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

    const type = event.queryStringParameters?.type;
    const ownerId = event.queryStringParameters?.ownerId;
    const weekStart = event.queryStringParameters?.weekStart;

    const service = resolveAvailabilityService();

    if (type === 'author') {
      const result = await service.getAuthorAvailability({
        tenantId, workspaceId: wsId, userId, weekStart: weekStart ?? undefined,
      });
      return success(200, result);
    }

    if (ownerId) {
      const result = await service.getMemberAvailability({
        tenantId, workspaceId: wsId, userId, ownerId,
      });
      return success(200, result);
    }

    validateRequired(weekStart, 'weekStart');
    const result = await service.getAllAvailability({
      tenantId, workspaceId: wsId, userId, weekStart,
    });
    return success(200, result);
  } catch (err) {
    return error(err);
  }
}
