import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveAvailabilityService } from '../../modules/availability';
import { extractAuthContext } from '../../shared/auth-context';
import { success, error } from '../../shared/http-response';
import { validateRequired, validateIsoDate } from '../../shared/validation';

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

    const weekStart = event.queryStringParameters?.weekStart;
    validateRequired(weekStart, 'weekStart');
    validateIsoDate(weekStart, 'weekStart');

    const service = resolveAvailabilityService();
    const result = await service.getUnavailability({
      tenantId,
      workspaceId: wsId,
      userId,
      weekStart,
    });

    return success(200, result);
  } catch (err) {
    return error(err);
  }
}
