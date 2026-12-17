/**
 * The A–Z section of a contact: the first letter of the first name, as one capital. It skips a
 * leading apostrophe ('t Hooft) and counts a letter outside the basic plane (𠮷) as one.
 */
export function groupLetter(firstName: string): string {
  const letter = firstName.match(/\p{L}/u)?.[0];
  return letter ? (Array.from(letter.toUpperCase())[0] ?? letter) : '#';
}
