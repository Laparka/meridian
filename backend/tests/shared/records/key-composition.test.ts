import { describe, it, expect } from 'vitest';
import { composeKey, decomposeKey, exactSortKey } from '../../../shared/records/base';
import { TenantRecordId } from '../../../shared/records/tenant/record-id';
import { WorkspaceRecordId } from '../../../shared/records/workspace-record/record-id';
import { UserProfileRecordId } from '../../../shared/records/user-profile/record-id';
import { AvailabilityRecordId } from '../../../shared/records/availability/record-id';
import { WorkspaceMemberRecordId } from '../../../shared/records/workspace-member/record-id';
import { InvitationRecordId } from '../../../shared/records/invitation/record-id';
import { UnavailabilityRecordId } from '../../../shared/records/unavailability/record-id';

describe('composeKey', () => {
  it('joins segments with #', () => {
    expect(composeKey(['tenant-001', 'WorkspaceRecord'])).toBe('tenant-001#WorkspaceRecord');
  });

  it('handles single segment', () => {
    expect(composeKey(['TenantRecord'])).toBe('TenantRecord');
  });

  it('handles empty segments', () => {
    expect(composeKey([])).toBe('');
  });
});

describe('decomposeKey', () => {
  it('splits on #', () => {
    expect(decomposeKey('tenant-001#WorkspaceMemberRecord#ws-001')).toEqual(['tenant-001', 'WorkspaceMemberRecord', 'ws-001']);
  });

  it('handles single segment', () => {
    expect(decomposeKey('TenantRecord')).toEqual(['TenantRecord']);
  });
});

describe('exactSortKey', () => {
  it('composes SK for an eq record ID', () => {
    const id = new TenantRecordId('tenant-001');
    expect(exactSortKey(id)).toBe('tenant-001');
  });

  it('throws for non-eq operator', () => {
    const id = { getSortKeys: () => ['A'], getOperator: () => 'begins_with' as const } as any;
    expect(() => exactSortKey(id)).toThrow('Expected eq operator');
  });
});

describe('TenantRecordId (global)', () => {
  it('PK = TenantRecord', () => {
    const id = new TenantRecordId('t-001');
    expect(composeKey(id.getPartitionKeys())).toBe('TenantRecord');
  });

  it('SK = {tenantId}', () => {
    const id = new TenantRecordId('t-001');
    expect(exactSortKey(id)).toBe('t-001');
  });
});

describe('UserProfileRecordId (global)', () => {
  it('PK = UserProfileRecord#{email}', () => {
    const id = new UserProfileRecordId('user@example.com', 't-001', 'u-001');
    expect(composeKey(id.getPartitionKeys())).toBe('UserProfileRecord#user@example.com');
  });

  it('SK = {tenantId}#{userId}', () => {
    const id = new UserProfileRecordId('user@example.com', 't-001', 'u-001');
    expect(exactSortKey(id)).toBe('t-001#u-001');
  });
});

describe('WorkspaceRecordId (tenant-scoped)', () => {
  it('PK = {tenantId}#WorkspaceRecord', () => {
    const id = new WorkspaceRecordId('t-001', 'ws-001');
    expect(composeKey(id.getPartitionKeys())).toBe('t-001#WorkspaceRecord');
  });

  it('SK = {workspaceId}', () => {
    const id = new WorkspaceRecordId('t-001', 'ws-001');
    expect(exactSortKey(id)).toBe('ws-001');
  });
});

describe('WorkspaceMemberRecordId (tenant-scoped)', () => {
  it('PK = {tenantId}#WorkspaceMemberRecord#{workspaceId}', () => {
    const id = new WorkspaceMemberRecordId('t-001', 'ws-001', 'u-001');
    expect(composeKey(id.getPartitionKeys())).toBe('t-001#WorkspaceMemberRecord#ws-001');
  });

  it('SK = {userId}', () => {
    const id = new WorkspaceMemberRecordId('t-001', 'ws-001', 'u-001');
    expect(exactSortKey(id)).toBe('u-001');
  });
});

describe('AvailabilityRecordId (tenant-scoped)', () => {
  it('PK = {tenantId}#AvailabilityRecord#{workspaceId}', () => {
    const id = new AvailabilityRecordId({
      tenantId: 't-001',
      workspaceId: 'ws-001',
      ownerId: 'u-001',
      recurrence: 'WEEKLY',
      dayOrDate: 'mon',
      availabilityId: 'avail-001',
    });
    expect(composeKey(id.getPartitionKeys())).toBe('t-001#AvailabilityRecord#ws-001');
  });

  it('SK = {ownerId}#{recurrence}#{dayOrDate}#{availabilityId}', () => {
    const id = new AvailabilityRecordId({
      tenantId: 't-001',
      workspaceId: 'ws-001',
      ownerId: 'u-001',
      recurrence: 'WEEKLY',
      dayOrDate: 'mon',
      availabilityId: 'avail-001',
    });
    expect(exactSortKey(id)).toBe('u-001#WEEKLY#mon#avail-001');
  });
});

describe('UnavailabilityRecordId (tenant-scoped)', () => {
  it('PK = {tenantId}#UnavailabilityRecord#{workspaceId}#{ownerId}', () => {
    const id = new UnavailabilityRecordId({
      tenantId: 't-001',
      workspaceId: 'ws-001',
      ownerId: 'u-001',
      date: '2026-04-20',
      startMinute: 600,
      endMinute: 660,
    });
    expect(composeKey(id.getPartitionKeys())).toBe('t-001#UnavailabilityRecord#ws-001#u-001');
  });
});

describe('InvitationRecordId (tenant-scoped)', () => {
  it('PK = {tenantId}#InvitationRecord#{workspaceId}', () => {
    const id = new InvitationRecordId('t-001', 'ws-001', 'inv-001');
    expect(composeKey(id.getPartitionKeys())).toBe('t-001#InvitationRecord#ws-001');
  });

  it('SK = {invitationId}', () => {
    const id = new InvitationRecordId('t-001', 'ws-001', 'inv-001');
    expect(exactSortKey(id)).toBe('inv-001');
  });
});
