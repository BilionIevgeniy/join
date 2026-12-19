import { describe, expect, it } from 'vitest';
import { DataError, messageFor } from './data-error';

describe('messageFor', () => {
  const messages = { gone: 'It no longer exists.' };

  it('finds the message of the code', () => {
    expect(messageFor(new DataError('gone', null), messages)).toBe('It no longer exists.');
  });

  it.each([new DataError('unknown', null), new Error('offline'), null])(
    'has none for any other error',
    (err) => {
      expect(messageFor(err, messages)).toBeUndefined();
    },
  );
});
