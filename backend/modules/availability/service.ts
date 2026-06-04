import type {
  IAvailabilityService,
  Availability,
  UnavailableSlot,
  Day,
  Recurrence,
  GetAuthorAvailabilityRequest,
  GetMemberAvailabilityRequest,
  GetAllAvailabilityRequest,
  CreateAvailabilityRequest,
  UpdateAvailabilityRequest,
  DeleteAvailabilityRequest,
  GetUnavailabilityRequest,
  CreateUnavailabilityRequest,
  DeleteUnavailabilityRequest,
} from './types';
import { queryAll, put, del, update, transactWrite, ACTIVE_ONLY_FILTER } from '../../shared/db';
import { NotFoundError, ValidationError } from '../../shared/errors';
import { verifyWorkspaceAccess } from '../../shared/workspace-access';
import { composeKey, exactSortKey } from '../../shared/records/base';
import { mapperRegistry } from '../../shared/records/mapper-registry';
import { AvailabilityRecord } from '../../shared/records/availability/record';
import { AvailabilityRecordId, AvailabilityQueryId } from '../../shared/records/availability/record-id';
import { AvailabilityUpdateBuilder } from '../../shared/records/availability/mapper';
import { UnavailabilityRecord } from '../../shared/records/unavailability/record';
import { UnavailabilityRecordId, UnavailabilityQueryId } from '../../shared/records/unavailability/record-id';

const VALID_DAYS = new Set<string>(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

function tableName(): string {
  return process.env.TABLE_NAME!;
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const DAY_NAMES: Day[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function dayFromDate(isoDate: string): Day {
  return DAY_NAMES[new Date(isoDate + 'T00:00:00Z').getUTCDay()];
}

function resolveDay(record: AvailabilityRecord, recurrence: Recurrence): Day {
  return recurrence === 'weekly'
    ? record.dayOrDate as Day
    : dayFromDate(record.dayOrDate);
}

function toAuthorAvailability(record: AvailabilityRecord): Availability {
  const recurrence = record.recurrence.toLowerCase() as Recurrence;
  return {
    id: record.availabilityId,
    workspaceId: record.workspaceId,
    ownerId: record.ownerId,
    type: 'author',
    slot: {
      day: resolveDay(record, recurrence),
      startMinute: record.startMinute,
      endMinute: record.endMinute,
      timezone: record.timezone,
    },
    recurrence,
    date: recurrence === 'once' ? record.dayOrDate : undefined,
    label: record.label ?? undefined,
    color: record.color ?? undefined,
    createdAtUtc: record.createdAtUtc,
    updatedAtUtc: record.updatedAtUtc,
  };
}

function toPublicAvailability(record: AvailabilityRecord): Availability {
  const recurrence = record.recurrence.toLowerCase() as Recurrence;
  return {
    id: record.availabilityId,
    workspaceId: record.workspaceId,
    ownerId: record.ownerId,
    type: 'other',
    slot: {
      day: resolveDay(record, recurrence),
      startMinute: record.startMinute,
      endMinute: record.endMinute,
      timezone: record.timezone,
    },
    recurrence,
    date: recurrence === 'once' ? record.dayOrDate : undefined,
    createdAtUtc: record.createdAtUtc,
    updatedAtUtc: record.updatedAtUtc,
  };
}

function toUnavailableSlot(record: UnavailabilityRecord): UnavailableSlot {
  return {
    slotType: record.slotType,
    date: record.date,
    startMinute: record.startMinute,
    endMinute: record.endMinute,
    title: record.title ?? undefined,
    participantCount: record.participantCount ?? undefined,
    acceptedCount: record.acceptedCount ?? undefined,
  };
}

export function resolveAvailabilityService(): IAvailabilityService {
  return {
    async getAuthorAvailability(request: GetAuthorAvailabilityRequest): Promise<Availability[]> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const weeklyQuery = AvailabilityQueryId.weekly(request.tenantId, request.workspaceId, request.userId);

      if (!request.weekStart) {
        const weekly = await queryAll<AvailabilityRecord>(weeklyQuery, ACTIVE_ONLY_FILTER);
        return weekly.map(toAuthorAvailability);
      }

      const weekEnd = addDays(request.weekStart, 6);
      const onceQuery = AvailabilityQueryId.onceRange(
        request.tenantId, request.workspaceId, request.userId,
        request.weekStart, weekEnd,
      );

      const [weekly, once] = await Promise.all([
        queryAll<AvailabilityRecord>(weeklyQuery, ACTIVE_ONLY_FILTER),
        queryAll<AvailabilityRecord>(onceQuery, ACTIVE_ONLY_FILTER),
      ]);

      return [...weekly, ...once].map(toAuthorAvailability);
    },

    async getMemberAvailability(request: GetMemberAvailabilityRequest): Promise<Availability[]> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const records = await queryAll<AvailabilityRecord>(
        AvailabilityQueryId.byOwner(request.tenantId, request.workspaceId, request.ownerId),
        ACTIVE_ONLY_FILTER,
      );

      return records.map((r) =>
        r.ownerId === request.userId ? toAuthorAvailability(r) : toPublicAvailability(r),
      );
    },

    async getAllAvailability(request: GetAllAvailabilityRequest): Promise<Availability[]> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const weekEnd = addDays(request.weekStart, 6);

      const weeklyQuery = AvailabilityQueryId.all(request.tenantId, request.workspaceId);
      const allWeekly = await queryAll<AvailabilityRecord>(weeklyQuery, ACTIVE_ONLY_FILTER);
      const weekly = allWeekly.filter((r) => r.recurrence === 'WEEKLY');
      const once = allWeekly.filter(
        (r) => r.recurrence === 'ONCE' && r.dayOrDate >= request.weekStart && r.dayOrDate <= weekEnd,
      );

      return [...weekly, ...once].map((r) =>
        r.ownerId === request.userId ? toAuthorAvailability(r) : toPublicAvailability(r),
      );
    },

    async createAvailability(request: CreateAvailabilityRequest): Promise<Availability> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const recurrence = request.recurrence ?? 'weekly';
      let dayOrDate: string;

      if (recurrence === 'weekly') {
        dayOrDate = request.slot.day;
        if (!VALID_DAYS.has(dayOrDate)) {
          throw new ValidationError(`Invalid day: ${dayOrDate}`);
        }
      } else {
        if (!request.date) {
          throw new ValidationError('date is required for once-occurrence availability');
        }
        dayOrDate = request.date;
      }

      const now = new Date().toISOString();
      const availabilityId = crypto.randomUUID();

      const record = new AvailabilityRecord({
        tenantId: request.tenantId,
        workspaceId: request.workspaceId,
        ownerId: request.userId,
        recurrence: recurrence.toUpperCase() as 'WEEKLY' | 'ONCE',
        dayOrDate,
        availabilityId,
        startMinute: request.slot.startMinute,
        endMinute: request.slot.endMinute,
        timezone: request.slot.timezone,
        label: request.label ?? null,
        color: request.color ?? null,
        status: 'active',
        createdAtUtc: now,
        updatedAtUtc: now,
      });

      await put(record, { conditionExpression: 'attribute_not_exists(PK)' });
      return toAuthorAvailability(record);
    },

    async updateAvailability(request: UpdateAvailabilityRequest): Promise<Availability> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const existing = await queryAll<AvailabilityRecord>(
        AvailabilityQueryId.byOwner(request.tenantId, request.workspaceId, request.userId),
        ACTIVE_ONLY_FILTER,
      );
      const current = existing.find((r) => r.availabilityId === request.availabilityId);
      if (!current) {
        throw new NotFoundError(`Availability ${request.availabilityId} not found`);
      }

      const now = new Date().toISOString();
      const newRecurrence = request.recurrence
        ? request.recurrence.toUpperCase() as 'WEEKLY' | 'ONCE'
        : current.recurrence;

      let newDayOrDate: string;
      if (newRecurrence === 'WEEKLY') {
        newDayOrDate = request.slot?.day ?? current.dayOrDate;
        if (!VALID_DAYS.has(newDayOrDate)) {
          throw new ValidationError(`Invalid day: ${newDayOrDate}`);
        }
      } else {
        newDayOrDate = request.date ?? current.dayOrDate;
      }

      const skChanged =
        newRecurrence !== current.recurrence ||
        newDayOrDate !== current.dayOrDate;

      if (skChanged) {
        const updatedRecord = new AvailabilityRecord({
          tenantId: current.tenantId,
          workspaceId: current.workspaceId,
          ownerId: current.ownerId,
          recurrence: newRecurrence,
          dayOrDate: newDayOrDate,
          availabilityId: current.availabilityId,
          startMinute: request.slot?.startMinute ?? current.startMinute,
          endMinute: request.slot?.endMinute ?? current.endMinute,
          timezone: request.slot?.timezone ?? current.timezone,
          label: request.label !== undefined ? (request.label || null) : current.label,
          color: request.color !== undefined ? (request.color || null) : current.color,
          status: 'active',
          createdAtUtc: current.createdAtUtc,
          updatedAtUtc: now,
        });

        const table = tableName();
        const oldId = current.getRecordId();
        const mapper = mapperRegistry.resolve(oldId.getRecordTypeId());
        const newItem = (mapper as { toDynamo(r: AvailabilityRecord): Record<string, unknown> }).toDynamo(updatedRecord);

        await transactWrite([
          {
            Delete: {
              TableName: table,
              Key: {
                PK: composeKey(oldId.getPartitionKeys()),
                SK: exactSortKey(oldId),
              },
            },
          },
          {
            Put: {
              TableName: table,
              Item: newItem,
            },
          },
        ]);

        return toAuthorAvailability(updatedRecord);
      }

      const builder = new AvailabilityUpdateBuilder().updatedAtUtc(now);
      if (request.slot) {
        builder.startMinute(request.slot.startMinute);
        builder.endMinute(request.slot.endMinute);
        builder.timezone(request.slot.timezone);
      }
      if (request.label !== undefined) builder.label(request.label || null);
      if (request.color !== undefined) builder.color(request.color || null);

      await update(current.getRecordId(), builder.build(), { conditionExpression: 'attribute_exists(PK)' });

      const updated = new AvailabilityRecord({
        ...current,
        startMinute: request.slot?.startMinute ?? current.startMinute,
        endMinute: request.slot?.endMinute ?? current.endMinute,
        timezone: request.slot?.timezone ?? current.timezone,
        label: request.label !== undefined ? (request.label || null) : current.label,
        color: request.color !== undefined ? (request.color || null) : current.color,
        updatedAtUtc: now,
      });

      return toAuthorAvailability(updated);
    },

    async deleteAvailability(request: DeleteAvailabilityRequest): Promise<void> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const existing = await queryAll<AvailabilityRecord>(
        AvailabilityQueryId.byOwner(request.tenantId, request.workspaceId, request.userId),
        ACTIVE_ONLY_FILTER,
      );
      const current = existing.find((r) => r.availabilityId === request.availabilityId);
      if (!current) {
        throw new NotFoundError(`Availability ${request.availabilityId} not found`);
      }

      await del(current.getRecordId());
    },

    async getUnavailability(request: GetUnavailabilityRequest): Promise<UnavailableSlot[]> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const weekEnd = addDays(request.weekStart, 6);
      const records = await queryAll<UnavailabilityRecord>(
        new UnavailabilityQueryId(
          request.tenantId, request.workspaceId, request.userId,
          request.weekStart, weekEnd,
        ),
        ACTIVE_ONLY_FILTER,
      );

      return records.map(toUnavailableSlot);
    },

    async createUnavailability(request: CreateUnavailabilityRequest): Promise<UnavailableSlot> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const record = new UnavailabilityRecord({
        tenantId: request.tenantId,
        workspaceId: request.workspaceId,
        ownerId: request.userId,
        date: request.slot.date,
        startMinute: request.slot.startMinute,
        endMinute: request.slot.endMinute,
        slotType: request.slot.slotType,
        title: request.slot.title ?? null,
        participantCount: request.slot.participantCount ?? null,
        acceptedCount: request.slot.acceptedCount ?? null,
        status: 'active',
      });

      await put(record, { conditionExpression: 'attribute_not_exists(PK)' });
      return toUnavailableSlot(record);
    },

    async deleteUnavailability(request: DeleteUnavailabilityRequest): Promise<void> {
      await verifyWorkspaceAccess(request.tenantId, request.workspaceId, request.userId);

      const recordId = new UnavailabilityRecordId({
        tenantId: request.tenantId,
        workspaceId: request.workspaceId,
        ownerId: request.userId,
        date: request.slot.date,
        startMinute: request.slot.startMinute,
        endMinute: request.slot.endMinute,
      });

      await del(recordId);
    },
  };
}
