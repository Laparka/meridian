import { describe, it, expect } from 'vitest';
import { encodeInvitationCode, decodeInvitationCode } from '../../../modules/invitation/code';

describe('encodeInvitationCode + decodeInvitationCode', () => {
  it('roundtrips correctly', () => {
    const code = encodeInvitationCode('t-001', 'ws-001', 'inv-001', 'abc123sig');
    const decoded = decodeInvitationCode(code);
    expect(decoded.tenantId).toBe('t-001');
    expect(decoded.workspaceId).toBe('ws-001');
    expect(decoded.invitationId).toBe('inv-001');
    expect(decoded.signature).toBe('abc123sig');
  });

  it('produces a base64 string', () => {
    const code = encodeInvitationCode('t', 'w', 'i', 'sig');
    expect(typeof code).toBe('string');
    expect(Buffer.from(code, 'base64').toString('utf-8')).toContain('t:w:i.sig');
  });

  it('throws on invalid base64', () => {
    expect(() => decodeInvitationCode('not-valid!!!')).toThrow();
  });

  it('throws on missing signature (no dot)', () => {
    const code = Buffer.from('t:w:i', 'utf-8').toString('base64');
    expect(() => decodeInvitationCode(code)).toThrow('missing signature');
  });

  it('throws on empty signature', () => {
    const code = Buffer.from('t:w:i.', 'utf-8').toString('base64');
    expect(() => decodeInvitationCode(code)).toThrow('empty signature');
  });

  it('throws on wrong number of segments', () => {
    const code = Buffer.from('t:w.sig', 'utf-8').toString('base64');
    expect(() => decodeInvitationCode(code)).toThrow('expected 3 segments');
  });

  it('throws on empty segment', () => {
    const code = Buffer.from('t::i.sig', 'utf-8').toString('base64');
    expect(() => decodeInvitationCode(code)).toThrow('empty segment');
  });
});
