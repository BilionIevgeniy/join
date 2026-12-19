// No runtime imports: the integration tests load this file outside the Angular build
// (supabase/tests/registered.test.ts).

/**
 * One capital letter per name. The capital form of one letter can be two (`ß` → `SS`), and the
 * database allows two initials in all. Mirrors `private.initials` in `supabase/migrations/`.
 */
export function generateInitials(firstName: string, lastName: string): string {
  // Code points, like Postgres `left()`: a letter outside the basic plane (𠮷) is one character
  // in the database but two UTF-16 units here, and half of it cannot be saved.
  const first = (text: string) => Array.from(text ?? '')[0] ?? '';
  const initial = (name: string) => first(first(name).toUpperCase());
  return `${initial(firstName)}${initial(lastName)}`;
}

export function generateAvatarColor(name: string): string {
  const colors = [
    '#FF7A00',
    '#FF5EB3',
    '#6E52FF',
    '#9327FF',
    '#00BEE8',
    '#1FD7C1',
    '#FF745E',
    '#FFA35E',
  ];
  // An empty name has no first letter (`NaN`) and gets the first color.
  return colors[(name.charCodeAt(0) || 0) % colors.length];
}
