import { Component, signal, inject, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastContainer } from './components/global/toast-container/toast-container';
import { ImageViewer } from './components/global/image-viewer/image-viewer';
import { ImageViewerLoadError } from './components/global/image-viewer-load-error/image-viewer-load-error';
import { ImageViewerService } from '@core/services/image-viewer.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastContainer, ImageViewer, ImageViewerLoadError],
  templateUrl: './app.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.scss',
})
export class App {
  protected readonly title = signal('join');
  protected readonly imageViewer = inject(ImageViewerService);
}
