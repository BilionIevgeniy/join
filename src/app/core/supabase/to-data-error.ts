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

function databaseCodeOf(err: unknown): DataErrorCode {
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  const text = typeof message === 'string' ? message : '';
  // P0002: the task RPC found no row. PGRST116: an update with `.single()` changed none.
  if (code === 'P0002' || code === 'PGRST116') return 'gone';
  // Raised by `update_task_with_contacts` for an old `expected_version`.
  if (code === 'PT409') return 'conflict';
  // RLS on `task_contacts` refuses a deleted contact (supabase/tests/deleted-assignee.test.ts).
  if (code === '42501' && text.includes('task_contacts')) return 'assignee-deleted';
  // The quota trigger raises a plain P0001, like other checks: only its message names it.
  if (text.startsWith('The demo board is full')) return 'demo-quota';
  return 'unknown';
}
