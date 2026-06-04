export const LOCAL_SCHEMA_VERSION = 1;

export const STORAGE_KEYS = {
  AUTH_TOKEN: 'meridian:auth-token',
  API_MODE: 'meridian:api-mode',
  USER_PROFILE: 'meridian:user-profile',
  PARTICIPANT_SELECTION: 'meridian:participant-selection',
  SLOT_DEFAULTS: 'meridian:slot-defaults',
  LOCAL_USER_ID: 'meridian:auth:user-id',
  LOCAL_LRU: 'meridian:local:lru',
} as const;

export const LOCAL_KEYS = {
  schema: (userId: string) => `meridian:local:${userId}:schema-version`,
  userPrefix: (userId: string) => `meridian:local:${userId}:`,
  lastWorkspace: (userId: string) => `meridian:local:${userId}:last-workspace`,
} as const;
