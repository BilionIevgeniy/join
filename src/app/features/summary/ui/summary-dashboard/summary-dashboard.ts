import { Component, OnInit, input, output, signal, ChangeDetectionStrategy } from '@angular/core';
import { GREETING_INTRO_SESSION_KEY } from '@features/auth';
import { SummaryTile } from '../summary-tile/summary-tile';
import { SummaryDeadlineTile } from '../summary-deadline-tile/summary-deadline-tile';

export const GREETING_INTRO_HOLD_MS = 1500;
export const GREETING_INTRO_TRANSITION_MS = 400;

/**
 * SummaryDashboard — presentational dashboard of task-count tiles and the greeting header.
 * Plays a one-time greeting animation on the first visit per browser session.
 */
@Component({
  selector: 'app-summary-dashboard',
  imports: [SummaryTile, SummaryDeadlineTile],
  templateUrl: './summary-dashboard.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './summary-dashboard.scss',
})
export class SummaryDashboard implements OnInit {
  // ─── INPUTS ───────────────────────────────────────────────
  userName = input<string>('');
  greeting = input<string>('');

  todoCount = input<number>(0);
  doneCount = input<number>(0);
  urgentCount = input<number>(0);
  /** A date as `YYYY-MM-DD`. */
  deadline = input<string | null>(null);
  boardCount = input<number>(0);
  inProgressCount = input<number>(0);
  awaitingCount = input<number>(0);

  // ─── OUTPUTS ──────────────────────────────────────────────
  tileClicked = output<void>();

  // ─── STATE ────────────────────────────────────────────────
  showGreetingIntro = signal(false);
  greetingIntroLeaving = signal(false);

  // ─── LIFECYCLE ────────────────────────────────────────────

  ngOnInit(): void {
    if (sessionStorage.getItem(GREETING_INTRO_SESSION_KEY)) return;
    sessionStorage.setItem(GREETING_INTRO_SESSION_KEY, 'true');

    this.showGreetingIntro.set(true);

    setTimeout(() => this.greetingIntroLeaving.set(true), GREETING_INTRO_HOLD_MS);
    setTimeout(
      () => this.showGreetingIntro.set(false),
      GREETING_INTRO_HOLD_MS + GREETING_INTRO_TRANSITION_MS,
    );
  }
}
