/**
 * First `max` items of a list, for avatar-stack style UI that shows a limited
 * number of items directly and collapses the rest into a "+N" badge.
 * Pairs with {@link countRemaining}.
 */
export function takeVisible<T>(items: T[], max: number): T[] {
  return items.slice(0, max);
}

/** Count of items beyond `max`, for the "+N" badge that pairs with {@link takeVisible}. */
export function countRemaining<T>(items: T[], max: number): number {
  return Math.max(0, items.length - max);
}
