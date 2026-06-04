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
    const availId = event.pathParameters?.id;
    validateRequired(wsId, 'wsId');
    validateRequired(availId, 'id');

    const body = JSON.parse(event.body ?? '{}');

    const service = resolveAvailabilityService();
    const result = await service.updateAvailability({
      tenantId,
      workspaceId: wsId,
      userId,
      availabilityId: availId,
      slot: body.slot,
      recurrence: body.recurrence,
      date: body.date,
      label: body.label,
      color: body.color,
    });

    return success(200, result);
  } catch (err) {
    return error(err);
  }
}
