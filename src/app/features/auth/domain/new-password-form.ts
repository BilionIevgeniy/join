import { apply, required, schema, validate } from '@angular/forms/signals';
import { isPasswordAllowed, PASSWORD_RULE } from '@shared/util/password-rule';

/** The password the account gets. */
export const passwordSchema = schema<{ password: string }>((path) => {
  required(path.password, { message: 'Enter a password.' });
  validate(path.password, ({ value }) =>
    !value() || isPasswordAllowed(value())
      ? undefined
      : { kind: 'passwordRule', message: PASSWORD_RULE },
  );
});

/** A new password, typed twice. */
export const newPasswordSchema = schema<{ password: string; confirmation: string }>((path) => {
  apply(path, passwordSchema);
  required(path.confirmation, { message: 'Enter the password again.' });
  validate(path.confirmation, ({ value, valueOf }) =>
    !value() || value() === valueOf(path.password)
      ? undefined
      : { kind: 'passwordsMismatch', message: 'The passwords do not match.' },
  );
});
