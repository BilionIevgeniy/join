import { Task } from './task.model';

/** Urgent tasks that still need work: a finished task is no longer urgent. */
export function countOpenUrgent(tasks: readonly Task[]): number {
  return tasks.filter((task) => task.status !== 'done' && task.priority === 'urgent').length;
}

/**
 * The nearest due date of a task that is not done, from today on.
 * @param today - The local date as `YYYY-MM-DD`; due dates have the same form, so they compare
 * as text, without a time zone that could shift them by a day.
 */
export function nextOpenDeadline(tasks: readonly Task[], today: string): string | null {
  const dates = tasks
    .filter((task) => task.status !== 'done')
    .map((task) => task.dueDate)
    .filter((dueDate) => dueDate !== null && dueDate >= today)
    .sort();
  return dates[0] ?? null;
}
