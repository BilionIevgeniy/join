import { describe, expect, it } from 'vitest';
import { generateInitials } from './contact-avatar';

describe('generateInitials', () => {
  it.each([
    ['anna', 'arendt', 'AA'],
    ['Guest', '', 'G'],
    ['Eve', 'ßmith', 'ES'],
    ['ßa', 'ßb', 'SS'],
    ['𠮷田', '花子', '𠮷花'],
  ])('makes one capital letter per name: %s %s', (first, last, initials) => {
    expect(generateInitials(first, last)).toBe(initials);
  });
});
