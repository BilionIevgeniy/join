import { WritableSignal } from '@angular/core';

/**
 * Runs an async operation while toggling a loading signal on and off around it.
 * Guarantees the signal is reset to `false` even if the operation throws.
 *
 * @param loading - Signal flipped to `true` before the operation and back to `false` after.
 * @param operation - The async work to run while `loading` is `true`.
 */
export async function withLoading<T>(
  loading: WritableSignal<boolean>,
  operation: () => Promise<T>,
): Promise<T> {
  loading.set(true);
  try {
    return await operation();
  } finally {
    loading.set(false);
  }
}
