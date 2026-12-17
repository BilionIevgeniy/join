import { describe, expect, it } from 'vitest';
import { PendingWrites } from './pending-writes';

describe('PendingWrites', () => {
  it('shows the value before the writes when all of them fail', () => {
    const writes = new PendingWrites();
    const first = writes.start('t1:status', 'todo');
    const second = writes.start('t1:status', 'done');

    expect(writes.settle('t1:status', first, null)).toBeUndefined();
    expect(writes.settle('t1:status', second, null)).toEqual({ value: 'todo' });
  });

  it('shows the latest write that saved, also when an earlier one fails last', () => {
    const writes = new PendingWrites();
    const a = writes.start('t1:status', 'todo');
    const b = writes.start('t1:status', 'done');
    const c = writes.start('t1:status', 'inProgress');

    writes.settle('t1:status', b, { value: 'inProgress' });
    writes.settle('t1:status', c, { value: 'done' });

    expect(writes.settle('t1:status', a, null)).toEqual({ value: 'done' });
  });

  it('ignores an older save that answers after a newer one', () => {
    const writes = new PendingWrites();
    const first = writes.start('t1:status', 'todo');
    const second = writes.start('t1:status', 'done');

    writes.settle('t1:status', second, { value: 'inProgress' });

    expect(writes.settle('t1:status', first, { value: 'done' })).toEqual({ value: 'inProgress' });
  });

  it('starts fresh once every write has answered', () => {
    const writes = new PendingWrites();
    writes.settle('t1:status', writes.start('t1:status', 'todo'), null);
    const next = writes.start('t1:status', 'awaitingFeedback');

    expect(writes.settle('t1:status', next, null)).toEqual({ value: 'awaitingFeedback' });
  });
});
