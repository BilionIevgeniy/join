import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LongDatePipe } from './long-date-pipe';

describe('LongDatePipe', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(['America/New_York', 'Pacific/Auckland'])('shows the same day in %s', (zone) => {
    vi.stubEnv('TZ', zone);
    const pipe = TestBed.runInInjectionContext(() => new LongDatePipe());

    expect(pipe.transform('2026-12-24')).toBe('December 24, 2026');
  });

  it('shows nothing for a task without a due date', () => {
    const pipe = TestBed.runInInjectionContext(() => new LongDatePipe());

    expect(pipe.transform(null)).toBe('');
  });
});
