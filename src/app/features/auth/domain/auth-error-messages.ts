import { DataError, DataErrorCode } from '@shared/util/data-error';

type Messages = Partial<Record<DataErrorCode, string>>;

/**
 * Says "wrong password" only when the server said so: a request that never reached it must not
 * send the user hunting for a typo.
 */
const SIGN_IN: Messages = {
  network: 'Could not reach the server. Please try again.',
  'invalid-credentials': 'Email or password is incorrect.',
  'email-not-confirmed': 'Please confirm your email address first.',
  'rate-limited': 'Too many attempts. Please try again later.',
};
const DEMO: Messages = {
  'rate-limited': 'Too many demo sessions from this network. Please try again later.',
};
const SIGN_UP: Messages = {
  'email-taken': 'This email is already registered.',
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

function messageFor(err: unknown, messages: Messages): string | undefined {
  return err instanceof DataError ? messages[err.code] : undefined;
}
