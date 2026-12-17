import { describe, expect, it } from 'vitest';
import { Task } from './task.model';
import { byCreation } from './task-order';

function task(id: string, created_at: string): Task {
  return { id, created_at } as Task;
}

describe('byCreation', () => {
  it('puts the oldest task first and a new one last, whatever their ids', () => {
    const tasks = [task('a', '2026-12-17T10:00:00Z'), task('z', '2026-12-01T10:00:00Z')];

    expect([...tasks].sort(byCreation).map((t) => t.id)).toEqual(['z', 'a']);
  });

  it('orders tasks of the same moment by id, so a reload keeps the order', () => {
    const tasks = [task('b', ''), task('a', '')];

    expect([...tasks].sort(byCreation).map((t) => t.id)).toEqual(['a', 'b']);
  });
});
