import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveAvailabilityService } from '../../modules/availability';
import { extractAuthContext } from '../../shared/auth-context';
import { success, error } from '../../shared/http-response';
import { validateRequired, validateMinuteRange } from '../../shared/validation';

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
    validateRequired(body.slot, 'slot');
    validateRequired(body.slot.day, 'slot.day');
    validateRequired(body.slot.timezone, 'slot.timezone');
    validateMinuteRange(body.slot.startMinute, body.slot.endMinute);

    const service = resolveAvailabilityService();
    const result = await service.createAvailability({
      tenantId,
      workspaceId: wsId,
      userId,
      slot: body.slot,
      recurrence: body.recurrence,
      date: body.date,
      label: body.label,
      color: body.color,
    });

    return success(201, result);
  } catch (err) {
    return error(err);
  }
}
