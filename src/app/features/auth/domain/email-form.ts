import { maxLength, pattern, required, schema } from '@angular/forms/signals';
import { EMAIL_PATTERN } from '@shared/util/form-validators';

/** A form that asks for the address of an account. */
export const emailFormSchema = schema<{ email: string }>((path) => {
  required(path.email, { message: 'Enter your email address.' });
  maxLength(path.email, 254, { message: 'At most 254 characters.' });
  pattern(path.email, EMAIL_PATTERN, {
    message: 'Enter a valid email address, such as name@example.com.',
  });
});
