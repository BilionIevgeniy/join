import { DataError } from './data-error';

/**
 * Logs an error nobody expected. A refusal the app knows by its code, such as a wrong password,
 * is an answer to the user and no fault of the app: in the log it would hide the real ones.
 */
export function logUnexpected(operation: string, err: unknown): void {
  if (err instanceof DataError && err.code !== 'unknown') return;
  // eslint-disable-next-line no-console -- until the Logger of feature 13 (context/features/plan/13.data-states-errors-monitoring.md)
  console.error(`${operation} failed:`, err);
}
