import { describe, expect, it } from 'vitest';
import { Task } from './task.model';
import { countOpenUrgent, nextOpenDeadline } from './summary-rules';

function task(status: Task['status'], priority: Task['priority'], dueDate: string | null): Task {
  return { status, priority, dueDate } as Task;
}

describe('countOpenUrgent', () => {
  it('counts urgent tasks that are not done', () => {
    const tasks = [
      task('todo', 'urgent', null),
      task('done', 'urgent', null),
      task('inProgress', 'low', null),
    ];

    expect(countOpenUrgent(tasks)).toBe(1);
  });
});

describe('nextOpenDeadline', () => {
  const today = '2026-12-17';

  it('skips a done task with the nearest date', () => {
    const tasks = [task('done', 'medium', '2026-12-18'), task('todo', 'medium', '2026-12-20')];

    expect(nextOpenDeadline(tasks, today)).toBe('2026-12-20');
  });

  it('counts a task due today and skips one in the past', () => {
    const tasks = [task('todo', 'medium', '2026-12-16'), task('todo', 'medium', today)];

    expect(nextOpenDeadline(tasks, today)).toBe(today);
  });

  it('has no deadline when every open task is undated or overdue', () => {
    expect(
      nextOpenDeadline([task('todo', 'low', null), task('todo', 'low', '2026-01-01')], today),
    ).toBeNull();
  });
});
