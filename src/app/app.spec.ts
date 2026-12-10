import {
  ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { ImageViewerService } from '@core/services/image-viewer.service';
import { ToastService } from '@core/services/toast.service';
import { TaskFile } from '@core/models/task.model';

const files = [{ name: 'photo.png' }] as TaskFile[];

describe('App image viewer when its chunk fails to load', () => {
  let imageViewer: ImageViewerService;
  let showError: ReturnType<typeof vi.spyOn>;
  let fixture: ComponentFixture<App>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    imageViewer = TestBed.inject(ImageViewerService);
    showError = vi.spyOn(TestBed.inject(ToastService), 'error');

    fixture = TestBed.createComponent(App);
    const [viewerBlock] = await fixture.getDeferBlocks();
    await viewerBlock.render(DeferBlockState.Error);
  });

  it('closes the viewer and says so, instead of a click that does nothing', async () => {
    imageViewer.open(files, 0);
    await fixture.whenStable();

    expect(imageViewer.isOpen()).toBe(false);
    expect(showError).toHaveBeenCalledWith(
      'The image viewer could not load. Please reload the page.',
    );
  });

  it('explains every later attempt too, since the deferred block does not retry', async () => {
    imageViewer.open(files, 0);
    await fixture.whenStable();
    imageViewer.open(files, 0);
    await fixture.whenStable();

    expect(showError).toHaveBeenCalledTimes(2);
    expect(imageViewer.isOpen()).toBe(false);
  });
});
