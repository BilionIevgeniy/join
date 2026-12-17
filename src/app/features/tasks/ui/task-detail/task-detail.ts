import {
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
  output,
  ChangeDetectionStrategy,
} from '@angular/core';
import {
  getCategoryModifierClass,
  getPriorityIconUrl,
  getTaskContacts,
  PRIORITY_LABELS,
  Subtask,
  Task,
  TaskFile,
} from '../../domain/task.model';
import { Avatar } from '@shared/ui/avatar/avatar';
import { Button } from '@shared/ui/button/button';
import { CheckboxButton } from '@shared/ui/checkbox-button/checkbox-button';
import { TaskFileList } from '../task-file-list/task-file-list';
import { ImageViewerService } from '@shared/ui/image-viewer/image-viewer.service';

/** TaskDetail — read-only task detail view opened via the app-wide modal service. */
@Component({
  selector: 'app-task-detail',
  imports: [Avatar, Button, CheckboxButton, TaskFileList],
  templateUrl: './task-detail.html',
  styleUrl: './task-detail.scss',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  encapsulation: ViewEncapsulation.None,
})
export class TaskDetail {
  private imageViewer = inject(ImageViewerService);

  // ─── INPUTS ───────────────────────────────────────────────
  task = input.required<Task>();
  /** True while a delete runs: the button stays disabled until its result. */
  isSaving = input<boolean>(false);

  // ─── OUTPUTS ──────────────────────────────────────────────
  subtaskToggled = output<{ taskId: string; subtasks: Subtask[] }>();
  edit = output<Task>();
  delete = output<string>();
  closed = output<void>();

  // ─── COMPUTED ─────────────────────────────────────────────
  assignedContacts = computed(() => getTaskContacts(this.task()));
  categoryClass = computed(() => getCategoryModifierClass(this.task().category, 'task-modal'));
  priorityIcon = computed(() => getPriorityIconUrl(this.task().priority));
  priorityLabel = computed(() => PRIORITY_LABELS[this.task().priority]);

  // ─── PUBLIC API ───────────────────────────────────────────

  toggleSubtask(subtaskId: string): void {
    const task = this.task();
    const updated = task.subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s));
    this.subtaskToggled.emit({ taskId: task.id, subtasks: updated });
  }

  onEdit(): void {
    this.edit.emit(this.task());
  }

  onDelete(): void {
    this.delete.emit(this.task().id);
  }

  /** Opens the Image Viewer on this file, paging across the rest of `task().files`. */
  onViewFile(file: TaskFile): void {
    const files = this.task().files;
    const index = files.findIndex((f) => f.id === file.id);
    this.imageViewer.open(files, index);
  }

  close(): void {
    this.closed.emit();
  }
}
