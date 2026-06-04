export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];
export const DAYS_MUTABLE: Day[] = [...DAYS];

export type AvailabilityType = 'author' | 'other';
export type Recurrence = 'weekly' | 'once';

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

export interface MemberRange {
  id: string;
  start: number;
  end: number;
}

export interface HeatCell {
  day: Day;
  startMinute: number;
  endMinute: number;
  count: number;
  memberIds: string[];
  memberRanges: MemberRange[];
}

export interface PreferredSlot {
  id: string;
  slot: TimeSlot;
  overlapCount: number;
  matchPercent: number;
}

export interface AvailabilityPatch {
  slot?: TimeSlot;
  label?: string;
  color?: string;
  recurrence?: Recurrence;
  date?: string;
}

export interface MinuteRange {
  startMinute: number;
  endMinute: number;
}

export type UnavailableSlotType = 'meeting' | 'deleted-occurrence';

export interface UnavailableSlot extends MinuteRange {
  slotType: UnavailableSlotType;
  date: string;        // ISO date "2026-04-14"
  title?: string;
  participantCount?: number;
  acceptedCount?: number;
  workspaceId?: string;
  ownerId?: string;
}

export type AuthorConflictTier = 'free' | 'conflict' | 'partial';

export interface TeamTimeSlot {
  id: string;
  slot: TimeSlot;
  availableCount: number;
  totalRequested: number;
  matchPercent: number;
  authorConflict: AuthorConflictTier;
  authorConflictLabel?: string;
  memberIds: string[];
}
