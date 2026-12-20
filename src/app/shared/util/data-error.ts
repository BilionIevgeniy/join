/**
 * Why a request to the backend failed, as far as the app treats it differently:
 * - `gone`: someone else deleted the row
 * - `conflict`: someone else changed the task since it was opened
 * - `assignee-deleted`: a contact picked for a task no longer exists
 * - `duplicate-contact`: the workspace has a contact with this email address
 * - `email-not-proven`: the user has to confirm their own address first
 * - `already-member`, `too-many-invitations`, `owner-cannot-leave`: the workspace refused it
 * - `workspace-limit`: the user owns as many workspaces as one account can
 * - `not-owner`: only the owner may do it, and the user is not the owner (any more)
 * - `demo-quota`: the demo board has reached its limit
 * - `network`: a sign-in or sign-up request never reached the server
 * - `rate-limited`: too many sign-in requests from this network
 * - `invalid-credentials`, `email-not-confirmed`, `email-taken`: the account refused it
 * - `weak-password`, `same-password`: the account refused the new password
 * - `link-expired`: the link from a mail is too old or was used already
 * - `mail-just-sent`: no mail went out: the address got one a moment ago, or too many were sent
 * - `unknown`: everything else; the user sees the general message of the action
 */
export type DataErrorCode =
  | 'gone'
  | 'conflict'
  | 'assignee-deleted'
  | 'duplicate-contact'
  | 'email-not-proven'
  | 'already-member'
  | 'too-many-invitations'
  | 'owner-cannot-leave'
  | 'workspace-limit'
  | 'not-owner'
  | 'demo-quota'
  | 'network'
  | 'rate-limited'
  | 'invalid-credentials'
  | 'email-not-confirmed'
  | 'email-taken'
  | 'weak-password'
  | 'same-password'
  | 'link-expired'
  | 'mail-just-sent'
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

/** The message of a feature for an expected refusal, or `undefined` for any other error. */
export function messageFor(
  err: unknown,
  messages: Partial<Record<DataErrorCode, string>>,
): string | undefined {
  return err instanceof DataError ? messages[err.code] : undefined;
}
