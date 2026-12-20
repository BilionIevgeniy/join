import { DataErrorCode, messageFor } from '@shared/util/data-error';

export type Messages = Partial<Record<DataErrorCode, string>>;

export const OFFLINE = 'Could not reach the server. Please try again.';
export const TOO_MANY = 'Too many attempts. Please try again later.';

/**
 * Says "wrong password" only when the server said so: a request that never reached it must not
 * send the user hunting for a typo.
 */
const SIGN_IN: Messages = {
  network: OFFLINE,
  'invalid-credentials': 'Email or password is incorrect.',
  'email-not-confirmed': 'Please confirm your email address first.',
  'rate-limited': TOO_MANY,
};
const DEMO: Messages = {
  'rate-limited': 'Too many demo sessions from this network. Please try again later.',
};
const SIGN_UP: Messages = {
  'weak-password': 'Please choose a stronger password.',
  network: OFFLINE,
  'rate-limited': TOO_MANY,
  'mail-just-sent':
    'No email could be sent right now. Look in your inbox first, or try again later.',
  'email-taken': 'This email is already registered. Please log in instead.',
};
export function signInErrorMessage(err: unknown): string {
  return messageFor(err, SIGN_IN) ?? 'Sign-in failed. Please try again.';
}

export function demoErrorMessage(err: unknown): string {
  return messageFor(err, DEMO) ?? 'The demo could not be started. Please try again.';
}

export function signUpErrorMessage(err: unknown): string {
  return messageFor(err, SIGN_UP) ?? 'Registration failed.';
}
