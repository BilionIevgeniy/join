import { WritableSignal } from '@angular/core';

/** How many operations are running per loading signal. */
const running = new WeakMap<WritableSignal<boolean>, number>();

/**
 * Keeps a loading signal `true` while an async operation runs, also when it throws. Several
 * operations can share one signal: it turns `false` with the last of them, so a slow save that
 * ends during a new load does not show a half-loaded page.
 *
 * @param loading - Signal that is `true` while at least one operation runs.
 * @param operation - The async work to run while `loading` is `true`.
 */
export async function withLoading<T>(
  loading: WritableSignal<boolean>,
  operation: () => Promise<T>,
): Promise<T> {
  running.set(loading, (running.get(loading) ?? 0) + 1);
  loading.set(true);
  try {
    return await operation();
  } finally {
    const left = (running.get(loading) ?? 1) - 1;
    running.set(loading, left);
    if (left === 0) loading.set(false);
  }
}
