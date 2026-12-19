/**
 * A link that writes to one address. Somebody else may have entered it: unencoded, an address like
 * `a@b.de?bcc=c@d.de` would add a hidden recipient to the mail.
 */
export function mailto(address: string): string {
  return `mailto:${encodeURIComponent(address).replace('%40', '@')}`;
}
