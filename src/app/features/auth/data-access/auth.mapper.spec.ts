import { describe, expect, it } from 'vitest';
import { toAccount } from './auth.mapper';

describe('toAccount', () => {
  it.each([
    [true, true],
    [false, false],
    // Older Auth servers leave the field out: such a user has registered.
    [undefined, false],
  ])('reads is_anonymous %s as isAnonymous %s', (is_anonymous, isAnonymous) => {
    expect(toAccount({ id: 'u1', is_anonymous })).toEqual({ id: 'u1', isAnonymous });
  });
});
