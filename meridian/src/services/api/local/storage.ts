import { STORAGE_KEYS, LOCAL_KEYS, LOCAL_SCHEMA_VERSION } from '../../../lib/storage-keys.ts';

const MAX_PARTITIONS = 5;

const checkedUsers = new Set<string>();

interface LruEntry {
  userId: string;
  lastAccessed: number;
}

function readLru(): LruEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_LRU);
    if (!raw) return [];
    return JSON.parse(raw) as LruEntry[];
  } catch {
    return [];
  }
}

function writeLru(entries: LruEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.LOCAL_LRU, JSON.stringify(entries));
  } catch { /* quota */ }
}

function touchPartition(userId: string): void {
  const lru = readLru().filter((e) => e.userId !== userId);
  lru.unshift({ userId, lastAccessed: Date.now() });

  while (lru.length > MAX_PARTITIONS) {
    const evicted = lru.pop();
    if (evicted) clearUserData(evicted.userId);
  }

  writeLru(lru);
}

export function ensureSchemaVersion(userId: string): void {
  if (checkedUsers.has(userId)) return;
  checkedUsers.add(userId);

  const schemaKey = LOCAL_KEYS.schema(userId);
  const stored = localStorage.getItem(schemaKey);

  if (stored !== String(LOCAL_SCHEMA_VERSION)) {
    clearUserData(userId);
    localStorage.setItem(schemaKey, String(LOCAL_SCHEMA_VERSION));
  }

  touchPartition(userId);
}

export function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJSON<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* quota exceeded — silent */ }
}

export function clearUserData(userId: string): void {
  const prefix = LOCAL_KEYS.userPrefix(userId);
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith(prefix)) localStorage.removeItem(k);
  }
}

export function clearAllLocalData(): void {
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith('meridian:local:')) localStorage.removeItem(k);
  }
  checkedUsers.clear();
}
