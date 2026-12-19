/**
 * The versions of each task that this user's own quick writes (move, subtask toggle) made. The
 * database raises the version with every change, so without this a user who ticks a subtask and
 * then saves the edit form would be in conflict with themselves.
 */
export class OwnVersions {
  private saved = new Map<string, Set<number>>();
  private pending = new Map<string, Set<Promise<unknown>>>();

  /**
   * Remembers the version a quick write answers with; a failed one made none.
   * @returns That version.
   */
  async track(taskId: string, write: Promise<number>): Promise<number> {
    const pending = entryOf(this.pending, taskId);
    pending.add(write);
    try {
      const version = await write;
      entryOf(this.saved, taskId).add(version);
      return version;
    } finally {
      pending.delete(write);
    }
  }

  /** Resolves once every quick write of the task that is on its way has answered. */
  async settled(taskId: string): Promise<void> {
    await Promise.allSettled(this.pending.get(taskId) ?? []);
  }

  /**
   * The version a task has if nobody else has changed it since `version`. It stops at the first
   * version this user did not make: saving with it is refused, which is right, as the user has
   * never seen that change. The order in which the writes answered does not matter.
   */
  latestFrom(taskId: string, version: number): number {
    const own = this.saved.get(taskId);
    let latest = version;
    while (own?.has(latest + 1)) latest++;
    return latest;
  }
}

function entryOf<T>(sets: Map<string, Set<T>>, key: string): Set<T> {
  const entry = sets.get(key) ?? new Set<T>();
  sets.set(key, entry);
  return entry;
}
