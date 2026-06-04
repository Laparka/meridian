import { useWorkspaceContext } from '../context/WorkspaceContext.tsx';
import type { ICalendarApi } from '../services/api/calendar/types.ts';

export function useCalendarApi(): ICalendarApi {
  return useWorkspaceContext().calendarApi;
}
