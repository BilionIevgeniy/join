import { Contact } from './contact.model';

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
