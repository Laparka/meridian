import type { IRecord } from '../base';
import { AvailabilityRecordId } from './record-id';

export class AvailabilityRecord implements IRecord<AvailabilityRecordId> {
  tenantId: string;
  workspaceId: string;
  ownerId: string;
  recurrence: 'WEEKLY' | 'ONCE';
  dayOrDate: string;
  availabilityId: string;
  startMinute: number;
  endMinute: number;
  timezone: string;
  label: string | null;
  color: string | null;
  status: 'active' | 'deleted';
  createdAtUtc: string;
  updatedAtUtc: string;

  constructor(params: {
    tenantId: string;
    workspaceId: string;
    ownerId: string;
    recurrence: 'WEEKLY' | 'ONCE';
    dayOrDate: string;
    availabilityId: string;
    startMinute: number;
    endMinute: number;
    timezone: string;
    label: string | null;
    color: string | null;
    status: 'active' | 'deleted';
    createdAtUtc: string;
    updatedAtUtc: string;
  }) {
    this.tenantId = params.tenantId;
    this.workspaceId = params.workspaceId;
    this.ownerId = params.ownerId;
    this.recurrence = params.recurrence;
    this.dayOrDate = params.dayOrDate;
    this.availabilityId = params.availabilityId;
    this.startMinute = params.startMinute;
    this.endMinute = params.endMinute;
    this.timezone = params.timezone;
    this.label = params.label;
    this.color = params.color;
    this.status = params.status;
    this.createdAtUtc = params.createdAtUtc;
    this.updatedAtUtc = params.updatedAtUtc;
  }

  getRecordId(): AvailabilityRecordId {
    return new AvailabilityRecordId({
      tenantId: this.tenantId,
      workspaceId: this.workspaceId,
      ownerId: this.ownerId,
      recurrence: this.recurrence,
      dayOrDate: this.dayOrDate,
      availabilityId: this.availabilityId,
    });
  }
}
