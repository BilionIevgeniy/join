// No runtime imports: the integration tests load this file outside the Angular build
// (supabase/tests/registered.test.ts).

/**
 * One capital letter per name. The capital form of one letter can be two (`ß` → `SS`), and the
 * database allows two initials in all. Mirrors `private.initials` in `supabase/migrations/`.
 */
export function generateInitials(firstName: string, lastName: string): string {
  const initial = (name: string) => name?.[0]?.toUpperCase()[0] ?? '';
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
  return colors[name.charCodeAt(0) % colors.length];
}
