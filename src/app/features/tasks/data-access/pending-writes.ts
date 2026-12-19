import { OwnVersions } from './own-versions';

interface Entry {
  /** What the screen shows while writes are pending: the value of the latest one. */
  shown: unknown;
  /** The newest value the server is known to hold, or else the one before the writes. */
  confirmed: unknown;
  /** The version of the task `confirmed` comes from; 0 when no answer has told it yet. */
  confirmedVersion: number;
  pending: number;
}

/**
 * Quick writes (move, subtask toggle) that are on their way, per task and field.
 * - A failed write cannot roll its field back on its own: a later write may still be pending, or
 *   may already have saved. So the field is settled once, when the last write for it has
 *   answered: it then shows the newest value the server is known to hold.
 * - A load cannot replace the field either: its row may be older than the write. The version of
 *   the task tells which one is newer, in whatever order the answers arrive.
 */
export class PendingWrites {
  readonly versions = new OwnVersions();
  private entries = new Map<string, Entry>();

  /**
   * Registers a write before it is sent.
   * @param before - The field's value on screen before this write.
   * @param value - The value this write sends.
   */
  start(key: string, before: unknown, value: unknown): void {
    const entry = this.entries.get(key) ?? {
      shown: before,
      confirmed: before,
      confirmedVersion: 0,
      pending: 0,
    };
    if (entry.pending === 0) entry.confirmed = before;
    entry.shown = value;
    entry.pending++;
    this.entries.set(key, entry);
  }

  /**
   * Records the answer of a write.
   * @param saved - What it saved and the version that made, or `null` when it failed.
   * @returns The value the field must show when this was the last pending write for it,
   * else `undefined`: the field stays as it is until the others have answered.
   */
  settle(
    key: string,
    saved: { value: unknown; version: number } | null,
  ): { value: unknown } | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    entry.pending--;
    if (saved && saved.version > entry.confirmedVersion) {
      entry.confirmed = saved.value;
      entry.confirmedVersion = saved.version;
    }
    return entry.pending > 0 ? undefined : { value: entry.confirmed };
  }

  /**
   * The value a field must show after a load.
   * @param loaded - The value in the loaded row.
   * @param version - The version of the loaded row.
   */
  afterLoad<T>(key: string, loaded: T, version: number): T {
    const entry = this.entries.get(key);
    if (!entry) return loaded;
    // The row contains every write up to its version, and what others have changed since.
    if (version >= entry.confirmedVersion) {
      entry.confirmed = loaded;
      entry.confirmedVersion = version;
    }
    return (entry.pending > 0 ? entry.shown : entry.confirmed) as T;
  }
}
