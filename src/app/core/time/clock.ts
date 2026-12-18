import { InjectionToken } from '@angular/core';

/** Gives the current time. Code that needs "now" asks this, so a test can fix it. */
export const CLOCK = new InjectionToken<() => Date>('CLOCK', {
  providedIn: 'root',
  factory: () => () => new Date(),
});
