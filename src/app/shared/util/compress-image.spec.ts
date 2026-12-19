import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateScaledDimensions, compressImage } from './compress-image';

describe('calculateScaledDimensions', () => {
  it.each([
    ['keeps an image that fits', [800, 600], [800, 600]],
    ['never enlarges a small image', [10, 20], [10, 20]],
    ['scales a wide image to the width', [1600, 400], [800, 200]],
    ['scales a tall image to the height', [400, 1600], [200, 800]],
    ['rounds to whole pixels', [1000, 333], [800, 266]],
  ])('%s', (_case, [width, height], [scaledWidth, scaledHeight]) => {
    expect(calculateScaledDimensions(width, height)).toEqual({
      width: scaledWidth,
      height: scaledHeight,
    });
  });
});

// jsdom has no image decoder and no canvas: the test checks what they are asked for.
describe('compressImage', () => {
  const drawImage = vi.fn();
  const bitmap = { width: 1600, height: 800 };
  const decode = vi.fn();
  let toBlob: ReturnType<typeof vi.fn<HTMLCanvasElement['toBlob']>>;

  beforeEach(() => {
    vi.clearAllMocks();
    decode.mockResolvedValue(bitmap);
    vi.stubGlobal('createImageBitmap', decode);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as RenderingContext as never);
    toBlob = vi.fn((done: BlobCallback, type?: string) => done(new Blob(['small'], { type })));
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(toBlob);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('turns the photo upright and draws it at the smaller size', async () => {
    const photo = new File(['large'], 'photo.jpg', { type: 'image/jpeg' });

    const compressed = await compressImage(photo);

    expect(decode).toHaveBeenCalledWith(photo, { imageOrientation: 'from-image' });
    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 800, 400);
    expect(compressed.type).toBe('image/jpeg');
  });

  it.each([
    ['image/jpeg', 0.8],
    ['image/png', undefined],
  ])('saves %s in its own format with the quality %s', async (type, quality) => {
    await compressImage(new File(['large'], 'photo', { type }));

    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), type, quality);
  });

  it('fails when the browser cannot encode the image', async () => {
    toBlob.mockImplementation((done) => done(null));

    await expect(compressImage(new File([''], 'a.png', { type: 'image/png' }))).rejects.toThrow(
      'toBlob() returned null',
    );
  });
});
