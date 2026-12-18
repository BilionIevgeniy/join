import { Component, input, output } from '@angular/core';
import { Task, TaskStatus } from '@features/tasks';
import { BoardColumn } from '../board-column/board-column';
import { BoardColumnConfig } from '../../domain/board-column.model';

/** Renders the kanban board's columns; all data flows in via `columns`, all actions flow out via outputs. */
@Component({
  selector: 'app-board-columns',
  imports: [BoardColumn],
  templateUrl: './board-columns.html',
  styleUrl: './board-columns.scss',
})
export class BoardColumns {
  columns = input.required<BoardColumnConfig[]>();
  addTask = output<TaskStatus>();
  taskOpened = output<Task>();
  taskMoved = output<{ taskId: string; newStatus: TaskStatus }>();
}
