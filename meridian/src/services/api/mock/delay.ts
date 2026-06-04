/** Returns a promise that resolves with `value` after `ms` milliseconds. */
export function delay<T>(value: T, ms: number): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

/** Returns a random integer between `min` and `max` (inclusive). */
export function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Like `delay`, but waits a random duration between `minMs` and `maxMs`.
 * Useful for simulating realistic network jitter in mock APIs.
 */
export function jitteredDelay<T>(value: T, minMs: number, maxMs: number): Promise<T> {
  return delay(value, randomBetween(minMs, maxMs));
}
