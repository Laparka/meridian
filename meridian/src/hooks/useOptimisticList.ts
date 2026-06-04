import { useCallback, useRef } from 'react';

/**
 * Provides optimistic mutation helpers for a list managed via React state.
 *
 * Uses a snapshot stack so that concurrent in-flight mutations each capture
 * the correct rollback point — a single ref would be overwritten by the
 * second mutation before the first settles.
 *
 * Usage:
 *   const { withOptimistic } = useOptimisticList(items, setItems);
 *   await withOptimistic(
 *     (prev) => [...prev, newItem],     // optimistic update
 *     () => api.create(newItem),        // async operation
 *     (err) => toast.error(err.message),// on failure
 *   );
 */
export function useOptimisticList<T>(
  items: T[],
  setItems: React.Dispatch<React.SetStateAction<T[]>>,
) {
  const snapshotStack = useRef<T[][]>([]);

  const withOptimistic = useCallback(
    async (
      optimisticUpdate: (prev: T[]) => T[],
      asyncOp: () => Promise<void>,
      onError?: (err: Error) => void,
    ) => {
      snapshotStack.current.push(items);
      setItems(optimisticUpdate);
      try {
        await asyncOp();
        snapshotStack.current.pop();
      } catch (err) {
        const snapshot = snapshotStack.current.pop();
        if (snapshot) setItems(snapshot);
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    },
    [items, setItems],
  );

  return { withOptimistic };
}
