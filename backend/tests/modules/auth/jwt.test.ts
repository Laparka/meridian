import { describe, it, expect, beforeAll } from 'vitest';
import { signJwt, verifyJwt } from '../../../modules/auth/jwt';

beforeAll(() => {
  process.env.JWT_SECRET = 'test-secret-for-unit-tests-only';
});

describe('signJwt + verifyJwt', () => {
  const payload = {
    sub: 'user-001',
    tid: 'tenant-001',
    email: 'test@example.com',
    plan: 'free',
  };

  it('signs and verifies a valid token', async () => {
    const token = await signJwt(payload);
    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3);

    const verified = await verifyJwt(token);
    expect(verified.sub).toBe(payload.sub);
    expect(verified.tid).toBe(payload.tid);
    expect(verified.email).toBe(payload.email);
    expect(verified.plan).toBe(payload.plan);
  });

  it('rejects a tampered token', async () => {
    const token = await signJwt(payload);
    const tampered = token.slice(0, -5) + 'XXXXX';
    await expect(verifyJwt(tampered)).rejects.toThrow();
  });

  it('rejects a token with missing claims', async () => {
    const { SignJWT } = await import('jose');
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const token = await new SignJWT({ sub: 'user-001' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setIssuer('meridian')
      .setExpirationTime('1h')
      .sign(secret);

    await expect(verifyJwt(token)).rejects.toThrow('missing required claims');
  });
});
