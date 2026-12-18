import { DestroyRef, inject, Signal, signal } from '@angular/core';
import { CLOCK } from './clock';
import { localDate } from './local-date';

const CHECK_EVERY_MS = 60_000;

/**
 * Today's local date as `YYYY-MM-DD`, for a tab that stays open overnight. It looks at the clock
 * once a minute instead of sleeping until midnight: such a timer stands still while the computer
 * sleeps and would fire hours late. Readers are notified only when the date has changed.
 * Call it in an injection context.
 */
export function injectToday(): Signal<string> {
  const clock = inject(CLOCK);
  const today = signal(localDate(clock()));
  const timer = setInterval(() => today.set(localDate(clock())), CHECK_EVERY_MS);
  inject(DestroyRef).onDestroy(() => clearInterval(timer));
  return today.asReadonly();
}
