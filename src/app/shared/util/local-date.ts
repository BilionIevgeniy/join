/**
 * A date as `YYYY-MM-DD` in the user's own time zone. `toISOString()` gives the UTC date, which
 * in Germany is still yesterday until 01:00 or 02:00. "Now" moves to the CLOCK token in
 * feature 6 (context/features/plan/6.stores-repositories-data-contract.md).
 */
export function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
