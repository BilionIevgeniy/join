import { Component, input, output, signal, ChangeDetectionStrategy } from '@angular/core';
import { Task, TaskStatus } from '@core/models/task.model';
import { TaskCard } from '@components/task/task-card/task-card';

/** BoardColumn — one status column on the board, rendering its tasks and handling drag/drop. */
@Component({
  selector: 'app-board-column',
  imports: [TaskCard],
  templateUrl: './board-column.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './board-column.scss',
})
export class BoardColumn {
  // ─── INPUTS ───────────────────────────────────────────────
  title = input.required<string>();
  status = input.required<TaskStatus>();
  tasks = input<Task[]>([]);
  showAddIcon = input<boolean>(true);

  // ─── OUTPUTS ──────────────────────────────────────────────
  addTask = output<TaskStatus>();
  taskOpened = output<Task>();
  taskMoved = output<{ taskId: string; newStatus: TaskStatus }>();

  // ─── STATE ────────────────────────────────────────────────
  isDragOver = signal(false);
  private dragCounter = 0;

  // ─── DRAG & DROP ──────────────────────────────────────────

  onDragEnter(event: DragEvent): void {
    event.preventDefault();
    this.dragCounter++;
    this.isDragOver.set(true);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  onDragLeave(): void {
    this.dragCounter--;
    if (this.dragCounter === 0) {
      this.isDragOver.set(false);
    }
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragCounter = 0;
    this.isDragOver.set(false);
    const taskId = event.dataTransfer?.getData('text/plain');
    if (taskId) {
      this.taskMoved.emit({ taskId, newStatus: this.status() });
    }
  }

  // ─── MOVE MENU ────────────────────────────────────────────

  onTaskMoveTo(task: Task, newStatus: TaskStatus): void {
    this.taskMoved.emit({ taskId: task.id, newStatus });
  }
}
