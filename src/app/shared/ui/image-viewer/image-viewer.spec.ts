import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ImageViewer } from './image-viewer';
import { ImageViewerService } from './image-viewer.service';

const photo = { name: 'photo.png', type: 'image/png', size: 1, data: 'data:image/png;base64,AA==' };

// The viewer sits in the app root and outlives a sign-out.
describe('ImageViewer', () => {
  let service: ImageViewerService;
  let whenStable: () => Promise<unknown>;
  let gallery: HTMLElement;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(ImageViewer);
    service = TestBed.inject(ImageViewerService);
    whenStable = () => fixture.whenStable();
    gallery = fixture.nativeElement.querySelector('.image-viewer-gallery');
    service.open([photo], 0);
    await whenStable();
  });

  it('leaves no image and no overlay behind when it is closed from outside', async () => {
    expect(gallery.querySelectorAll('img')).toHaveLength(1);
    expect(document.querySelector('.viewer-container')).not.toBeNull();

    service.close();
    await whenStable();

    expect(service.files()).toEqual([]);
    expect(gallery.querySelectorAll('img')).toHaveLength(0);
    expect(document.querySelector('.viewer-container')).toBeNull();
    expect(document.body.classList).not.toContain('viewer-open');
  });
});
