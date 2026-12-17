import { describe, expect, it } from 'vitest';
import { countRemaining, takeVisible } from './visible-items';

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
