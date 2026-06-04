export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type AvailabilityType = 'author' | 'other';
export type Recurrence = 'weekly' | 'once';
export type UnavailableSlotType = 'meeting' | 'deleted-occurrence';

export interface TimeSlot {
  day: Day;
  startMinute: number;
  endMinute: number;
  timezone: string;
}

export interface Availability {
  id: string;
  workspaceId: string;
  ownerId: string;
  type: AvailabilityType;
  slot: TimeSlot;
  recurrence: Recurrence;
  date?: string;
  label?: string;
  color?: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface UnavailableSlot {
  slotType: UnavailableSlotType;
  date: string;
  startMinute: number;
  endMinute: number;
  title?: string;
  participantCount?: number;
  acceptedCount?: number;
}

// ── Request types ──

export interface GetAuthorAvailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  weekStart?: string;
}

export interface GetMemberAvailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  ownerId: string;
}

export interface GetAllAvailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  weekStart: string;
}

export interface CreateAvailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  slot: TimeSlot;
  recurrence?: Recurrence;
  date?: string;
  label?: string;
  color?: string;
}

export interface UpdateAvailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  availabilityId: string;
  slot?: TimeSlot;
  recurrence?: Recurrence;
  date?: string;
  label?: string;
  color?: string;
}

export interface DeleteAvailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  availabilityId: string;
}

export interface GetUnavailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  weekStart: string;
}

export interface CreateUnavailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  slot: UnavailableSlot;
}

export interface DeleteUnavailabilityRequest {
  tenantId: string;
  workspaceId: string;
  userId: string;
  slot: UnavailableSlot;
}

// ── Service interface ──

export interface IAvailabilityService {
  getAuthorAvailability(request: GetAuthorAvailabilityRequest): Promise<Availability[]>;
  getMemberAvailability(request: GetMemberAvailabilityRequest): Promise<Availability[]>;
  getAllAvailability(request: GetAllAvailabilityRequest): Promise<Availability[]>;
  createAvailability(request: CreateAvailabilityRequest): Promise<Availability>;
  updateAvailability(request: UpdateAvailabilityRequest): Promise<Availability>;
  deleteAvailability(request: DeleteAvailabilityRequest): Promise<void>;
  getUnavailability(request: GetUnavailabilityRequest): Promise<UnavailableSlot[]>;
  createUnavailability(request: CreateUnavailabilityRequest): Promise<UnavailableSlot>;
  deleteUnavailability(request: DeleteUnavailabilityRequest): Promise<void>;
}
