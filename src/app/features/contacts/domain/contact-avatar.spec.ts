import { describe, expect, it } from 'vitest';
import { generateAvatarColor, generateInitials } from './contact-avatar';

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

describe('generateAvatarColor', () => {
  it('gives names with the same first letter the same color', () => {
    expect(generateAvatarColor('Anna')).toBe(generateAvatarColor('Arendt'));
  });

  it.each(['Anna', 'Zoe', 'Łukasz', '花子', ''])('has a color for "%s"', (name) => {
    expect(generateAvatarColor(name)).toMatch(/^#[0-9A-F]{6}$/);
  });
});
