import { Component, signal, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastContainer } from '@shared/ui/toast/toast-container/toast-container';
import { ImageViewer } from '@shared/ui/image-viewer/image-viewer';
import { ImageViewerLoadError } from '@shared/ui/image-viewer/image-viewer-load-error';
import { ImageViewerService } from '@shared/ui/image-viewer/image-viewer.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastContainer, ImageViewer, ImageViewerLoadError],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly title = signal('join');
  protected readonly imageViewer = inject(ImageViewerService);
}
