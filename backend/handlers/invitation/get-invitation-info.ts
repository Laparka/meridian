import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveInvitationService } from '../../modules/invitation';
import { success, error } from '../../shared/http-response';
import { validateRequired } from '../../shared/validation';

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyResultV2> {
  try {
    const code = event.pathParameters?.code;
    validateRequired(code, 'code');

    const service = resolveInvitationService();
    const result = await service.getInvitationInfo({ code });

    return success(200, result);
  } catch (err) {
    return error(err);
  }
}
