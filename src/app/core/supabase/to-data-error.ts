import { DataError, DataErrorCode } from '@shared/util/data-error';

/** Turns an error of the Supabase client into the app's own; the only code that reads its parts. */
export function toDataError(err: unknown): DataError {
  return err instanceof DataError ? err : new DataError(codeOf(err), err);
}

function codeOf(err: unknown): DataErrorCode {
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  const text = typeof message === 'string' ? message : '';
  // P0002: the task RPC found no row. PGRST116: an update with `.single()` changed none.
  if (code === 'P0002' || code === 'PGRST116') return 'gone';
  // RLS on `task_contacts` refuses a deleted contact (supabase/tests/deleted-assignee.test.ts).
  if (code === '42501' && text.includes('task_contacts')) return 'assignee-deleted';
  // The quota trigger raises a plain P0001, like other checks: only its message names it.
  if (text.startsWith('The demo board is full')) return 'demo-quota';
  return 'unknown';
}
