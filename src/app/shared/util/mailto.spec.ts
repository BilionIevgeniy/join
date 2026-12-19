import { describe, expect, it } from 'vitest';
import { mailto } from './mailto';

describe('mailto', () => {
  it('links to the address', () => {
    expect(mailto('anna@example.com')).toBe('mailto:anna@example.com');
  });

  it('adds no field to the mail, whatever the address holds', () => {
    const link = new URL(mailto('anna@example.com?bcc=spy@example.org&subject=x'));

    expect(link.search).toBe('');
    expect(decodeURIComponent(link.pathname)).toBe(
      'anna@example.com?bcc=spy@example.org&subject=x',
    );
  });
});
