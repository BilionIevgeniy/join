import { saveErrorMessage } from '@features/contacts';
import { DataError } from '@shared/util/data-error';

export const DELETED_ASSIGNEE_MESSAGE =
  'An assigned contact no longer exists. Remove it and save again.';

/**
 * The message for a refused task save. When someone else deleted an assigned contact, the form
 * keeps the input, so the user can remove the contact and save again; a reload would lose what
 * they typed.
 */
export function taskSaveErrorMessage(err: unknown, fallback: string): string {
  return err instanceof DataError && err.code === 'assignee-deleted'
    ? DELETED_ASSIGNEE_MESSAGE
    : saveErrorMessage(err, fallback);
}
