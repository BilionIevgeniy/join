/**
 * Converts a list of items into a lookup map keyed by id, skipping items without one.
 * Shared by services (ContactService, TaskService) that keep their local state as a
 * `Record<string, T>` map instead of an array, for O(1) lookups by id.
 */
export function toMapById<T extends { id?: string }>(items: T[]): Record<string, T> {
  const map: Record<string, T> = {};
  items.forEach((item) => {
    if (item.id) map[item.id] = item;
  });
  return map;
}
