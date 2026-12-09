import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { BoardColumnConfig, Task, TaskStatus } from '@core/models/task.model';
import { BoardColumn } from './board-column/board-column';

/** Renders the kanban board's columns; all data flows in via `columns`, all actions flow out via outputs. */
@Component({
  selector: 'app-board',
  standalone: true,
  imports: [BoardColumn],
  templateUrl: './board.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './board.scss',
})
export class Board {
  columns = input.required<BoardColumnConfig[]>();
  addTask = output<TaskStatus>();
  taskOpened = output<Task>();
  taskMoved = output<{ taskId: string; newStatus: TaskStatus }>();
}
