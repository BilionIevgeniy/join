import { describe, expect, it } from 'vitest';
import { PendingWrites } from './pending-writes';

describe('PendingWrites', () => {
  it('shows the value before the writes when all of them fail', () => {
    const writes = new PendingWrites();
    const first = writes.start('t1:status', 'todo', 'done');
    const second = writes.start('t1:status', 'done', 'inProgress');

    expect(writes.settle('t1:status', first, null)).toBeUndefined();
    expect(writes.settle('t1:status', second, null)).toEqual({ value: 'todo' });
  });

  it('shows the latest write that saved, also when an earlier one fails last', () => {
    const writes = new PendingWrites();
    const a = writes.start('t1:status', 'todo', 'done');
    const b = writes.start('t1:status', 'done', 'inProgress');
    const c = writes.start('t1:status', 'inProgress', 'done');

    writes.settle('t1:status', b, { value: 'inProgress' });
    writes.settle('t1:status', c, { value: 'done' });

    expect(writes.settle('t1:status', a, null)).toEqual({ value: 'done' });
  });

  it('ignores an older save that answers after a newer one', () => {
    const writes = new PendingWrites();
    const first = writes.start('t1:status', 'todo', 'done');
    const second = writes.start('t1:status', 'done', 'inProgress');

    writes.settle('t1:status', second, { value: 'inProgress' });

    expect(writes.settle('t1:status', first, { value: 'done' })).toEqual({ value: 'inProgress' });
  });

  it('starts fresh once every write has answered', () => {
    const writes = new PendingWrites();
    writes.settle('t1:status', writes.start('t1:status', 'todo', 'done'), null);
    const next = writes.start('t1:status', 'awaitingFeedback', 'done');

    expect(writes.settle('t1:status', next, null)).toEqual({ value: 'awaitingFeedback' });
  });

  describe('when a load finishes', () => {
    it('keeps the value of a write that is still pending', () => {
      const writes = new PendingWrites();
      const load = writes.loadStarts();
      writes.start('t1:status', 'todo', 'done');

      expect(writes.afterLoad('t1:status', 'todo', load)).toBe('done');
    });

    it('keeps the value of a write that was saved while the load ran', () => {
      const writes = new PendingWrites();
      const load = writes.loadStarts();
      const write = writes.start('t1:status', 'todo', 'done');
      writes.settle('t1:status', write, { value: 'done' });

      expect(writes.afterLoad('t1:status', 'todo', load)).toBe('done');
    });

    it('takes the loaded value over a write that was saved before the load', () => {
      const writes = new PendingWrites();
      writes.settle('t1:status', writes.start('t1:status', 'todo', 'done'), { value: 'done' });
      const load = writes.loadStarts();

      // Someone else has moved the task on since.
      expect(writes.afterLoad('t1:status', 'inProgress', load)).toBe('inProgress');
    });

    it('rolls a failed write back to the loaded value, not to the one before it', () => {
      const writes = new PendingWrites();
      const load = writes.loadStarts();
      const write = writes.start('t1:status', 'todo', 'done');
      writes.afterLoad('t1:status', 'awaitingFeedback', load);

      expect(writes.settle('t1:status', write, null)).toEqual({ value: 'awaitingFeedback' });
    });
  });
});
