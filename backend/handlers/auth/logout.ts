import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { success } from '../../shared/http-response';

const CLEAR_COOKIE = 'meridian_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';

export async function handler(
  _event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyResultV2> {
  return {
    ...success(204),
    cookies: [CLEAR_COOKIE],
  };
}
