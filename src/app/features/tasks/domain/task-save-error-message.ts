import { saveErrorMessage } from '@features/contacts';

export const DELETED_ASSIGNEE_MESSAGE =
  'An assigned contact no longer exists. Remove it and save again.';

/**
 * The message for a refused task save. When someone else deleted an assigned contact, the
 * database refuses the assignment (RLS on `task_contacts`, code 42501, proven in
 * supabase/tests/deleted-assignee.test.ts). The form keeps the input, so the user can remove
 * the contact and save again; a reload would lose what they typed.
 */
export function taskSaveErrorMessage(err: unknown, fallback: string): string {
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  const isRefusedAssignment =
    code === '42501' && typeof message === 'string' && message.includes('task_contacts');
  return isRefusedAssignment ? DELETED_ASSIGNEE_MESSAGE : saveErrorMessage(err, fallback);
}
