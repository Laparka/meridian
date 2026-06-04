import type { LatencyPolicy } from './latency-policy.ts';
import { randomBetween } from './delay.ts';

/**
 * Transparent decorator that simulates network latency on top of any
 * synchronous-ish mock/local API. Applied inside `SaveGuard` in the resolver
 * chain so mock APIs behave the way real ones do: awaitable, cancellable,
 * and tune-able per environment.
 *
 * Layering:
 *
 *   Consumer -> SaveGuard -> SimulatedNetworkProxy -> RealMockApi
 *
 * Method classification is structural and relies on the existing naming
 * conventions in the codebase:
 *
 *   - `on*`   -> pub/sub; passed through untouched (subscriptions must not
 *                be delayed, their unsubscribe handles must be returned
 *                synchronously).
 *   - `get*`  -> read latency (`policy.readMs`).
 *   - other   -> mutation latency (jittered across `policy.mutationRangeMs`).
 *
 * When a caller passes an `AbortSignal` as one of the arguments (e.g.
 * `SaveGuardCalendarApi` forwarding `controller.signal` into
 * `updateAvailability`), the simulated delay races against the signal and
 * rejects with `AbortError` on abort. This closes the gap where previously
 * a superseded mutation would still resolve after its full jitter even
 * though SaveGuard had already cancelled it.
 */
export function withSimulatedLatency<T extends object>(target: T, policy: LatencyPolicy): T {
  if (policy.readMs === 0 && policy.mutationRangeMs[0] === 0 && policy.mutationRangeMs[1] === 0) {
    return target;
  }

  return new Proxy(target, {
    get(obj, key, receiver) {
      const value = Reflect.get(obj, key, receiver);

      if (typeof value !== 'function') return value;
      if (typeof key !== 'string') return value.bind(obj);
      if (key.startsWith('on')) return value.bind(obj);

      const isRead = key.startsWith('get');

      return async (...args: unknown[]) => {
        const signal = args.find((a): a is AbortSignal => a instanceof AbortSignal);
        const ms = isRead
          ? policy.readMs
          : randomBetween(policy.mutationRangeMs[0], policy.mutationRangeMs[1]);

        await waitOrAbort(ms, policy.honorAbortSignal ? signal : undefined);

        return (value as (...a: unknown[]) => unknown).apply(obj, args);
      };
    },
  }) as T;
}

/**
 * Waits `ms` milliseconds, or rejects with `AbortError` if `signal` fires
 * during the wait. Returns synchronously if `ms <= 0`.
 */
function waitOrAbort(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (ms <= 0) {
    if (signal?.aborted) return Promise.reject(makeAbortError());
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(makeAbortError());
      return;
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(makeAbortError());
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function makeAbortError(): DOMException {
  return new DOMException('Aborted during simulated latency', 'AbortError');
}
