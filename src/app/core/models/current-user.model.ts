/** The signed-in user as the header and the greeting show them: their own row of `contacts`. */
export interface CurrentUser {
  id: string;
  first_name: string;
  last_name: string;
  /** Hex color of the avatar circle. */
  color: string;
  initials: string;
}
