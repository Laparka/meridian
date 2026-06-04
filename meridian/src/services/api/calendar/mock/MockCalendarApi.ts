import type { Availability, UnavailableSlot } from '../../../../types/calendar.ts';
import type { ICalendarApi, CreateAvailabilityRequest, UpdateAvailabilityRequest } from '../types.ts';
import {
  getAvailabilityByWorkspace, getAvailabilityById,
  putAvailability, deleteAvailability as storeDeleteAvailability,
  getUnavailabilityByOwner, putUnavailability, deleteUnavailability as storeDeleteUnavailability,
  getMembership,
} from '../../mock/mock-store.ts';
import { validateSlot } from '../../../../lib/slot-math.ts';
import { ApiError } from '../../http.ts';

type AvailabilityListener = (availability: Availability[]) => void;

class MockCalendarApi implements ICalendarApi {
  private readonly workspaceId: string;
  private readonly currentUserId: string;
  private readonly listeners: Set<AvailabilityListener> = new Set();

  constructor(workspaceId: string, currentUserId: string) {
    this.workspaceId = workspaceId;
    this.currentUserId = currentUserId;
  }

  private tagEntries(entries: Availability[]): Availability[] {
    return entries.map((a) =>
      a.ownerId === this.currentUserId
        ? { ...a, type: 'author' as const }
        : { ...a, type: 'other' as const, label: undefined, color: undefined },
    );
  }

  private notifyListeners(): void {
    const all = this.tagEntries(getAvailabilityByWorkspace(this.workspaceId));
    for (const cb of this.listeners) cb(all);
  }

  async getWorkspaceAvailability(_weekStart: string): Promise<Availability[]> {
    return this.tagEntries(getAvailabilityByWorkspace(this.workspaceId));
  }

  async getAuthorAvailability(_weekStart?: string): Promise<Availability[]> {
    const all = await this.getWorkspaceAvailability('');
    return all.filter((a) => a.type === 'author');
  }

  async createAvailability(request: CreateAvailabilityRequest): Promise<Availability> {
    validateSlot(request.slot);
    const m = getMembership(this.workspaceId, this.currentUserId);
    if (!m) throw new ApiError(404, 'Not Found', { message: 'Current user not found in workspace' });

    const now = new Date().toISOString();
    const availability: Availability = {
      id: crypto.randomUUID(),
      workspaceId: this.workspaceId,
      ownerId: this.currentUserId,
      type: 'author',
      recurrence: request.recurrence ?? 'weekly',
      date: request.date,
      slot: { ...request.slot },
      label: request.label,
      color: request.color,
      createdAtUtc: now,
      updatedAtUtc: now,
    };

    putAvailability(availability);
    this.notifyListeners();
    return { ...availability };
  }

  async updateAvailability(request: UpdateAvailabilityRequest, _signal?: AbortSignal): Promise<Availability> {
    if (request.slot) validateSlot(request.slot);

    const existing = getAvailabilityById(request.id);
    if (!existing) throw new ApiError(404, 'Not Found', { message: `Availability "${request.id}" not found` });

    const updated: Availability = {
      ...existing,
      slot: request.slot ? { ...request.slot } : existing.slot,
      label: request.label !== undefined ? request.label : existing.label,
      color: request.color !== undefined ? request.color : existing.color,
      recurrence: request.recurrence !== undefined ? request.recurrence : existing.recurrence,
      date: request.recurrence === 'weekly' ? undefined : (request.date !== undefined ? request.date : existing.date),
      updatedAtUtc: new Date().toISOString(),
    };

    putAvailability(updated);
    this.notifyListeners();
    return { ...updated };
  }

  async deleteAvailability(id: string): Promise<void> {
    const existing = getAvailabilityById(id);
    if (!existing) throw new ApiError(404, 'Not Found', { message: `Availability "${id}" not found` });
    storeDeleteAvailability(id);
    this.notifyListeners();
  }

  async getUnavailability(weekStart: string): Promise<UnavailableSlot[]> {
    const slots = getUnavailabilityByOwner(this.workspaceId, this.currentUserId);

    const monday = new Date(weekStart + 'T00:00:00');
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    return slots
      .filter((s) => {
        const d = new Date(s.date + 'T00:00:00');
        return d >= monday && d <= sunday;
      })
      .map((s) => ({ ...s }));
  }

  async createUnavailability(slot: UnavailableSlot): Promise<UnavailableSlot> {
    putUnavailability(this.workspaceId, this.currentUserId, slot);
    return { ...slot };
  }

  async deleteUnavailability(slot: UnavailableSlot): Promise<void> {
    storeDeleteUnavailability(this.workspaceId, this.currentUserId, slot);
  }

  onAvailabilityChanged(callback: AvailabilityListener): () => void {
    this.listeners.add(callback);
    return () => { this.listeners.delete(callback); };
  }
}

export function createMockCalendarApi(workspaceId: string, currentUserId: string): ICalendarApi {
  return new MockCalendarApi(workspaceId, currentUserId);
}
