import type { Availability, AvailabilityPatch, Recurrence, TimeSlot, UnavailableSlot } from '../../../types/calendar.ts';

export interface CreateAvailabilityRequest {
  slot: TimeSlot;
  label?: string;
  color?: string;
  recurrence?: Recurrence;
  date?: string;
}

export type UpdateAvailabilityRequest = { id: string } & AvailabilityPatch;

export interface ICalendarApi {
  getWorkspaceAvailability(weekStart: string): Promise<Availability[]>;
  getAuthorAvailability(weekStart?: string): Promise<Availability[]>;
  createAvailability(request: CreateAvailabilityRequest): Promise<Availability>;
  updateAvailability(request: UpdateAvailabilityRequest, signal?: AbortSignal): Promise<Availability>;
  deleteAvailability(id: string): Promise<void>;
  getUnavailability(weekStart: string): Promise<UnavailableSlot[]>;
  createUnavailability(slot: UnavailableSlot): Promise<UnavailableSlot>;
  deleteUnavailability(slot: UnavailableSlot): Promise<void>;
  onAvailabilityChanged(callback: (availability: Availability[]) => void): () => void;
}
