import { describe, expect, it } from 'vitest';
import { isPasswordAllowed } from './password-rule';

describe('isPasswordAllowed', () => {
  it.each([
    ['Secret-1!', 'all rules met', true],
    ['Sec-1!', 'too short', false],
    ['secret-1!', 'no upper case', false],
    ['SECRET-1!', 'no lower case', false],
    ['Secret---', 'no digit', false],
    ['Secret123', 'no special character', false],
    ['Secret 1ä€', 'a character the server does not count as special', false],
    ['Secret 1ä€\\', 'the same with one that counts', true],
    [`Aa1!${'x'.repeat(68)}`, '72 bytes', true],
    [`Aa1!${'x'.repeat(69)}`, '73 bytes', false],
    [`Aa1!${'ä'.repeat(35)}`, '39 characters, but 74 bytes', false],
  ])('"%s" (%s): %s', (password, _reason, allowed) => {
    expect(isPasswordAllowed(password)).toBe(allowed);
  });
});
