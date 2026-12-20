import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthWeakPasswordError,
} from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { toDataError } from './to-data-error';

describe('toDataError', () => {
  it.each([
    ['P0002', 'task 1 not found', 'gone'],
    ['PGRST116', 'Cannot coerce the result to a single JSON object', 'gone'],
    ['23505', 'duplicate key value violates "contacts_email_per_workspace"', 'duplicate-contact'],
    [
      '23503',
      'insert or update on table "task_contacts" violates foreign key constraint',
      'assignee-deleted',
    ],
    ['JN001', 'The inviter has not confirmed their email address', 'email-not-proven'],
    ['JN002', 'This person is already a member', 'already-member'],
    ['JN003', 'The workspace has 20 open invitations', 'too-many-invitations'],
    ['JN004', 'The owner cannot leave the workspace', 'owner-cannot-leave'],
    ['JN005', 'You own 10 workspaces', 'workspace-limit'],
    ['PT409', 'task 1 was changed by someone else', 'conflict'],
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

  it.each([
    [new AuthRetryableFetchError('Failed to fetch', 0), 'network'],
    [
      new AuthApiError('Request rate limit reached', 429, 'over_request_rate_limit'),
      'rate-limited',
    ],
    [
      new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
      'invalid-credentials',
    ],
    [new AuthApiError('Email not confirmed', 400, 'email_not_confirmed'), 'email-not-confirmed'],
    [new AuthApiError('User already registered', 422, 'user_already_exists'), 'email-taken'],
    [new AuthWeakPasswordError('Password should contain', 422, ['characters']), 'weak-password'],
    [new AuthApiError('New password should be different', 422, 'same_password'), 'same-password'],
    [new AuthApiError('Email link is invalid or has expired', 403, 'otp_expired'), 'link-expired'],
    [new AuthApiError('Once every 60 s', 429, 'over_email_send_rate_limit'), 'mail-just-sent'],
    [new AuthApiError('Signups not allowed', 422, 'signup_disabled'), 'unknown'],
  ])('reads the auth error "%s" as %s', (err, expected) => {
    expect(toDataError(err).code).toBe(expected);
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
