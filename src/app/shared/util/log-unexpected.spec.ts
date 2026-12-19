import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from './data-error';
import { logUnexpected } from './log-unexpected';

describe('logUnexpected', () => {
  const log = vi.fn();

  beforeEach(() => {
    log.mockClear();
    vi.spyOn(console, 'error').mockImplementation(log);
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([new DataError('unknown', null), new Error('broken'), 'no contact'])(
    'logs an error nobody expected',
    (err) => {
      logUnexpected('signIn', err);

      expect(log).toHaveBeenCalledExactlyOnceWith('signIn failed:', err);
    },
  );

  it('keeps a refusal that the user can read and correct out of the log', () => {
    logUnexpected('signIn', new DataError('invalid-credentials', null));

    expect(log).not.toHaveBeenCalled();
  });
});
