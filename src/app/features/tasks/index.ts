// Public API of the tasks feature: data, types and pure rules. Its components are in ui/index.ts,
// so a page that only needs the data does not load the task form (ADR 0009).
export { TasksStore } from './data-access/tasks.store';
export type { TaskDraft, Subtask, Task, TaskStatus } from './domain/task.model';
export { STATUS_LABELS } from './domain/task.model';
