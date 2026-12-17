import { Injectable, signal } from '@angular/core';

/** An image the viewer can show and download; a task file has this shape. */
export interface ViewerImage {
  name: string;
  /** MIME type, shown in the title. */
  type: string;
  /** Size in bytes, shown in the title. */
  size: number;
  /** The source of the image, today a Base64 data URL. */
  data: string;
}

/**
 * ImageViewerService — app-wide state for the Image Viewer (AT-10).
 *
 * Same pattern as {@link ToastService}: a signal-driven singleton with one
 * renderer ({@link ImageViewer}, mounted once in app.html) watching it —
 * not {@link ModalService}, which hosts arbitrary Angular components.
 * Viewer.js manages its own overlay DOM directly, so it doesn't need that.
 */
@Injectable({ providedIn: 'root' })
export class ImageViewerService {
  /** The full file list to page through — set whenever the viewer opens. */
  files = signal<ViewerImage[]>([]);
  /** Index within {@link files} to open on. */
  initialIndex = signal(0);
  /** True while the viewer is visible. */
  isOpen = signal(false);

  /** Opens the viewer on `files`, starting at `index`. */
  open(files: ViewerImage[], index: number): void {
    this.files.set(files);
    this.initialIndex.set(index);
    this.isOpen.set(true);
  }

  /**
   * Closes the viewer and forgets the images: the service lives as long as the tab, and the
   * next user must not find them. Called by {@link ImageViewer} once Viewer.js has closed, and
   * by MainLayout when the user leaves the signed-in pages.
   */
  close(): void {
    this.isOpen.set(false);
    this.files.set([]);
  }
}
