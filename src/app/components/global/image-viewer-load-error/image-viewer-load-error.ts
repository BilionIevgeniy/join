import { Component, effect, inject, untracked } from '@angular/core';
import { ImageViewerService } from '@core/services/image-viewer.service';
import { ToastService } from '@core/services/toast.service';

/**
 * Rendered by the `@error` block of the image viewer's `@defer` in `app.html`, when the
 * viewer's chunk failed to load (typically an old tab after a deploy). `@defer (when …)`
 * fires once, so this stays in place: every later open attempt is closed again and
 * explained, instead of a click that silently does nothing.
 */
@Component({
  selector: 'app-image-viewer-load-error',
  template: '',
})
export class ImageViewerLoadError {
  private imageViewer = inject(ImageViewerService);
  private toast = inject(ToastService);

  constructor() {
    effect(() => {
      if (!this.imageViewer.isOpen()) return;
      untracked(() => {
        this.imageViewer.close();
        this.toast.error('The image viewer could not load. Please reload the page.');
      });
    });
  }
}
