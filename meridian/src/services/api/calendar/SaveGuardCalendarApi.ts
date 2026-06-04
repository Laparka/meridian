import type { Availability, UnavailableSlot } from '../../../types/calendar.ts';
import type { ICalendarApi, CreateAvailabilityRequest, UpdateAvailabilityRequest } from './types.ts';

const DEBOUNCE_MS = 400;
const RECONCILE_DELAY_MS = 1000;

/**
 * Transparent decorator around any ICalendarApi that guards against race
 * conditions caused by rapid mutations (move-release-move-release).
 *
 * - updateAvailability: debounced per slot ID (400ms trailing), aborts
 *   superseded in-flight requests via AbortController
 * - createAvailability / deleteAvailability: guards polls (no debounce)
 * - onAvailabilityChanged: suppresses poll delivery while mutations are
 *   in-flight; triggers a single reconciliation fetch 1s after the last settles
 */
class SaveGuardCalendarApi implements ICalendarApi {
  private readonly inner: ICalendarApi;
  private readonly debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly abortControllers = new Map<string, AbortController>();
  private mutationCount = 0;
  private pollCallback: ((a: Availability[]) => void) | null = null;
  private lastWeekStart: string | null = null;
  private reconcileTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(inner: ICalendarApi) {
    this.inner = inner;
  }

  // ── Read-through delegation ──────────────────────────────────────────

  getWorkspaceAvailability(weekStart: string): Promise<Availability[]> {
    this.lastWeekStart = weekStart;
    return this.inner.getWorkspaceAvailability(weekStart);
  }

  getAuthorAvailability(weekStart?: string): Promise<Availability[]> {
    return this.inner.getAuthorAvailability(weekStart);
  }

  getUnavailability(weekStart: string): Promise<UnavailableSlot[]> {
    return this.inner.getUnavailability(weekStart);
  }

  // ── Mutation-guarded delegation (no debounce) ────────────────────────

  async createAvailability(request: CreateAvailabilityRequest): Promise<Availability> {
    this.mutationCount++;
    try {
      return await this.inner.createAvailability(request);
    } finally {
      this.mutationCount--;
      this.reconcileIfIdle();
    }
  }

  async deleteAvailability(id: string): Promise<void> {
    this.cancelPendingUpdate(id);
    this.mutationCount++;
    try {
      await this.inner.deleteAvailability(id);
    } finally {
      this.mutationCount--;
      this.reconcileIfIdle();
    }
  }

  async createUnavailability(slot: UnavailableSlot): Promise<UnavailableSlot> {
    this.mutationCount++;
    try {
      return await this.inner.createUnavailability(slot);
    } finally {
      this.mutationCount--;
      this.reconcileIfIdle();
    }
  }

  async deleteUnavailability(slot: UnavailableSlot): Promise<void> {
    this.mutationCount++;
    try {
      await this.inner.deleteUnavailability(slot);
    } finally {
      this.mutationCount--;
      this.reconcileIfIdle();
    }
  }

  // ── Debounced + cancel-on-supersede ──────────────────────────────────

  updateAvailability(request: UpdateAvailabilityRequest, signal?: AbortSignal): Promise<Availability> {
    const { id } = request;

    this.cancelPendingUpdate(id);

    return new Promise<Availability>((resolve, reject) => {
      const onExternalAbort = () => {
        this.cancelPendingUpdate(id);
        reject(new DOMException('Update aborted by caller', 'AbortError'));
      };

      if (signal?.aborted) {
        onExternalAbort();
        return;
      }

      signal?.addEventListener('abort', onExternalAbort, { once: true });

      this.debounceTimers.set(
        id,
        setTimeout(() => {
          this.debounceTimers.delete(id);
          signal?.removeEventListener('abort', onExternalAbort);
          this.fireUpdate(request).then(resolve, reject);
        }, DEBOUNCE_MS),
      );
    });
  }

  // ── Poll suppression ─────────────────────────────────────────────────

  onAvailabilityChanged(callback: (availability: Availability[]) => void): () => void {
    this.pollCallback = callback;

    const unsub = this.inner.onAvailabilityChanged((data) => {
      if (this.mutationCount === 0 && this.debounceTimers.size === 0) {
        callback(data);
      }
    });

    return () => {
      this.pollCallback = null;
      if (this.reconcileTimer) {
        clearTimeout(this.reconcileTimer);
        this.reconcileTimer = null;
      }
      unsub();
    };
  }

  // ── Internals ────────────────────────────────────────────────────────

  private cancelPendingUpdate(id: string): void {
    const timer = this.debounceTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.debounceTimers.delete(id);
    }

    const controller = this.abortControllers.get(id);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(id);
    }
  }

  private async fireUpdate(request: UpdateAvailabilityRequest): Promise<Availability> {
    const { id } = request;
    const controller = new AbortController();
    this.abortControllers.set(id, controller);
    this.mutationCount++;

    try {
      const result = await this.inner.updateAvailability(request, controller.signal);
      return result;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return new Promise<Availability>(() => {});
      }
      throw err;
    } finally {
      if (this.abortControllers.get(id) === controller) {
        this.abortControllers.delete(id);
      }
      this.mutationCount--;
      this.reconcileIfIdle();
    }
  }

  private reconcileIfIdle(): void {
    if (this.mutationCount > 0 || this.debounceTimers.size > 0) return;
    if (!this.pollCallback) return;

    if (this.reconcileTimer) {
      clearTimeout(this.reconcileTimer);
    }

    const cb = this.pollCallback;
    const weekStart = this.lastWeekStart;

    this.reconcileTimer = setTimeout(() => {
      this.reconcileTimer = null;
      if (!weekStart) return;
      this.inner.getWorkspaceAvailability(weekStart).then(cb).catch(() => {});
    }, RECONCILE_DELAY_MS);
  }
}

export function createSaveGuardCalendarApi(inner: ICalendarApi): ICalendarApi {
  return new SaveGuardCalendarApi(inner);
}
