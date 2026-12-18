interface Entry {
  /** What the screen shows while writes are pending: the value of the latest one. */
  shown: unknown;
  /** The value the server holds: the latest that saved, or else the one before the writes. */
  confirmed: unknown;
  confirmedSeq: number;
  /** When `confirmed` was saved, on the clock of {@link PendingWrites}; 0 for never. */
  savedAt: number;
  lastSeq: number;
  pending: number;
}

/**
 * Quick writes (move, subtask toggle) that are on their way, per task and field.
 * - A failed write cannot roll its field back on its own: a later write may still be pending, or
 *   may already have saved. So the field is settled once, when the last write for it has
 *   answered: it then shows the latest write that saved, or the value before the first one.
 * - A load cannot replace the field either: its rows may have been read before the write was
 *   saved. So a write that is pending, or was saved after the load started, wins over the row.
 */
export class PendingWrites {
  private entries = new Map<string, Entry>();
  /** Counts saved writes: tells which of them a load can have missed. */
  private clock = 0;

  /**
   * Registers a write before it is sent.
   * @param before - The field's value on screen before this write.
   * @param value - The value this write sends.
   * @returns The write's number, to pass to {@link settle}.
   */
  start(key: string, before: unknown, value: unknown): number {
    const entry = this.entries.get(key) ?? {
      shown: before,
      confirmed: before,
      confirmedSeq: 0,
      savedAt: 0,
      lastSeq: 0,
      pending: 0,
    };
    if (entry.pending === 0) entry.confirmed = before;
    entry.shown = value;
    entry.pending++;
    entry.lastSeq++;
    this.entries.set(key, entry);
    return entry.lastSeq;
  }

  /**
   * Records the answer of a write.
   * @returns The value the field must show when this was the last pending write for it,
   * else `undefined`: the field stays as it is until the others have answered.
   */
  settle(
    key: string,
    seq: number,
    saved: { value: unknown } | null,
  ): { value: unknown } | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    entry.pending--;
    if (saved && seq > entry.confirmedSeq) {
      entry.confirmed = saved.value;
      entry.confirmedSeq = seq;
      entry.savedAt = ++this.clock;
    }
    return entry.pending > 0 ? undefined : { value: entry.confirmed };
  }

  /**
   * Call it before a load sends its first request. It forgets the writes that have answered: the
   * load reads what they saved.
   * @returns The start of the load, to pass to {@link afterLoad}.
   */
  loadStarts(): number {
    for (const [key, entry] of this.entries) {
      if (entry.pending === 0) this.entries.delete(key);
    }
    return this.clock;
  }

  /**
   * The value a field must show after a load.
   * @param loaded - The value in the loaded row.
   * @param loadStart - What {@link loadStarts} returned for this load.
   */
  afterLoad<T>(key: string, loaded: T, loadStart: number): T {
    const entry = this.entries.get(key);
    if (!entry) return loaded;
    // No write saved since the load started: the row is the newest the server is known to hold.
    if (entry.savedAt <= loadStart) entry.confirmed = loaded;
    return (entry.pending > 0 ? entry.shown : entry.confirmed) as T;
  }
}
