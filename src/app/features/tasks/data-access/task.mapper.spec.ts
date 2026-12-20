import { describe, expect, it } from 'vitest';
import { Contact, ContactRow } from '@features/contacts';
import { TaskDraft } from '../domain/task.model';
import { TaskRowWithContacts, toSavedTask, toTask, toTaskData } from './task.mapper';

const subtasks = [{ id: 's1', title: 'Estimate', done: false }];
const row: TaskRowWithContacts = {
  id: 't1',
  title: 'Plan the sprint',
  description: 'Pick stories',
  status: 'inProgress',
  priority: 'urgent',
  category: 'User Story',
  due_date: '2026-12-24',
  subtasks,
  files: [],
  created_at: '2026-12-01T10:00:00Z',
  workspace_id: 'w1',
  version: 3,
  number: 42,
  assigned_contacts: [],
};

describe('toTask', () => {
  it('gives the app its own names and no database-only column', () => {
    const emil = { id: 'c1', first_name: 'Emil' } as ContactRow;
    const task = toTask({ ...row, assigned_contacts: [{ contact: emil }] });

    expect(task).toEqual({
      id: 't1',
      title: 'Plan the sprint',
      description: 'Pick stories',
      status: 'inProgress',
      priority: 'urgent',
      category: 'User Story',
      dueDate: '2026-12-24',
      createdAt: '2026-12-01T10:00:00Z',
      subtasks,
      files: [],
      assignees: [expect.objectContaining({ id: 'c1', firstName: 'Emil' })],
      version: 3,
      number: 42,
    });
  });

  it('reads the empty columns of an old row', () => {
    const task = toTask({ ...row, description: null, due_date: null, created_at: null });

    expect(task).toMatchObject({ description: '', dueDate: null, createdAt: '' });
  });
});

describe('toSavedTask', () => {
  it('takes the assignees the user picked from the loaded contacts', () => {
    const emil = { id: 'c1', firstName: 'Emil' } as Contact;
    const task = toSavedTask(row, ['c1', 'not-loaded'], { c1: emil });

    expect(task.id).toBe('t1');
    expect(task.assignees).toEqual([emil]);
  });
});

describe('toTaskData', () => {
  it('gives the RPC the column names, without the assignees', () => {
    const draft: TaskDraft = {
      title: 'Plan the sprint',
      description: '',
      status: 'todo',
      priority: 'medium',
      category: 'User Story',
      subtasks,
      files: [],
      dueDate: '2026-12-24',
      assigneeIds: ['c1'],
    };

    expect(toTaskData(draft)).toEqual({
      title: 'Plan the sprint',
      description: '',
      status: 'todo',
      priority: 'medium',
      category: 'User Story',
      subtasks,
      files: [],
      due_date: '2026-12-24',
    });
  });
});
