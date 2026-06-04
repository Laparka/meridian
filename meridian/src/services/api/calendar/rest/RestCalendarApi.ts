import type { Availability, UnavailableSlot } from '../../../../types/calendar.ts';
import type { ICalendarApi, CreateAvailabilityRequest, UpdateAvailabilityRequest } from '../types.ts';
import type { HttpClient } from '../../http.ts';

class RestCalendarApi implements ICalendarApi {
  private readonly http: HttpClient;
  private readonly prefix: string;

  constructor(http: HttpClient, workspaceId: string) {
    this.http = http;
    this.prefix = `/api/workspaces/${workspaceId}`;
  }

  getWorkspaceAvailability(weekStart: string): Promise<Availability[]> {
    return this.http.get<Availability[]>(`${this.prefix}/availability`, { weekStart });
  }

  getAuthorAvailability(weekStart?: string): Promise<Availability[]> {
    const params: Record<string, string> = { type: 'author' };
    if (weekStart) params.weekStart = weekStart;
    return this.http.get<Availability[]>(`${this.prefix}/availability`, params);
  }

  createAvailability(request: CreateAvailabilityRequest): Promise<Availability> {
    return this.http.post<Availability>(`${this.prefix}/availability`, request);
  }

  updateAvailability(request: UpdateAvailabilityRequest, signal?: AbortSignal): Promise<Availability> {
    const { id, ...body } = request;
    return this.http.patch<Availability>(`${this.prefix}/availability/${id}`, body, signal);
  }

  async deleteAvailability(id: string): Promise<void> {
    await this.http.delete(`${this.prefix}/availability/${id}`);
  }

  getUnavailability(weekStart: string): Promise<UnavailableSlot[]> {
    return this.http.get<UnavailableSlot[]>(`${this.prefix}/calendar/unavailability`, { weekStart });
  }

  createUnavailability(slot: UnavailableSlot): Promise<UnavailableSlot> {
    return this.http.post<UnavailableSlot>(`${this.prefix}/calendar/unavailability`, slot);
  }

  async deleteUnavailability(slot: UnavailableSlot): Promise<void> {
    await this.http.post(`${this.prefix}/calendar/unavailability/delete`, slot);
  }

  onAvailabilityChanged(callback: (availability: Availability[]) => void): () => void {
    void callback;
    return () => {};
  }
}

export function createRestCalendarApi(http: HttpClient, workspaceId: string): ICalendarApi {
  return new RestCalendarApi(http, workspaceId);
}
