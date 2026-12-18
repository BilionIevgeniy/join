/**
 * Why a request to the backend failed, as far as the app treats it differently:
 * - `gone`: someone else deleted the row
 * - `assignee-deleted`: a contact picked for a task no longer exists
 * - `demo-quota`: the demo board has reached its limit
 * - `unknown`: everything else; the user sees the general message of the action
 */
export type DataErrorCode = 'gone' | 'assignee-deleted' | 'demo-quota' | 'unknown';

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
