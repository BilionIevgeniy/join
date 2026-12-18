/** The account behind the session, with or without a loaded contact. */
export interface Account {
  id: string;
  /** A demo visitor, signed in without an email address. */
  isAnonymous: boolean;
}

/** What a new user fills in; the database creates their contact from the names. */
export interface SignUpDraft {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}
