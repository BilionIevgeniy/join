import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTaskFile } from './build-task-file';

describe('buildTaskFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the name, and the size and bytes of the compressed image', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 10, height: 10 }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as RenderingContext as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) =>
      done(new Blob(['Hi'], { type })),
    );
    const upload = new File(['a much larger photo'], 'photo.png', { type: 'image/png' });

    expect(await buildTaskFile(upload, new Date('2026-12-18T10:00:00Z'))).toEqual({
      id: expect.any(String),
      name: 'photo.png',
      type: 'image/png',
      size: 2,
      createdAt: '2026-12-18T10:00:00.000Z',
      data: 'data:image/png;base64,SGk=',
    });
  });
});
