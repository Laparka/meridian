import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveAvailabilityService } from '../../modules/availability';
import { extractAuthContext } from '../../shared/auth-context';
import { success, error } from '../../shared/http-response';
import { validateRequired, validateIsoDate, validateMinuteRange } from '../../shared/validation';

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
    validateRequired(body.slotType, 'slotType');
    validateRequired(body.date, 'date');
    validateIsoDate(body.date, 'date');
    validateMinuteRange(body.startMinute, body.endMinute);

    const service = resolveAvailabilityService();
    const result = await service.createUnavailability({
      tenantId,
      workspaceId: wsId,
      userId,
      slot: {
        slotType: body.slotType,
        date: body.date,
        startMinute: body.startMinute,
        endMinute: body.endMinute,
        title: body.title,
        participantCount: body.participantCount,
        acceptedCount: body.acceptedCount,
      },
    });

    return success(201, result);
  } catch (err) {
    return error(err);
  }
}
