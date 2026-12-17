import { describe, expect, it } from 'vitest';
import { toMapById } from './to-map-by-id';

describe('toMapById', () => {
  it('keys every item by its id', () => {
    const a = { id: 'a', name: 'Anna' };
    const b = { id: 'b', name: 'Ben' };

    expect(toMapById([a, b])).toEqual({ a, b });
  });

  it('skips items without an id', () => {
    const withId = { id: 'a' };

    expect(toMapById([withId, {}, { id: '' }])).toEqual({ a: withId });
  });

  it('keeps the last item when two share an id', () => {
    const first = { id: 'a', name: 'first' };
    const last = { id: 'a', name: 'last' };

    expect(toMapById([first, last])).toEqual({ a: last });
  });
});
