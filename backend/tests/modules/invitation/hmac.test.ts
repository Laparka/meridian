import { describe, it, expect, beforeAll } from 'vitest';
import { generateHmac, verifyHmac } from '../../../modules/invitation/hmac';

beforeAll(() => {
  process.env.INVITATION_HMAC_SECRET = 'test-hmac-secret';
});

describe('generateHmac', () => {
  it('produces a hex string', async () => {
    const hmac = await generateHmac('t-001', 'ws-001', 'inv-001');
    expect(typeof hmac).toBe('string');
    expect(hmac).toMatch(/^[0-9a-f]+$/);
  });

  it('is deterministic', async () => {
    const h1 = await generateHmac('t-001', 'ws-001', 'inv-001');
    const h2 = await generateHmac('t-001', 'ws-001', 'inv-001');
    expect(h1).toBe(h2);
  });

  it('changes with different inputs', async () => {
    const h1 = await generateHmac('t-001', 'ws-001', 'inv-001');
    const h2 = await generateHmac('t-001', 'ws-001', 'inv-002');
    expect(h1).not.toBe(h2);
  });
});

describe('verifyHmac', () => {
  it('returns true for correct signature', async () => {
    const sig = await generateHmac('t-001', 'ws-001', 'inv-001');
    expect(await verifyHmac('t-001', 'ws-001', 'inv-001', sig)).toBe(true);
  });

  it('returns false for wrong signature', async () => {
    expect(await verifyHmac('t-001', 'ws-001', 'inv-001', 'wrong-sig')).toBe(false);
  });

  it('returns false for different input', async () => {
    const sig = await generateHmac('t-001', 'ws-001', 'inv-001');
    expect(await verifyHmac('t-001', 'ws-001', 'inv-002', sig)).toBe(false);
  });
});
