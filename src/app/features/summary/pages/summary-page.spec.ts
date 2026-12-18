import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '@core/time/clock';
import { AuthService, GREETING_INTRO_SESSION_KEY } from '@features/auth';
import { TaskService } from '@features/tasks';
import { SummaryPage } from './summary-page';

describe('SummaryPage', () => {
  let hour: number;

  beforeEach(() => {
    sessionStorage.setItem(GREETING_INTRO_SESSION_KEY, 'true');
    hour = 9;
    const count = signal(0);
    TestBed.configureTestingModule({
      providers: [
        { provide: CLOCK, useValue: () => new Date(2026, 11, 18, hour) },
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        {
          provide: TaskService,
          useValue: {
            todoCount: count,
            doneCount: count,
            urgentCount: count,
            totalTasks: count,
            inProgressCount: count,
            awaitingCount: count,
            upcomingDeadline: signal('2026-12-20'),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    sessionStorage.removeItem(GREETING_INTRO_SESSION_KEY);
  });

  async function pageText(): Promise<string> {
    const fixture = TestBed.createComponent(SummaryPage);
    await fixture.whenStable();
    return fixture.nativeElement.textContent;
  }

  // Midnight UTC is still the day before in New York.
  it.each(['America/New_York', 'Europe/Berlin'])(
    'shows the due date itself in %s',
    async (zone) => {
      vi.stubEnv('TZ', zone);
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);

      expect(await pageText()).toContain('December 20, 2026');
    },
  );

  it('greets by the time of the clock', async () => {
    expect(await pageText()).toContain('Good morning');

    hour = 13;
    expect(await pageText()).toContain('Good afternoon');
  });
});
