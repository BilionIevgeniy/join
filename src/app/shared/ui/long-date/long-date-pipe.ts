import { inject, LOCALE_ID, Pipe, PipeTransform } from '@angular/core';

/**
 * Shows a date without a time (`2026-12-24`) as "December 24, 2026". The string is read and
 * written in UTC, so no time zone shifts the day. Angular's `DatePipe` would do the same, but
 * puts 12 kB of date formatting into the initial bundle.
 */
@Pipe({ name: 'longDate' })
export class LongDatePipe implements PipeTransform {
  private format = new Intl.DateTimeFormat(inject(LOCALE_ID), {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

  transform(date: string | null): string {
    return date ? this.format.format(new Date(date)) : '';
  }
}
