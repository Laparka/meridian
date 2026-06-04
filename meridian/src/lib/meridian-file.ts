import type { TimeSlot, Recurrence, Availability } from '../types/calendar.ts';
import { DAYS } from '../types/calendar.ts';
import type { Workspace } from '../types/workspace.ts';

const EXPORT_VERSION = 1;
const DATE_RANGE_DAYS = 30;
const MAX_MINUTE = 1440;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LABEL_LENGTH = 200;

export interface MeridianAvailabilityEntry {
  slot: TimeSlot;
  recurrence: Recurrence;
  date?: string;
  label?: string;
}

export interface MeridianExport {
  version: number;
  exportedAtUtc: string;
  tenant: { id: string; name: string };
  workspace: { id: string; name: string };
  author: { userId: string; displayName: string; timezone?: string };
  availability: MeridianAvailabilityEntry[];
}

function isWithinDateRange(dateStr: string, referenceDate: Date, rangeDays: number): boolean {
  const d = new Date(dateStr);
  const diff = Math.abs(d.getTime() - referenceDate.getTime());
  return diff <= rangeDays * 24 * 60 * 60 * 1000;
}

function stripAvailability(entries: Availability[], now: Date): MeridianAvailabilityEntry[] {
  return entries
    .filter((e) => {
      if (e.recurrence === 'weekly') return true;
      return e.date != null && isWithinDateRange(e.date, now, DATE_RANGE_DAYS);
    })
    .map((e) => {
      const entry: MeridianAvailabilityEntry = {
        slot: e.slot,
        recurrence: e.recurrence,
      };
      if (e.date != null) entry.date = e.date;
      if (e.label != null) entry.label = e.label;
      return entry;
    });
}

export function buildExport(
  workspace: Workspace,
  tenantName: string,
  userId: string,
  displayName: string,
  availability: Availability[],
  timezone?: string,
): MeridianExport {
  const now = new Date();
  const author: MeridianExport['author'] = { userId, displayName };
  if (timezone) author.timezone = timezone;
  return {
    version: EXPORT_VERSION,
    exportedAtUtc: now.toISOString(),
    tenant: { id: workspace.tenantId, name: tenantName },
    workspace: { id: workspace.id, name: workspace.name },
    author,
    availability: stripAvailability(availability, now),
  };
}

export function downloadMeridianFile(data: MeridianExport, slug: string): void {
  const json = JSON.stringify(data);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const date = new Date().toISOString().slice(0, 10);

  const a = document.createElement('a');
  a.href = url;
  a.download = `meridian-${slug}-${date}.meridian`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function filterImportAvailability(
  entries: MeridianAvailabilityEntry[],
): MeridianAvailabilityEntry[] {
  const now = new Date();
  return entries.filter((e) => {
    if (e.recurrence === 'weekly') return true;
    return e.date != null && isWithinDateRange(e.date, now, DATE_RANGE_DAYS);
  });
}

interface ParseSuccess {
  ok: true;
  data: MeridianExport;
}

interface ParseError {
  ok: false;
  error: string;
}

type ParseResult = ParseSuccess | ParseError;

function isValidDay(v: unknown): boolean {
  return typeof v === 'string' && (DAYS as readonly string[]).includes(v);
}

function isValidMinute(v: unknown): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_MINUTE;
}

function isValidRecurrence(v: unknown): boolean {
  return v === 'weekly' || v === 'once';
}

function isValidIsoDate(v: unknown): boolean {
  return typeof v === 'string' && ISO_DATE_RE.test(v) && !isNaN(new Date(v).getTime());
}

function sanitizeString(v: unknown, maxLen: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  return v.slice(0, maxLen);
}

function sanitizeAvailability(raw: unknown[]): MeridianAvailabilityEntry[] | null {
  const result: MeridianAvailabilityEntry[] = [];

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const e = item as Record<string, unknown>;

    const slot = e.slot;
    if (typeof slot !== 'object' || slot === null) return null;
    const s = slot as Record<string, unknown>;

    if (!isValidDay(s.day) || !isValidMinute(s.startMinute) || !isValidMinute(s.endMinute)) return null;
    if ((s.startMinute as number) >= (s.endMinute as number)) return null;
    if (!isValidRecurrence(e.recurrence)) return null;

    if (e.recurrence === 'once' && (e.date == null || !isValidIsoDate(e.date))) return null;
    if (e.recurrence === 'weekly' && e.date != null) return null;

    const slotTz = typeof s.timezone === 'string' && s.timezone.includes('/') ? s.timezone.slice(0, 100) : undefined;
    const entry: MeridianAvailabilityEntry = {
      slot: {
        day: s.day as TimeSlot['day'],
        startMinute: s.startMinute as number,
        endMinute: s.endMinute as number,
        timezone: slotTz ?? '',
      },
      recurrence: e.recurrence as Recurrence,
    };
    if (e.date != null) entry.date = e.date as string;

    const label = sanitizeString(e.label, MAX_LABEL_LENGTH);
    if (label != null) entry.label = label;

    result.push(entry);
  }

  return result;
}

export function parseMeridianFile(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'File is not valid JSON' };
  }

  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, error: 'Invalid file structure' };
  }

  const obj = raw as Record<string, unknown>;

  if (obj.version !== EXPORT_VERSION) {
    return { ok: false, error: `Unsupported file version: ${obj.version}` };
  }

  if (
    typeof obj.exportedAtUtc !== 'string' ||
    typeof obj.tenant !== 'object' || obj.tenant === null ||
    typeof obj.workspace !== 'object' || obj.workspace === null ||
    typeof obj.author !== 'object' || obj.author === null ||
    !Array.isArray(obj.availability)
  ) {
    return { ok: false, error: 'Missing required fields' };
  }

  const tenant = obj.tenant as Record<string, unknown>;
  const workspace = obj.workspace as Record<string, unknown>;
  const author = obj.author as Record<string, unknown>;

  if (typeof tenant.id !== 'string' || typeof tenant.name !== 'string') {
    return { ok: false, error: 'Invalid tenant data' };
  }
  if (typeof workspace.id !== 'string' || typeof workspace.name !== 'string') {
    return { ok: false, error: 'Invalid workspace data' };
  }
  if (typeof author.userId !== 'string' || typeof author.displayName !== 'string') {
    return { ok: false, error: 'Invalid author data' };
  }

  const availability = sanitizeAvailability(obj.availability);
  if (availability === null) {
    return { ok: false, error: 'Invalid availability data' };
  }

  const authorTz = typeof author.timezone === 'string' ? author.timezone.slice(0, 100) : undefined;

  // Backfill empty slot timezones with author.timezone (for old files without per-slot tz)
  for (const entry of availability) {
    if (!entry.slot.timezone && authorTz) {
      entry.slot.timezone = authorTz;
    }
  }

  return {
    ok: true,
    data: {
      version: EXPORT_VERSION,
      exportedAtUtc: obj.exportedAtUtc as string,
      tenant: { id: tenant.id as string, name: sanitizeString(tenant.name, MAX_LABEL_LENGTH) ?? '' },
      workspace: { id: workspace.id as string, name: sanitizeString(workspace.name, MAX_LABEL_LENGTH) ?? '' },
      author: {
        userId: author.userId as string,
        displayName: sanitizeString(author.displayName, MAX_LABEL_LENGTH) ?? '',
        ...(authorTz ? { timezone: authorTz } : {}),
      },
      availability,
    },
  };
}
