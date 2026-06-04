import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveTeamService } from '../../modules/team-management';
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
    const wsId = event.pathParameters?.wsId;
    validateRequired(wsId, 'wsId');

    const body = JSON.parse(event.body ?? '{}');

    const teamService = resolveTeamService();
    await teamService.updateMemberProfile({
      tenantId,
      workspaceId: wsId,
      userId,
      email,
      timezone: body.timezone,
      collaborationWindows: body.collaborationWindows,
    });

    return success(204);
  } catch (err) {
    return error(err);
  }
}
