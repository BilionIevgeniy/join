import { describe, expect, it } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { DELETED_ASSIGNEE_MESSAGE, taskSaveErrorMessage } from './task-save-error-message';

describe('taskSaveErrorMessage', () => {
  it('asks to remove an assignee that someone else deleted', () => {
    const err = new DataError('assignee-deleted', null);

    expect(taskSaveErrorMessage(err, 'Failed to update task.')).toBe(DELETED_ASSIGNEE_MESSAGE);
  });

  it('still names a full demo board', () => {
    const err = new DataError('demo-quota', null);

    expect(taskSaveErrorMessage(err, 'Failed to create task.')).toContain('The demo board is full');
  });

  it.each([new DataError('unknown', null), new Error('offline'), null, 'x'])(
    'falls back to the general message',
    (err) => {
      expect(taskSaveErrorMessage(err, 'Failed to create task.')).toBe('Failed to create task.');
    },
  );
});
