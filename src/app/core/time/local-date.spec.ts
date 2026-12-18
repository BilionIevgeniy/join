import { describe, expect, it } from 'vitest';
import { localDate } from './local-date';

describe('localDate', () => {
  it('gives the local calendar date, with leading zeros', () => {
    expect(localDate(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
  });

  it('stays on the local day just after midnight, when the UTC date is still the day before', () => {
    const justAfterMidnight = new Date(2026, 6, 1, 0, 15);

    expect(localDate(justAfterMidnight)).toBe('2026-07-01');
  });
});
