import { describe, expect, it } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { saveErrorMessage } from './save-error-message';

describe('saveErrorMessage', () => {
  it('tells a demo visitor what to do when the board is full', () => {
    expect(saveErrorMessage(new DataError('demo-quota', null), 'Failed to create task.')).toBe(
      'The demo board is full. Delete a task, a file or a contact to add more.',
    );
  });

  it('says that the email address is taken', () => {
    expect(saveErrorMessage(new DataError('duplicate-contact', null), 'Failed.')).toBe(
      'There is already a contact with this email address.',
    );
  });

  it.each([new DataError('unknown', null), new Error('offline'), null, 'x'])(
    'keeps every other error behind the general message',
    (err) => {
      expect(saveErrorMessage(err, 'Failed to create task.')).toBe('Failed to create task.');
    },
  );
});
