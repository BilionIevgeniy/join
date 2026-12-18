import { Component, inject, model, signal, ChangeDetectionStrategy } from '@angular/core';
import { TaskFile } from '../../domain/task.model';
import { TaskFileList } from '../task-file-list/task-file-list';
import {
  fitsTotalSize,
  MAX_FILES_PER_TASK,
  MAX_FILES_TOTAL_LABEL,
  validateFile,
} from '../../domain/validate-file';
import { buildTaskFile } from '../../domain/build-task-file';
import { ToastService } from '@shared/ui/toast/toast.service';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { ImageViewerService } from '@shared/ui/image-viewer/image-viewer.service';

/**
 * TaskFilePicker — the Attachments field for Add/Edit-Task: dropzone +
 * native file input + validation/compression pipeline + preview list
 * (via {@link TaskFileList}) + Image Viewer trigger, all in one place.
 *
 * `files` is a `model()` — a two-way signal — so the parent form just binds
 * `[(files)]="files"` and keeps reading/writing its own signal exactly as
 * before; this component owns everything about *how* that list changes.
 */
@Component({
  selector: 'app-task-file-picker',
  imports: [TaskFileList],
  templateUrl: './task-file-picker.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './task-file-picker.scss',
})
export class TaskFilePicker {
  private toast = inject(ToastService);
  private imageViewer = inject(ImageViewerService);

  files = model<TaskFile[]>([]);
  isDragOver = signal(false);

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.handleFiles(input.files);
    input.value = ''; // reset so re-selecting the same file still fires 'change'
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(false);
    this.handleFiles(event.dataTransfer?.files ?? null);
  }

  removeFile(id: string): void {
    this.files.update((list) => list.filter((f) => f.id !== id));
  }

  /** Opens the Image Viewer on this file, paging across the rest of {@link files}. */
  onViewFile(file: TaskFile): void {
    const index = this.files().findIndex((f) => f.id === file.id);
    this.imageViewer.open(this.files(), index);
  }

  clearFiles(): void {
    this.files.set([]);
  }

  private handleFiles(fileList: FileList | null): void {
    if (!fileList) return;
    Array.from(fileList).forEach((file) => this.processFile(file));
  }

  /** Validates one file and, if valid, compresses/encodes it and adds it to {@link files}. */
  private async processFile(file: File): Promise<void> {
    const result = validateFile(file);
    if (!result.valid) {
      this.toast.error(result.error!);
      return;
    }
    try {
      const taskFile = await buildTaskFile(file, new Date());
      if (this.files().length >= MAX_FILES_PER_TASK) {
        this.toast.error(`${file.name}: a task can have at most ${MAX_FILES_PER_TASK} files.`);
        return;
      }
      if (!fitsTotalSize(this.files(), taskFile)) {
        this.toast.error(
          `${file.name}: the files of one task can be at most ${MAX_FILES_TOTAL_LABEL} together.`,
        );
        return;
      }
      this.files.update((list) => [...list, taskFile]);
    } catch (err) {
      logAndNotify(
        this.toast,
        'buildTaskFile',
        err,
        `${file.name}: could not be processed. Try a different file.`,
      );
    }
  }
}
