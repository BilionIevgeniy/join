import { inputBinding, outputBinding } from '@angular/core';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Contact } from '@features/contacts';
import { Task } from '../../domain/task.model';
import { TaskCard } from './task-card';

const task: Task = {
  id: 't1',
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
  number: 42,
};

function assignees(...initials: string[]): Contact[] {
  return initials.map((text, i) => ({ id: `c${i}`, initials: text, color: '#FF7A00' }) as Contact);
}

describe('TaskCard', () => {
  const opened = vi.fn();
  const moveTo = vi.fn();

  function renderCard(fields: Partial<Task> = {}) {
    vi.clearAllMocks();
    return render(TaskCard, {
      bindings: [
        inputBinding('task', () => ({ ...task, ...fields })),
        outputBinding('opened', opened),
        outputBinding('moveTo', moveTo),
      ],
    });
  }

  it.each([
    ['urgent', 'Priority: Urgent'],
    ['medium', 'Priority: Medium'],
    ['low', 'Priority: Low'],
  ] as const)('says the priority %s in words, not only as an icon', async (priority, name) => {
    await renderCard({ priority });

    expect(screen.getByRole('img', { name })).toBeInTheDocument();
  });

  it('shows the number people name the task by', async () => {
    await renderCard();

    expect(screen.getByText('#42')).toBeVisible();
  });

  it('shows how many subtasks are done', async () => {
    await renderCard({
      subtasks: [
        { id: 's1', title: 'Estimate', done: true },
        { id: 's2', title: 'Invite', done: false },
      ],
    });

    expect(screen.getByText('1/2 Subtasks')).toBeInTheDocument();
  });

  it('shows no progress without subtasks', async () => {
    await renderCard();

    expect(screen.queryByText(/Subtasks/)).not.toBeInTheDocument();
  });

  it('shows up to three assignees', async () => {
    await renderCard({ assignees: assignees('AA', 'BB', 'CC') });

    expect(screen.getByText('CC')).toBeInTheDocument();
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument();
  });

  it('counts the assignees after the third', async () => {
    await renderCard({ assignees: assignees('AA', 'BB', 'CC', 'DD', 'EE') });

    expect(screen.queryByText('DD')).not.toBeInTheDocument();
    expect(screen.getByText('+2')).toBeInTheDocument();
  });

  it('opens the task on a click', async () => {
    await renderCard();

    await userEvent.click(screen.getByRole('heading', { name: 'Plan the sprint' }));

    expect(opened).toHaveBeenCalledExactlyOnceWith(task);
  });

  it('moves the task to another column from its menu, without opening it', async () => {
    await renderCard();

    await userEvent.click(
      screen.getByRole('button', { name: 'Move Plan the sprint to another column' }),
    );
    const done = await screen.findByRole('button', { name: 'Done' });
    expect(screen.queryByRole('button', { name: 'To do' })).not.toBeInTheDocument();
    await userEvent.click(done);

    expect(moveTo).toHaveBeenCalledExactlyOnceWith('done');
    expect(opened).not.toHaveBeenCalled();
  });
});
