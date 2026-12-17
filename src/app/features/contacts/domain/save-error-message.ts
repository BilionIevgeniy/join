/**
 * The message for a refused save. The database stops a demo board at its quota and names the
 * reason; every other error gets the caller's general message, never the raw one.
 */
export function saveErrorMessage(err: unknown, fallback: string): string {
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.startsWith('The demo board is full')
    ? 'The demo board is full. Delete a task, a file or a contact to add more.'
    : fallback;
}
