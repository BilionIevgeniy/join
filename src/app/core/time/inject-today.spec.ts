import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from './clock';
import { injectToday } from './inject-today';

describe('injectToday', () => {
  let now: Date;

  beforeEach(() => {
    vi.useFakeTimers();
    now = new Date(2026, 11, 31, 23, 59, 30);
    TestBed.configureTestingModule({ providers: [{ provide: CLOCK, useValue: () => now }] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('moves on to the next day while the tab stays open', () => {
    const today = TestBed.runInInjectionContext(injectToday);
    expect(today()).toBe('2026-12-31');

    now = new Date(2027, 0, 1, 0, 0, 30);
    vi.advanceTimersByTime(60_000);

    expect(today()).toBe('2027-01-01');
  });

  it('stops its timer with the injector that started it', () => {
    TestBed.runInInjectionContext(injectToday);
    expect(vi.getTimerCount()).toBe(1);

    TestBed.resetTestingModule();

    expect(vi.getTimerCount()).toBe(0);
  });
});
