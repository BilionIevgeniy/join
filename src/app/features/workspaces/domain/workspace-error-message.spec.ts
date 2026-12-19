import { describe, expect, it } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { workspaceErrorMessage } from './workspace-error-message';

describe('workspaceErrorMessage', () => {
  it('says why an invitation was refused', () => {
    const err = new DataError('already-member', null);

    expect(workspaceErrorMessage(err, 'Failed.')).toBe('This person is already a member.');
  });

  it.each([new DataError('unknown', null), new Error('offline'), null])(
    'keeps every other error behind the general message',
    (err) => {
      expect(workspaceErrorMessage(err, 'Failed.')).toBe('Failed.');
    },
  );
});
