import { DataErrorCode, messageFor } from '@shared/util/data-error';

const MESSAGES: Partial<Record<DataErrorCode, string>> = {
  'email-not-proven':
    'Your email address is not confirmed yet. Confirm it with a new password, then invite.',
  'already-member': 'This person is already a member.',
  'too-many-invitations': 'This workspace has 20 open invitations. Withdraw one of them first.',
  'owner-cannot-leave': 'You own this workspace. Hand it over or delete it first.',
  'workspace-limit': 'You own 10 workspaces, which is the limit. Delete one or hand it over first.',
  gone: 'This person is no longer a member.',
  'not-owner': 'Only the owner can do this. The workspace may have a new owner.',
};

/** The message for a refused action on a workspace; anything unexpected shows `fallback`. */
export function workspaceErrorMessage(err: unknown, fallback: string): string {
  return messageFor(err, MESSAGES) ?? fallback;
}
