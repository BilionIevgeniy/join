import { describe, expect, it } from 'vitest';
import { saveErrorMessage } from './save-error-message';

describe('saveErrorMessage', () => {
  it.each(['The demo board is full (3 MB of files)', 'The demo board is full (50 tasks)'])(
    'tells a demo visitor what to do: %s',
    (message) => {
      expect(saveErrorMessage({ code: 'P0001', message }, 'Failed to create task.')).toBe(
        'The demo board is full. Delete a task, a file or a contact to add more.',
      );
    },
  );

  it.each([{ message: 'permission denied for table tasks' }, new Error('offline'), null, 'x'])(
    'keeps every other error behind the general message',
    (err) => {
      expect(saveErrorMessage(err, 'Failed to create task.')).toBe('Failed to create task.');
    },
  );
});
