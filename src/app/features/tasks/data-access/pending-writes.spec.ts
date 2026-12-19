import { describe, expect, it } from 'vitest';
import { PendingWrites } from './pending-writes';

const KEY = 't1:status';

describe('PendingWrites', () => {
  it('shows the value before the writes when all of them fail', () => {
    const writes = new PendingWrites();
    writes.start(KEY, 'todo', 'done');
    writes.start(KEY, 'done', 'inProgress');

    expect(writes.settle(KEY, null)).toBeUndefined();
    expect(writes.settle(KEY, null)).toEqual({ value: 'todo' });
  });

  it('shows the latest write that saved, also when an earlier one fails last', () => {
    const writes = new PendingWrites();
    writes.start(KEY, 'todo', 'done');
    writes.start(KEY, 'done', 'inProgress');
    writes.start(KEY, 'inProgress', 'done');

    writes.settle(KEY, { value: 'inProgress', version: 2 });
    writes.settle(KEY, { value: 'done', version: 3 });

    expect(writes.settle(KEY, null)).toEqual({ value: 'done' });
  });

  it('ignores an older save that answers after a newer one', () => {
    const writes = new PendingWrites();
    writes.start(KEY, 'todo', 'done');
    writes.start(KEY, 'done', 'inProgress');

    writes.settle(KEY, { value: 'inProgress', version: 3 });

    expect(writes.settle(KEY, { value: 'done', version: 2 })).toEqual({ value: 'inProgress' });
  });

  it('starts fresh once every write has answered', () => {
    const writes = new PendingWrites();
    writes.start(KEY, 'todo', 'done');
    writes.settle(KEY, null);
    writes.start(KEY, 'awaitingFeedback', 'done');

    expect(writes.settle(KEY, null)).toEqual({ value: 'awaitingFeedback' });
  });

  describe('when a load finishes', () => {
    it('keeps the value of a write that is still pending', () => {
      const writes = new PendingWrites();
      writes.start(KEY, 'todo', 'done');

      expect(writes.afterLoad(KEY, 'todo', 1)).toBe('done');
    });

    it('keeps the value of a saved write that the row is too old for', () => {
      const writes = new PendingWrites();
      writes.start(KEY, 'todo', 'done');
      writes.settle(KEY, { value: 'done', version: 2 });

      expect(writes.afterLoad(KEY, 'todo', 1)).toBe('done');
    });

    it('takes the row when someone else has changed the task after the write', () => {
      const writes = new PendingWrites();
      writes.start(KEY, 'todo', 'done');
      writes.settle(KEY, { value: 'done', version: 2 });

      expect(writes.afterLoad(KEY, 'inProgress', 3)).toBe('inProgress');
    });

    it('takes the row also when the write it contains answers after the load', () => {
      const writes = new PendingWrites();
      writes.start(KEY, 'todo', 'done');
      writes.afterLoad(KEY, 'inProgress', 3);

      expect(writes.settle(KEY, { value: 'done', version: 2 })).toEqual({ value: 'inProgress' });
    });

    it('rolls a failed write back to the loaded value, not to the one before it', () => {
      const writes = new PendingWrites();
      writes.start(KEY, 'todo', 'done');
      writes.afterLoad(KEY, 'awaitingFeedback', 2);

      expect(writes.settle(KEY, null)).toEqual({ value: 'awaitingFeedback' });
    });
  });
});
