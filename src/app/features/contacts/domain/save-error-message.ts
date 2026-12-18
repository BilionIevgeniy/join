import { DataError } from '@shared/util/data-error';

/** The message for a refused save: a full demo board says what to do, the rest is `fallback`. */
export function saveErrorMessage(err: unknown, fallback: string): string {
  return err instanceof DataError && err.code === 'demo-quota'
    ? 'The demo board is full. Delete a task, a file or a contact to add more.'
    : fallback;
}
