import { describe, expect, it } from 'vitest';
import { countRemaining, takeVisible, toMapById } from './collection.utils';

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

describe('takeVisible', () => {
  it('returns the first max items', () => {
    expect(takeVisible([1, 2, 3, 4], 2)).toEqual([1, 2]);
  });

  it('returns every item when there are fewer than max', () => {
    expect(takeVisible([1, 2], 5)).toEqual([1, 2]);
  });
});

describe('countRemaining', () => {
  it('counts the items beyond max', () => {
    expect(countRemaining([1, 2, 3, 4, 5], 3)).toBe(2);
  });

  it('never goes below zero', () => {
    expect(countRemaining([1, 2], 5)).toBe(0);
  });
});
