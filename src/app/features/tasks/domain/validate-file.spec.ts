import { describe, expect, it } from 'vitest';
import { fitsTotalSize, MAX_FILES_TOTAL_BYTES } from './validate-file';

function file(size: number) {
  return { id: crypto.randomUUID(), name: 'photo.jpg', data: 'a'.repeat(size) };
}

describe('fitsTotalSize', () => {
  it('lets a file in while all files together stay within the limit', () => {
    expect(fitsTotalSize([file(1_000_000)], file(1_000_000))).toBe(true);
  });

  it('keeps a margin below the limit for what the database adds', () => {
    expect(fitsTotalSize([], file(MAX_FILES_TOTAL_BYTES - 100))).toBe(false);
  });

  it('counts the bytes of a name, not its characters', () => {
    const umlauts = { id: 'f', name: 'ä'.repeat(1_600_000), data: '' };

    expect(fitsTotalSize([], umlauts)).toBe(false);
  });

  it('refuses the file that would push the task over the limit', () => {
    const half = MAX_FILES_TOTAL_BYTES / 2;

    expect(fitsTotalSize([file(half)], file(half))).toBe(false);
  });
});
