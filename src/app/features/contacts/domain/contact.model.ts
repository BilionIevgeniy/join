export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  /** `null` only for the "Guest" contact of a demo (anonymous) user. */
  email: string | null;
  /** `null` for a contact created by a sign-up, which does not ask for it. */
  phone: string | null;
  /** Hex color of the avatar circle, generated once and stored. */
  color: string;
  /** One capital letter per name, stored. */
  initials: string;
  /** The account this contact belongs to; set only by the sign-up trigger in the database. */
  authUserId: string | null;
}

/** What the user fills in; the repository adds the initials and the color. */
export interface ContactDraft {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

export type ContactMode = 'add' | 'edit';
