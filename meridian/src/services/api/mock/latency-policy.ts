/**
 * Latency profile used by the SimulatedNetworkProxy to mimic real-world
 * network timing on top of otherwise-instant mock/local APIs.
 *
 * This is the single source of truth for simulated latency. Mock APIs no
 * longer embed `delay(...)` calls; they return synchronously and a decorator
 * applies this policy transparently.
 */
export interface LatencyPolicy {
  /** Fixed latency (ms) applied to read-shaped methods (get*). */
  readMs: number;
  /** Inclusive [min, max] range (ms) jittered for mutation-shaped methods. */
  mutationRangeMs: [number, number];
  /**
   * When true, a pending simulated delay aborts with `AbortError` if the
   * caller-provided `AbortSignal` fires. Required for SaveGuard cancellation
   * to work end-to-end in mock mode.
   */
  honorAbortSignal: boolean;
}

/** Instant profile - used for Local mode and for tests. */
export const NO_LATENCY: LatencyPolicy = {
  readMs: 0,
  mutationRangeMs: [0, 0],
  honorAbortSignal: true,
};

const PROFILES = {
  off: NO_LATENCY,
  fast: {
    readMs: 60,
    mutationRangeMs: [80, 200],
    honorAbortSignal: true,
  },
  realistic: {
    readMs: 200,
    mutationRangeMs: [300, 1200],
    honorAbortSignal: true,
  },
  slow: {
    readMs: 600,
    mutationRangeMs: [900, 2500],
    honorAbortSignal: true,
  },
} as const satisfies Record<string, LatencyPolicy>;

export type LatencyProfileName = keyof typeof PROFILES;

/**
 * Resolves the active latency policy for mock-mode APIs.
 *
 * Reads `VITE_MOCK_LATENCY` which may be one of `off` | `fast` | `realistic`
 * | `slow`. Unknown values fall back to `realistic`, which matches the
 * latencies the codebase shipped with before this decorator existed.
 */
export function resolveLatencyPolicy(): LatencyPolicy {
  const raw = import.meta.env.VITE_MOCK_LATENCY as string | undefined;
  if (raw && raw in PROFILES) {
    return PROFILES[raw as LatencyProfileName];
  }
  return PROFILES.realistic;
}
