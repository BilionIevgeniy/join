import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { DataError, DataErrorCode } from '@shared/util/data-error';

/** Turns an error of the Supabase client into the app's own; the only code that reads its parts. */
export function toDataError(err: unknown): DataError {
  if (err instanceof DataError) return err;
  return new DataError(authCodeOf(err) ?? databaseCodeOf(err), err);
}

function authCodeOf(err: unknown): DataErrorCode | undefined {
  // auth-js reports a failed request (offline, HTTP 5xx) as a retryable fetch error.
  if (isAuthRetryableFetchError(err)) return 'network';
  if (!isAuthApiError(err)) return undefined;
  if (err.status === 429) return 'rate-limited';
  switch (err.code) {
    case 'invalid_credentials':
      return 'invalid-credentials';
    case 'email_not_confirmed':
      return 'email-not-confirmed';
    case 'user_already_exists':
    case 'email_exists':
      return 'email-taken';
    default:
      return 'unknown';
  }
}

/** The codes that mean one thing, whatever the message says. */
const DATABASE_CODES: Record<string, DataErrorCode> = {
  // The row was not found: raised by a function, or an update with `.single()` that changed none.
  P0002: 'gone',
  PGRST116: 'gone',
  // Raised by `update_task_with_contacts` for an old `expected_version`.
  PT409: 'conflict',
  // The only unique value a user can repeat is the email of a contact.
  '23505': 'duplicate-contact',
  // Rules of the workspaces (migrations `invitations` and `workspace_management`).
  JN001: 'email-not-proven',
  JN002: 'already-member',
  JN003: 'too-many-invitations',
  JN004: 'owner-cannot-leave',
  JN005: 'workspace-limit',
};

function databaseCodeOf(err: unknown): DataErrorCode {
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && code in DATABASE_CODES) return DATABASE_CODES[code];
  const text = typeof message === 'string' ? message : '';
  // RLS on `task_contacts` refuses a deleted contact (supabase/tests/deleted-assignee.test.ts), or
  // the foreign key does when it is deleted during the save.
  if ((code === '42501' || code === '23503') && text.includes('task_contacts')) {
    return 'assignee-deleted';
  }
  // The quota trigger raises a plain P0001, like other checks: only its message names it.
  if (text.startsWith('The demo board is full')) return 'demo-quota';
  return 'unknown';
}
