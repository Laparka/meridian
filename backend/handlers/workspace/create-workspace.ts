import type { APIGatewayProxyEventV2WithLambdaAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { resolveWorkspaceService } from '../../modules/workspace';
import { extractAuthContext } from '../../shared/auth-context';
import { isPaidPlan } from '../../shared/plan';
import { success, error } from '../../shared/http-response';
import { ForbiddenError } from '../../shared/errors';
import { validateRequired, validateString } from '../../shared/validation';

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
    const { tenantId, userId, email, plan } = extractAuthContext(event);
    if (!isPaidPlan(plan)) {
      throw new ForbiddenError('Workspace creation requires a paid plan');
    }
    const body = JSON.parse(event.body ?? '{}');

    validateRequired(body.name, 'name');
    validateString(body.name, 'name', { minLength: 1, maxLength: 100 });

    const workspaceService = resolveWorkspaceService();
    const result = await workspaceService.createWorkspace({
      tenantId,
      userId,
      email,
      name: body.name,
      description: body.description,
    });

    return success(201, result);
  } catch (err) {
    return error(err);
  }
}
