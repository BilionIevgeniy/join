import { DataErrorCode, messageFor } from '@shared/util/data-error';

const MESSAGES: Partial<Record<DataErrorCode, string>> = {
  'demo-quota': 'The demo board is full. Delete a task, a file or a contact to add more.',
  'duplicate-contact': 'There is already a contact with this email address.',
};

/** The message for a refused save: what the user can change themselves, else `fallback`. */
export function saveErrorMessage(err: unknown, fallback: string): string {
  return messageFor(err, MESSAGES) ?? fallback;
}
