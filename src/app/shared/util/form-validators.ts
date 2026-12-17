import { FormGroup, ValidatorFn, Validators } from '@angular/forms';

/**
 * True when the named control exists, has been touched, and is currently invalid.
 * Used by templates to show a field's error state only after the user has interacted with it.
 */
export function isFieldInvalid(form: FormGroup, field: string): boolean {
  const control = form.get(field);
  return !!(control && control.touched && control.invalid);
}

/** Shared validators for an email field — required, and a standard `local@domain.tld` shape. */
export const EMAIL_VALIDATORS: ValidatorFn[] = [
  Validators.required,
  // The longest address the database accepts (`contacts_email_valid`).
  Validators.maxLength(254),
  Validators.pattern(/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/),
];

/** Shared validators for a password field — required, 8+ chars, mixed case, and a symbol. */
export const PASSWORD_VALIDATORS: ValidatorFn[] = [
  Validators.required,
  Validators.minLength(8),
  Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[^a-zA-Z0-9]).+$/),
];

/**
 * A name in any alphabet: letters with their accents, spaces, hyphens, apostrophes and dots
 * (José, O'Brien, Łukasz, 't Hooft, Jr.), with at least one letter. No digits and no markup.
 */
export const NAME_PATTERN = /^\s*['’]?\p{L}[\p{L}\p{M}\s'’.-]*$/u;

/**
 * Shared validators for a person's name field — required, 2–50 chars, {@link NAME_PATTERN}.
 * The database refuses only what is longer or contains `<` or `>` (`contacts_first_name_valid`),
 * so every name the form accepts is saved.
 */
export const NAME_VALIDATORS: ValidatorFn[] = [
  Validators.required,
  Validators.minLength(2),
  Validators.maxLength(50),
  Validators.pattern(NAME_PATTERN),
];
