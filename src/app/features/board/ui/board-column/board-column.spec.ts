import { inputBinding, outputBinding } from '@angular/core';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Task } from '@features/tasks';
import { BoardColumn } from './board-column';

const task: Task = {
  id: 't1',
  title: 'Plan the sprint',
  description: '',
  status: 'inProgress',
  priority: 'medium',
  category: 'User Story',
  dueDate: '2026-12-24',
  createdAt: '2026-12-01T10:00:00Z',
  subtasks: [],
  files: [],
  assignees: [],
  version: 1,
  number: 42,
};

describe('BoardColumn', () => {
  const addTask = vi.fn();
  const taskMoved = vi.fn();

  function renderColumn({ tasks = [] as Task[], showAddIcon = true } = {}) {
    vi.clearAllMocks();
    return render(BoardColumn, {
      bindings: [
        inputBinding('title', () => 'In progress'),
        inputBinding('status', () => 'inProgress'),
        inputBinding('tasks', () => tasks),
        inputBinding('showAddIcon', () => showAddIcon),
        outputBinding('addTask', addTask),
        outputBinding('taskMoved', taskMoved),
      ],
    });
  }

  it('is a region with the name of the column', async () => {
    await renderColumn();

    expect(screen.getByRole('region', { name: 'In progress' })).toBeInTheDocument();
  });

  it('says that it is empty', async () => {
    await renderColumn();

    expect(screen.getByText('No tasks in In progress')).toBeInTheDocument();
  });

  it('shows its tasks instead', async () => {
    await renderColumn({ tasks: [task] });

    expect(screen.getByRole('heading', { name: 'Plan the sprint' })).toBeInTheDocument();
    expect(screen.queryByText(/^No tasks/)).not.toBeInTheDocument();
  });

  it('adds a task to its own column', async () => {
    await renderColumn();

    await userEvent.click(screen.getByRole('button', { name: 'Add task' }));

    expect(addTask).toHaveBeenCalledExactlyOnceWith('inProgress');
  });

  it('has no add button where no task can start', async () => {
    await renderColumn({ showAddIcon: false });

    expect(screen.queryByRole('button', { name: 'Add task' })).not.toBeInTheDocument();
  });

  it('says which task moves where', async () => {
    await renderColumn({ tasks: [task] });

    await userEvent.click(screen.getByRole('button', { name: /^Move Plan the sprint/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Done' }));

    expect(taskMoved).toHaveBeenCalledExactlyOnceWith({ taskId: 't1', newStatus: 'done' });
  });
});
