import { messageFor } from '@shared/util/data-error';
import { PASSWORD_RULE } from '@shared/util/password-rule';
import { Messages, OFFLINE, TOO_MANY } from './auth-error-messages';

const MAIL: Messages = { network: OFFLINE, 'rate-limited': TOO_MANY };
const LINK: Messages = {
  ...MAIL,
  'link-expired': 'This link has expired or was used already.',
  'weak-password': PASSWORD_RULE,
  'same-password': 'This is your current password. Please choose another one.',
};

/** The last step of a link failed, and only that one. */
export const PROOF_FAILED =
  'Your password is saved, but your address could not be confirmed. Please try again.';

export function mailErrorMessage(err: unknown): string {
  return messageFor(err, MAIL) ?? 'The email could not be sent. Please try again.';
}

export function linkErrorMessage(err: unknown): string {
  return messageFor(err, LINK) ?? 'The password could not be saved. Please try again.';
}
