import { Contact } from '../models/contact.model';

/**
 * Whether the signed-in user may edit a contact: a contact without an account, or their own.
 * Mirrors the update policy on `contacts`; the database is the guard, this only hides the button.
 * A demo visitor's own "Guest" contact has no email and no last name, which the contact form
 * requires, so it is not editable (converting a demo account is feature 9).
 */
export function canEditContact(
  contact: Contact,
  authUserId: string | null,
  isGuest = false,
): boolean {
  if (contact.auth_user_id === null) return true;
  return contact.auth_user_id === authUserId && !isGuest;
}

/**
 * Whether a contact may be deleted: only one without an account. Mirrors the delete policy;
 * deleting one's own account is feature 9 (context/features/plan/9.auth-and-account-settings.md).
 */
export function canDeleteContact(contact: Contact): boolean {
  return contact.auth_user_id === null;
}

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
