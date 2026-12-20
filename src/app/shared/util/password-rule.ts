/** What a refused password is told, in every form that sets one. */
export const PASSWORD_RULE =
  'At least 8 characters, with an upper and a lower case letter, a digit and a special character.';

/**
 * The symbols Supabase Auth counts as special characters (`password_requirements` in
 * `supabase/config.jsonc`). Any other character is allowed too, but does not count as one.
 */
const SYMBOLS = `!@#$%^&*()_+-=[]{};'\\:"|<>?,./\`~`;

/** Mirrors the rule of the server, which decides: the longest password there is 72 bytes. */
export function isPasswordAllowed(password: string): boolean {
  return (
    password.length >= 8 &&
    new TextEncoder().encode(password).length <= 72 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    [...password].some((character) => SYMBOLS.includes(character))
  );
}
