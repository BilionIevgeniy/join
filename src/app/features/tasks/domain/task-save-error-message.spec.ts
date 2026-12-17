import { describe, expect, it } from 'vitest';
import { DELETED_ASSIGNEE_MESSAGE, taskSaveErrorMessage } from './task-save-error-message';

describe('taskSaveErrorMessage', () => {
  it('asks to remove an assignee that someone else deleted', () => {
    const err = {
      code: '42501',
      message: 'new row violates row-level security policy for table "task_contacts"',
    };

    expect(taskSaveErrorMessage(err, 'Failed to update task.')).toBe(DELETED_ASSIGNEE_MESSAGE);
  });

  it('keeps a refusal on another table behind the general message', () => {
    const err = {
      code: '42501',
      message: 'new row violates row-level security policy for table "tasks"',
    };

    expect(taskSaveErrorMessage(err, 'Failed to update task.')).toBe('Failed to update task.');
  });

  it('still names a full demo board', () => {
    const err = { code: 'P0001', message: 'The demo board is full (50 tasks)' };

    expect(taskSaveErrorMessage(err, 'Failed to create task.')).toContain('The demo board is full');
  });

  it.each([null, new Error('offline'), 'x'])('falls back to the general message', (err) => {
    expect(taskSaveErrorMessage(err, 'Failed to create task.')).toBe('Failed to create task.');
  });
});
