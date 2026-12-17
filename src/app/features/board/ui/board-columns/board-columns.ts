import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { Task, TaskStatus } from '@features/tasks';
import { BoardColumn } from '../board-column/board-column';
import { BoardColumnConfig } from '../../domain/board-column.model';

/** Renders the kanban board's columns; all data flows in via `columns`, all actions flow out via outputs. */
@Component({
  selector: 'app-board-columns',
  imports: [BoardColumn],
  templateUrl: './board-columns.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './board-columns.scss',
})
export class BoardColumns {
  columns = input.required<BoardColumnConfig[]>();
  addTask = output<TaskStatus>();
  taskOpened = output<Task>();
  taskMoved = output<{ taskId: string; newStatus: TaskStatus }>();
}
