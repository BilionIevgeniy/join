import { inputBinding } from '@angular/core';
import { render, screen } from '@testing-library/angular/zoneless';
import { describe, expect, it } from 'vitest';
import { Task } from '../../domain/task.model';
import { TaskDetail } from './task-detail';

const task: Task = {
  id: 't1',
  number: 42,
  title: 'Plan the sprint',
  description: 'Pick the stories',
  status: 'todo',
  priority: 'urgent',
  category: 'User Story',
  dueDate: '2026-12-24',
  createdAt: '2026-12-01T10:00:00Z',
  subtasks: [],
  files: [],
  assignees: [],
  version: 1,
};

describe('TaskDetail', () => {
  it('shows the number next to the title', async () => {
    await render(TaskDetail, { bindings: [inputBinding('task', () => task)] });

    expect(screen.getByText('#42')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Plan the sprint' })).toBeVisible();
  });
});
