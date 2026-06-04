import type { IRecord } from '../base';
import { UnavailabilityRecordId } from './record-id';

export class UnavailabilityRecord implements IRecord<UnavailabilityRecordId> {
  tenantId: string;
  workspaceId: string;
  ownerId: string;
  date: string;
  startMinute: number;
  endMinute: number;
  slotType: 'meeting' | 'deleted-occurrence';
  title: string | null;
  participantCount: number | null;
  acceptedCount: number | null;
  status: 'active' | 'deleted';

  constructor(params: {
    tenantId: string;
    workspaceId: string;
    ownerId: string;
    date: string;
    startMinute: number;
    endMinute: number;
    slotType: 'meeting' | 'deleted-occurrence';
    title: string | null;
    participantCount: number | null;
    acceptedCount: number | null;
    status: 'active' | 'deleted';
  }) {
    this.tenantId = params.tenantId;
    this.workspaceId = params.workspaceId;
    this.ownerId = params.ownerId;
    this.date = params.date;
    this.startMinute = params.startMinute;
    this.endMinute = params.endMinute;
    this.slotType = params.slotType;
    this.title = params.title;
    this.participantCount = params.participantCount;
    this.acceptedCount = params.acceptedCount;
    this.status = params.status;
  }

  getRecordId(): UnavailabilityRecordId {
    return new UnavailabilityRecordId({
      tenantId: this.tenantId,
      workspaceId: this.workspaceId,
      ownerId: this.ownerId,
      date: this.date,
      startMinute: this.startMinute,
      endMinute: this.endMinute,
    });
  }
}
