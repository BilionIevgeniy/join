import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { BoardColumnConfig, Task, TaskStatus } from '@core/models/task.model';
import { BoardColumn } from './board-column/board-column';

/** Renders the kanban board's columns; all data flows in via `columns`, all actions flow out via outputs. */
@Component({
  selector: 'app-board',
  imports: [BoardColumn],
  templateUrl: './board.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './board.scss',
})
export class Board {
  columns = input.required<BoardColumnConfig[]>();
  addTask = output<TaskStatus>();
  taskOpened = output<Task>();
  taskMoved = output<{ taskId: string; newStatus: TaskStatus }>();
}
