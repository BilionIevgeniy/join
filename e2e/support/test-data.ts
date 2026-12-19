import { randomInt, randomUUID } from 'node:crypto';

/** A text no other run has used: the local database keeps what earlier runs have written. */
export function uniqueText(text: string): string {
  return `${text} ${randomUUID().slice(0, 8)}`;
}

export function uniqueEmail(name: string): string {
  return `${name.toLowerCase()}.${randomUUID().slice(0, 8)}@example.com`;
}

/** A last name of letters only: the forms and the database refuse digits in a name. */
export function uniqueLastName(): string {
  const letters = Array.from({ length: 8 }, () => String.fromCharCode(97 + randomInt(26)));
  return `Test${letters.join('')}`;
}

/** A due date a week from now as `YYYY-MM-DD`; the form refuses a date in the past. */
export function nextWeek(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return date.toISOString().slice(0, 10);
}
