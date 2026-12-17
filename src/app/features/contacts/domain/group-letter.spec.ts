import { describe, expect, it } from 'vitest';
import { groupLetter } from './group-letter';

describe('groupLetter', () => {
  it.each([
    ['anna', 'A'],
    ['Łukasz', 'Ł'],
    ["'t Hooft", 'T'],
    ['ßarah', 'S'],
    ['𠮷田', '𠮷'],
  ])('puts %s under %s', (name, letter) => {
    expect(groupLetter(name)).toBe(letter);
  });
});
