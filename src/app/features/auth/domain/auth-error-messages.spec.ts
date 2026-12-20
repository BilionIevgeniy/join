import { describe, expect, it } from 'vitest';
import { DataError, DataErrorCode } from '@shared/util/data-error';
import { demoErrorMessage, signInErrorMessage, signUpErrorMessage } from './auth-error-messages';

const error = (code: DataErrorCode) => new DataError(code, null);

describe('signInErrorMessage', () => {
  it.each([
    [error('invalid-credentials'), 'Email or password is incorrect.'],
    [error('network'), 'Could not reach the server. Please try again.'],
    [error('email-not-confirmed'), 'Please confirm your email address first.'],
    [error('rate-limited'), 'Too many attempts. Please try again later.'],
    [error('unknown'), 'Sign-in failed. Please try again.'],
    [new Error('Unexpected'), 'Sign-in failed. Please try again.'],
  ])('puts %s in plain words', (err, message) => {
    expect(signInErrorMessage(err)).toBe(message);
  });
});

describe('demoErrorMessage', () => {
  it('names the rate limit, which a visitor can wait out', () => {
    expect(demoErrorMessage(error('rate-limited'))).toBe(
      'Too many demo sessions from this network. Please try again later.',
    );
    expect(demoErrorMessage(error('unknown'))).toBe(
      'The demo could not be started. Please try again.',
    );
  });
});

describe('signUpErrorMessage', () => {
  it('names an email address that already has an account', () => {
    expect(signUpErrorMessage(error('email-taken'))).toBe(
      'This email is already registered. Please log in instead.',
    );
    expect(signUpErrorMessage(error('mail-just-sent'))).toContain('Look in your inbox first');
    expect(signUpErrorMessage(error('unknown'))).toBe('Registration failed.');
  });
});
