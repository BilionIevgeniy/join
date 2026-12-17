interface Entry {
  /** The value the server holds: the one before the first write, or the latest that saved. */
  confirmed: unknown;
  confirmedSeq: number;
  lastSeq: number;
  pending: number;
}

/**
 * Quick writes (move, subtask toggle) that are on their way, per task and field. A failed write
 * cannot roll its field back on its own: a later write may still be pending, or may already
 * have saved. So the field is settled once, when the last write for it has answered: it then
 * shows the value of the latest write that saved, or the value before the first one if none did.
 */
export class PendingWrites {
  private entries = new Map<string, Entry>();

  /**
   * Registers a write before it is sent.
   * @param shown - The field's value on screen before this write.
   * @returns The write's number, to pass to {@link settle}.
   */
  start(key: string, shown: unknown): number {
    const entry = this.entries.get(key) ?? {
      confirmed: shown,
      confirmedSeq: 0,
      lastSeq: 0,
      pending: 0,
    };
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
    }
    if (entry.pending > 0) return undefined;
    this.entries.delete(key);
    return { value: entry.confirmed };
  }
}
