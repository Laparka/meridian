import { describe, it, expect } from 'vitest';
import { TenantRecord } from '../../../shared/records/tenant/record';
import { TenantRecordMapper } from '../../../shared/records/tenant/mapper';
import { UserProfileRecord } from '../../../shared/records/user-profile/record';
import { UserProfileRecordMapper } from '../../../shared/records/user-profile/mapper';
import { WorkspaceRecord } from '../../../shared/records/workspace-record/record';
import { WorkspaceRecordMapper } from '../../../shared/records/workspace-record/mapper';
import { WorkspaceMemberRecord } from '../../../shared/records/workspace-member/record';
import { WorkspaceMemberRecordMapper } from '../../../shared/records/workspace-member/mapper';
import { AvailabilityRecord } from '../../../shared/records/availability/record';
import { AvailabilityRecordMapper } from '../../../shared/records/availability/mapper';
import { UnavailabilityRecord } from '../../../shared/records/unavailability/record';
import { UnavailabilityRecordMapper } from '../../../shared/records/unavailability/mapper';
import { InvitationRecord } from '../../../shared/records/invitation/record';
import { InvitationRecordMapper } from '../../../shared/records/invitation/mapper';

describe('TenantRecord roundtrip', () => {
  const mapper = new TenantRecordMapper();
  const record = new TenantRecord({
    tenantId: 'tenant-001',
    name: 'Acme Corp',
    plan: 'team',
    status: 'active',
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-02T00:00:00Z',
  });

  it('roundtrips correctly', () => {
    const item = mapper.toDynamo(record);
    const restored = mapper.fromDynamo(item);
    expect(restored.tenantId).toBe(record.tenantId);
    expect(restored.name).toBe(record.name);
    expect(restored.plan).toBe(record.plan);
    expect(restored.status).toBe(record.status);
  });

  it('produces correct DynamoDB keys', () => {
    const item = mapper.toDynamo(record);
    expect(item.PK).toBe('TenantRecord');
    expect(item.SK).toBe('tenant-001');
  });

  it('does not contain record_type', () => {
    const item = mapper.toDynamo(record);
    expect(item).not.toHaveProperty('record_type');
  });
});

describe('UserProfileRecord roundtrip', () => {
  const mapper = new UserProfileRecordMapper();
  const record = new UserProfileRecord({
    email: 'user@example.com',
    tenantId: 'tenant-001',
    userId: 'u-001',
    displayName: 'Test User',
    avatarUrl: 'https://example.com/avatar.png',
    timezone: 'America/New_York',
    collaborationWindows: [{ startMinute: 540, endMinute: 1020 }],
    subscription: { plan: 'free', status: 'active' },
    availableWorkspaces: [],
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-02T00:00:00Z',
  });

  it('roundtrips correctly', () => {
    const item = mapper.toDynamo(record);
    const restored = mapper.fromDynamo(item);
    expect(restored.email).toBe(record.email);
    expect(restored.userId).toBe(record.userId);
    expect(restored.displayName).toBe(record.displayName);
    expect(restored.timezone).toBe(record.timezone);
  });

  it('produces global PK with class name', () => {
    const item = mapper.toDynamo(record);
    expect(item.PK).toBe('UserProfileRecord#user@example.com');
    expect(item.SK).toBe('tenant-001#u-001');
    expect(item.owner_id).toBe('user@example.com');
  });

  it('does not contain record_type', () => {
    const item = mapper.toDynamo(record);
    expect(item).not.toHaveProperty('record_type');
  });
});

describe('WorkspaceRecord roundtrip', () => {
  const mapper = new WorkspaceRecordMapper();
  const record = new WorkspaceRecord({
    tenantId: 'tenant-001',
    workspaceId: 'ws-001',
    name: 'Engineering',
    slug: 'engineering',
    description: 'Engineering team workspace',
    status: 'active',
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-02T00:00:00Z',
  });

  it('roundtrips correctly', () => {
    const item = mapper.toDynamo(record);
    const restored = mapper.fromDynamo(item);
    expect(restored.workspaceId).toBe(record.workspaceId);
    expect(restored.name).toBe(record.name);
    expect(restored.slug).toBe(record.slug);
    expect(restored.description).toBe(record.description);
  });

  it('produces tenant-scoped PK with class name', () => {
    const item = mapper.toDynamo(record);
    expect(item.PK).toBe('tenant-001#WorkspaceRecord');
    expect(item.SK).toBe('ws-001');
  });

  it('does not contain record_type', () => {
    const item = mapper.toDynamo(record);
    expect(item).not.toHaveProperty('record_type');
  });
});

describe('WorkspaceMemberRecord roundtrip', () => {
  const mapper = new WorkspaceMemberRecordMapper();
  const record = new WorkspaceMemberRecord({
    tenantId: 'tenant-001',
    workspaceId: 'ws-001',
    userId: 'u-001',
    email: 'user@example.com',
    role: 'admin',
    status: 'active',
    displayName: 'Test User',
    avatarUrl: 'https://example.com/avatar.png',
    timezone: 'UTC',
    collaborationWindows: [],
    joinedVia: 'direct',
    joinedAtUtc: '2026-01-01T00:00:00Z',
    source: null,
  });

  it('roundtrips correctly', () => {
    const item = mapper.toDynamo(record);
    const restored = mapper.fromDynamo(item);
    expect(restored.userId).toBe(record.userId);
    expect(restored.email).toBe(record.email);
    expect(restored.role).toBe(record.role);
    expect(restored.displayName).toBe(record.displayName);
    expect(restored.timezone).toBe(record.timezone);
  });

  it('produces tenant-scoped PK with class name', () => {
    const item = mapper.toDynamo(record);
    expect(item.PK).toBe('tenant-001#WorkspaceMemberRecord#ws-001');
    expect(item.SK).toBe('u-001');
  });

  it('does not contain record_type', () => {
    const item = mapper.toDynamo(record);
    expect(item).not.toHaveProperty('record_type');
  });
});

describe('AvailabilityRecord roundtrip', () => {
  const mapper = new AvailabilityRecordMapper();
  const record = new AvailabilityRecord({
    tenantId: 'tenant-001',
    workspaceId: 'ws-001',
    ownerId: 'u-001',
    availabilityId: 'avail-001',
    recurrence: 'WEEKLY' as const,
    dayOrDate: 'mon',
    startMinute: 540,
    endMinute: 1020,
    timezone: 'America/New_York',
    label: 'Office Hours' as string | null,
    color: '#4CAF50' as string | null,
    status: 'active' as const,
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-02T00:00:00Z',
  });

  it('roundtrips correctly', () => {
    const item = mapper.toDynamo(record);
    const restored = mapper.fromDynamo(item);
    expect(restored.availabilityId).toBe(record.availabilityId);
    expect(restored.recurrence).toBe(record.recurrence);
    expect(restored.startMinute).toBe(record.startMinute);
    expect(restored.endMinute).toBe(record.endMinute);
    expect(restored.label).toBe(record.label);
    expect(restored.timezone).toBe(record.timezone);
  });

  it('produces tenant-scoped PK with class name', () => {
    const item = mapper.toDynamo(record);
    expect(item.PK).toBe('tenant-001#AvailabilityRecord#ws-001');
    expect(item.SK).toBe('u-001#WEEKLY#mon#avail-001');
  });

  it('does not contain record_type', () => {
    const item = mapper.toDynamo(record);
    expect(item).not.toHaveProperty('record_type');
  });
});

describe('UnavailabilityRecord roundtrip', () => {
  const mapper = new UnavailabilityRecordMapper();
  const record = new UnavailabilityRecord({
    tenantId: 'tenant-001',
    workspaceId: 'ws-001',
    ownerId: 'u-001',
    date: '2026-04-20',
    startMinute: 600,
    endMinute: 660,
    slotType: 'meeting',
    title: 'Sprint Planning',
    participantCount: 5,
    acceptedCount: null,
    status: 'active',
  });

  it('roundtrips correctly', () => {
    const item = mapper.toDynamo(record);
    const restored = mapper.fromDynamo(item);
    expect(restored.date).toBe(record.date);
    expect(restored.startMinute).toBe(record.startMinute);
    expect(restored.endMinute).toBe(record.endMinute);
    expect(restored.slotType).toBe(record.slotType);
    expect(restored.title).toBe(record.title);
  });

  it('produces tenant-scoped PK with class name', () => {
    const item = mapper.toDynamo(record);
    expect(item.PK).toBe('tenant-001#UnavailabilityRecord#ws-001#u-001');
    expect(item.SK).toBe('2026-04-20#0600#0660');
  });

  it('does not contain record_type', () => {
    const item = mapper.toDynamo(record);
    expect(item).not.toHaveProperty('record_type');
  });
});

describe('InvitationRecord roundtrip', () => {
  const mapper = new InvitationRecordMapper();
  const record = new InvitationRecord({
    tenantId: 'tenant-001',
    workspaceId: 'ws-001',
    invitationId: 'inv-001',
    code: 'abc123',
    email: 'invited@example.com',
    status: 'active',
    description: null,
    expiresAtUtc: null,
    maxUses: null,
    requiresApproval: false,
    useCount: 0,
    createdBy: 'u-001',
    createdAtUtc: '2026-01-01T00:00:00Z',
    acceptedBy: null,
    acceptedAtUtc: null,
  });

  it('roundtrips correctly', () => {
    const item = mapper.toDynamo(record);
    const restored = mapper.fromDynamo(item);
    expect(restored.invitationId).toBe(record.invitationId);
    expect(restored.code).toBe(record.code);
    expect(restored.email).toBe(record.email);
    expect(restored.status).toBe(record.status);
    expect(restored.requiresApproval).toBe(record.requiresApproval);
    expect(restored.useCount).toBe(record.useCount);
  });

  it('produces tenant-scoped PK with class name', () => {
    const item = mapper.toDynamo(record);
    expect(item.PK).toBe('tenant-001#InvitationRecord#ws-001');
    expect(item.SK).toBe('inv-001');
  });

  it('does not contain record_type', () => {
    const item = mapper.toDynamo(record);
    expect(item).not.toHaveProperty('record_type');
  });
});
