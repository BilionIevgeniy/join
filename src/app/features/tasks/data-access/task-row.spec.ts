import { describe, expect, it } from 'vitest';
import { Contact } from '@features/contacts';
import { normalizeTask, taskFromSavedRow, TaskRowWithContacts } from './task-row';

const row: TaskRowWithContacts = {
  id: 't1',
  title: 'Plan the sprint',
  description: null,
  status: 'inProgress',
  priority: 'urgent',
  category: 'User Story',
  due_date: null,
  subtasks: [{ id: 's1', title: 'Estimate', done: false }],
  files: [],
  created_at: null,
  owner_id: null,
  is_demo: false,
  assigned_contacts: [],
};

describe('normalizeTask', () => {
  it('turns nullable text columns into empty strings', () => {
    const task = normalizeTask(row);

    expect(task.description).toBe('');
    expect(task.due_date).toBe('');
    expect(task.created_at).toBe('');
  });

  it('keeps the values and the jsonb arrays of the row', () => {
    const task = normalizeTask({ ...row, description: 'Pick stories', due_date: '2026-12-24' });

    expect(task).toMatchObject({
      id: 't1',
      status: 'inProgress',
      priority: 'urgent',
      description: 'Pick stories',
      due_date: '2026-12-24',
      subtasks: [{ id: 's1', title: 'Estimate', done: false }],
      files: [],
      assigned_contacts: [],
    });
  });

  it('does not pass database-only columns on to the app', () => {
    expect(normalizeTask(row)).not.toHaveProperty('is_demo');
    expect(normalizeTask(row)).not.toHaveProperty('owner_id');
  });
});

describe('taskFromSavedRow', () => {
  it('takes the assignees the user picked from the loaded contacts', () => {
    const emil = { id: 'c1', first_name: 'Emil' } as Contact;
    // The RPC returns the plain row; the joined assignees come from the picked ids.
    const task = taskFromSavedRow({ ...row }, ['c1', 'not-loaded'], { c1: emil });

    expect(task.id).toBe('t1');
    expect(task.assigned_contacts).toEqual([{ contact: emil }]);
  });
});
