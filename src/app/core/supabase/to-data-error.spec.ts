import { describe, expect, it } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { toDataError } from './to-data-error';

describe('toDataError', () => {
  it.each([
    ['P0002', 'task 1 not found', 'gone'],
    ['PGRST116', 'Cannot coerce the result to a single JSON object', 'gone'],
    [
      '42501',
      'new row violates row-level security policy for table "task_contacts"',
      'assignee-deleted',
    ],
    ['42501', 'new row violates row-level security policy for table "tasks"', 'unknown'],
    ['P0001', 'The demo board is full (3 MB of files)', 'demo-quota'],
    ['P0001', 'The demo board is full (50 tasks)', 'demo-quota'],
    ['P0001', 'The name is not valid', 'unknown'],
  ])('reads %s "%s" as %s', (code, message, expected) => {
    expect(toDataError({ code, message }).code).toBe(expected);
  });

  it.each([new Error('offline'), null, undefined, 'x'])('reads anything else as unknown', (err) => {
    expect(toDataError(err).code).toBe('unknown');
  });

  it('keeps the original error for the log, and out of the message', () => {
    const err = { code: '23514', message: 'violates check constraint "contacts_phone_valid"' };

    expect(toDataError(err).cause).toBe(err);
    expect(toDataError(err).message).not.toContain('contacts_phone_valid');
  });

  it('leaves an error that is already mapped as it is', () => {
    const err = new DataError('gone', null);

    expect(toDataError(err)).toBe(err);
  });
});
