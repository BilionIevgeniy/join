import { Task, TaskStatus } from '@features/tasks';

/** One board column's rendering data, assembled by the Board page and passed to {@link BoardColumn}. */
export interface BoardColumnConfig {
  title: string;
  status: TaskStatus;
  tasks: Task[];
  showAddIcon: boolean;
}
