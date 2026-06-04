/// <reference types="node" />
import { describe, it, expect, beforeAll } from 'vitest';
import { handler } from '../../authorizer/jwt-authorizer';
import { signJwt } from '../../modules/auth/jwt';
import type { APIGatewayRequestAuthorizerEventV2 } from 'aws-lambda';

const TEST_SECRET = 'test-secret-for-authorizer-tests';

function fakeEvent(
  routeKey: string,
  cookies?: string[],
): APIGatewayRequestAuthorizerEventV2 {
  return {
    version: '2.0',
    type: 'REQUEST',
    routeArn: `arn:aws:execute-api:us-east-1:123:api/${routeKey.replace(' ', '/')}`,
    identitySource: [],
    routeKey,
    rawPath: routeKey.split(' ')[1],
    rawQueryString: '',
    headers: {},
    cookies,
    requestContext: {
      accountId: '123', apiId: 'api', domainName: 'api.example.com', domainPrefix: 'api',
      http: { method: 'GET', path: '/test', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 'test' },
      requestId: 'req-1', routeKey, stage: '$default',
      time: '01/Jan/2025:00:00:00 +0000', timeEpoch: 0,
    },
  } as APIGatewayRequestAuthorizerEventV2;
}

async function tokenForPlan(plan: string): Promise<string> {
  return signJwt({ sub: 'user-1', tid: 'tenant-public', email: 'test@example.com', plan });
}

beforeAll(() => {
  process.env.JWT_SECRET = TEST_SECRET;
});

describe('jwt-authorizer', () => {
  it('allows a paid-plan token on any route', async () => {
    const token = await tokenForPlan('team');
    const result = await handler(fakeEvent('GET /api/workspaces', [`meridian_session=${token}`]));
    expect(result.isAuthorized).toBe(true);
    expect(result.context.plan).toBe('team');
  });

  it('allows a free-plan token on GET /api/auth/me', async () => {
    const token = await tokenForPlan('free');
    const result = await handler(fakeEvent('GET /api/auth/me', [`meridian_session=${token}`]));
    expect(result.isAuthorized).toBe(true);
  });

  it('allows a free-plan token on POST /api/invitations/{code}/accept', async () => {
    const token = await tokenForPlan('free');
    const result = await handler(fakeEvent('POST /api/invitations/{code}/accept', [`meridian_session=${token}`]));
    expect(result.isAuthorized).toBe(true);
  });

  it('allows a free-plan token on POST /api/invitations/{code}/decline', async () => {
    const token = await tokenForPlan('free');
    const result = await handler(fakeEvent('POST /api/invitations/{code}/decline', [`meridian_session=${token}`]));
    expect(result.isAuthorized).toBe(true);
  });

  it('blocks a free-plan token on GET /api/workspaces', async () => {
    const token = await tokenForPlan('free');
    const result = await handler(fakeEvent('GET /api/workspaces', [`meridian_session=${token}`]));
    expect(result.isAuthorized).toBe(false);
  });

  it('blocks a free-plan token on POST /api/workspaces', async () => {
    const token = await tokenForPlan('free');
    const result = await handler(fakeEvent('POST /api/workspaces', [`meridian_session=${token}`]));
    expect(result.isAuthorized).toBe(false);
  });

  it('blocks a free-plan token on workspace sub-routes', async () => {
    const token = await tokenForPlan('free');
    for (const route of [
      'GET /api/workspaces/{wsId}/availability',
      'POST /api/workspaces/{wsId}/availability',
      'GET /api/workspaces/{wsId}/members',
      'GET /api/workspaces/{wsId}/members/me',
      'POST /api/workspaces/{wsId}/invitations/member',
    ]) {
      const result = await handler(fakeEvent(route, [`meridian_session=${token}`]));
      expect(result.isAuthorized, `expected blocked for: ${route}`).toBe(false);
    }
  });
});
