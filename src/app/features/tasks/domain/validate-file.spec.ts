import { describe, expect, it } from 'vitest';
import {
  fitsTotalSize,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_TOTAL_BYTES,
  validateFile,
} from './validate-file';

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

describe('validateFile', () => {
  function upload(name: string, type: string, size = 10) {
    return new File([new Uint8Array(size)], name, { type });
  }

  it.each(['image/jpeg', 'image/png'])('accepts %s up to 1 MB', (type) => {
    expect(validateFile(upload('photo', type, MAX_FILE_SIZE_BYTES))).toEqual({ valid: true });
  });

  // An SVG can carry a script.
  it.each(['image/svg+xml', 'application/pdf', ''])('refuses the type "%s"', (type) => {
    expect(validateFile(upload('file', type))).toEqual({
      valid: false,
      error: 'file: only JPEG or PNG images are allowed.',
    });
  });

  it('refuses an image over 1 MB', () => {
    expect(validateFile(upload('photo.png', 'image/png', MAX_FILE_SIZE_BYTES + 1))).toEqual({
      valid: false,
      error: 'photo.png: exceeds the 1 MB size limit.',
    });
  });
});
