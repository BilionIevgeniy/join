/**
 * Why a request to the backend failed, as far as the app treats it differently:
 * - `gone`: someone else deleted the row
 * - `conflict`: someone else changed the task since it was opened
 * - `assignee-deleted`: a contact picked for a task no longer exists
 * - `demo-quota`: the demo board has reached its limit
 * - `network`: a sign-in or sign-up request never reached the server
 * - `rate-limited`: too many sign-in requests from this network
 * - `invalid-credentials`, `email-not-confirmed`, `email-taken`: the account refused it
 * - `unknown`: everything else; the user sees the general message of the action
 */
export type DataErrorCode =
  | 'gone'
  | 'conflict'
  | 'assignee-deleted'
  | 'demo-quota'
  | 'network'
  | 'rate-limited'
  | 'invalid-credentials'
  | 'email-not-confirmed'
  | 'email-taken'
  | 'unknown';

/**
 * The only error a repository throws (ADR 0011). Code that shows a message reads the `code`;
 * the original error is the `cause`, for the log only.
 */
export class DataError extends Error {
  constructor(
    readonly code: DataErrorCode,
    cause: unknown,
  ) {
    super(`Request failed: ${code}`, { cause });
    this.name = 'DataError';
  }
}
