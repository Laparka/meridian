import type { User } from '../../../../types/user.ts';
import type { Subscription } from '../../../../types/subscription.ts';

const BROWSER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

const FREE_ACTIVE: Subscription = { plan: 'free', status: 'active' };

const GENERATED_NAMES = [
  'Liam Chen', 'Olivia Patel', 'Noah Garcia', 'Emma Tanaka', 'Lucas Andersen',
  'Sophia Nguyen', 'Ethan Okafor', 'Ava Petrov', 'Mason Brooks', 'Isabella Cruz',
  'Logan Yamamoto', 'Mia Johansson', 'Alexander Mensah', 'Charlotte Dubois', 'Benjamin Reyes',
  'Amelia Singh', 'Daniel Kowalski', 'Harper Ali', 'Henry Larsson', 'Evelyn Nakamura',
  'Sebastian Torres', 'Abigail Hasan', 'Jack Moreno', 'Emily Volkov', 'Owen Fischer',
  'Scarlett Bhandari', 'Samuel Costa', 'Grace Park', 'William Jansen', 'Chloe Ramirez',
  'Joseph Müller', 'Lily Sharma', 'David Osei', 'Ella Fernandez', 'Carter Ito',
  'Victoria Lindberg', 'Wyatt Hussein', 'Zoey Alvarez', 'Gabriel Takahashi', 'Penelope Bakker',
  'Julian Kaur', 'Layla Sundberg', 'Luke Werner', 'Riley Chandra',
];

const TIMEZONE_POOL = [
  'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London',
  'Europe/Berlin', 'Europe/Paris', 'Asia/Tokyo', 'Asia/Kolkata',
  'Asia/Shanghai', 'Australia/Sydney', 'Pacific/Auckland', 'America/Sao_Paulo',
];

const NAMED_USERS: User[] = [
  {
    id: 'demo-user',
    email: 'alex@demo.meridian.dev',
    displayName: 'Alex Demo',
    timezone: BROWSER_TZ,
    collaborationWindows: [{ startMinute: 510, endMinute: 720 }, { startMinute: 780, endMinute: 990 }],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2025-08-01T10:00:00Z',
    updatedAtUtc: '2025-08-01T10:00:00Z',
  },
  {
    id: 'user-001',
    email: 'jordan@meridian.dev',
    displayName: 'Jordan Rivera',
    timezone: 'America/New_York',
    collaborationWindows: [{ startMinute: 480, endMinute: 750 }, { startMinute: 810, endMinute: 1020 }],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2025-09-01T10:00:00Z',
    updatedAtUtc: '2025-09-01T10:00:00Z',
  },
  {
    id: 'user-002',
    email: 'aisha@meridian.dev',
    displayName: 'Aisha Shah',
    timezone: 'Europe/London',
    collaborationWindows: [{ startMinute: 540, endMinute: 780 }, { startMinute: 840, endMinute: 1080 }],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2025-09-15T14:00:00Z',
    updatedAtUtc: '2025-09-15T14:00:00Z',
  },
  {
    id: 'user-003',
    email: 'elena@meridian.dev',
    displayName: 'Elena Marsh',
    timezone: 'Asia/Tokyo',
    collaborationWindows: [{ startMinute: 600, endMinute: 960 }],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2025-10-02T09:00:00Z',
    updatedAtUtc: '2025-10-02T09:00:00Z',
  },
  {
    id: 'user-004',
    email: 'james@meridian.dev',
    displayName: 'James Kim',
    timezone: 'America/Los_Angeles',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2025-10-20T11:00:00Z',
    updatedAtUtc: '2025-10-20T11:00:00Z',
  },
];

const GENERATED_USERS: User[] = GENERATED_NAMES.map((name, i) => ({
  id: `user-${String(i + 5).padStart(3, '0')}`,
  email: `${name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 12)}@meridian.dev`,
  displayName: name,
  timezone: TIMEZONE_POOL[i % TIMEZONE_POOL.length],
  collaborationWindows: [],
  subscription: FREE_ACTIVE,
  createdAtUtc: new Date(2025, 10, 1 + i).toISOString(),
  updatedAtUtc: new Date(2025, 10, 1 + i).toISOString(),
}));

const PENDING_USERS: User[] = [
  {
    id: 'user-pending-001',
    email: 'sofia@meridian.dev',
    displayName: 'Sofia Martinez',
    timezone: 'America/New_York',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-04-10T08:30:00Z',
    updatedAtUtc: '2026-04-10T08:30:00Z',
  },
  {
    id: 'user-pending-002',
    email: 'daniel.park@meridian.dev',
    displayName: 'Daniel Park',
    timezone: 'America/Los_Angeles',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-04-11T15:45:00Z',
    updatedAtUtc: '2026-04-11T15:45:00Z',
  },
];

const ACME_ONLY_USERS: User[] = [
  {
    id: 'user-acme-001',
    email: 'raj@acme.com',
    displayName: 'Raj Kapoor',
    timezone: 'Asia/Kolkata',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-01-10T09:00:00Z',
    updatedAtUtc: '2026-01-10T09:00:00Z',
  },
  {
    id: 'user-acme-002',
    email: 'fiona@acme.com',
    displayName: 'Fiona Bradley',
    timezone: 'Europe/Dublin',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-01-15T09:00:00Z',
    updatedAtUtc: '2026-01-15T09:00:00Z',
  },
  {
    id: 'user-acme-003',
    email: 'tomas@acme.com',
    displayName: 'Tomas Herrera',
    timezone: 'America/Sao_Paulo',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-02-01T09:00:00Z',
    updatedAtUtc: '2026-02-01T09:00:00Z',
  },
  {
    id: 'user-acme-004',
    email: 'ingrid@acme.com',
    displayName: 'Ingrid Svensson',
    timezone: 'Europe/Stockholm',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-02-10T09:00:00Z',
    updatedAtUtc: '2026-02-10T09:00:00Z',
  },
  {
    id: 'user-acme-005',
    email: 'marcus@acme.com',
    displayName: 'Marcus Obi',
    timezone: 'Africa/Lagos',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-03-01T09:00:00Z',
    updatedAtUtc: '2026-03-01T09:00:00Z',
  },
];

const SIDE_ONLY_USERS: User[] = [
  {
    id: 'user-side-001',
    email: 'kai@example.com',
    displayName: 'Kai Nakamura',
    timezone: 'Pacific/Auckland',
    collaborationWindows: [],
    subscription: FREE_ACTIVE,
    createdAtUtc: '2026-01-05T09:00:00Z',
    updatedAtUtc: '2026-01-05T09:00:00Z',
  },
];

export const SEED_USERS: User[] = [
  ...NAMED_USERS,
  ...GENERATED_USERS,
  ...PENDING_USERS,
  ...ACME_ONLY_USERS,
  ...SIDE_ONLY_USERS,
];

export const DEMO_USER_ID = 'demo-user';
export const CURRENT_USER_ID = 'user-001';
