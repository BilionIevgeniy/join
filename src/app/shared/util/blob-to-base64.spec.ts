import { afterEach, describe, expect, it, vi } from 'vitest';
import { blobToBase64 } from './blob-to-base64';

describe('blobToBase64', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives a data URL with the type and the bytes', async () => {
    expect(await blobToBase64(new Blob(['Hi'], { type: 'image/png' }))).toBe(
      'data:image/png;base64,SGk=',
    );
  });

  it('fails instead of hanging when the file cannot be read', async () => {
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      this.dispatchEvent(new ProgressEvent('error'));
    });

    await expect(blobToBase64(new Blob(['Hi']))).rejects.toThrow('FileReader failed.');
  });
});
