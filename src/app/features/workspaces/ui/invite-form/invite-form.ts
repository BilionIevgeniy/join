import { Component, effect, input, output, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, pattern, required } from '@angular/forms/signals';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';

/** InviteForm — asks for the email address to invite. The page sends it. */
@Component({
  selector: 'app-invite-form',
  imports: [Button, FormError, FormField, FormRoot],
  templateUrl: './invite-form.html',
  styleUrl: './invite-form.scss',
})
export class InviteForm {
  /** True while the invitation is on its way. */
  isSending = input<boolean>(false);
  /** Why the last address was refused. */
  refusal = input<string | null>(null);
  /** The address to invite. */
  invited = output<string>();

  private model = signal({ email: '' });
  /** The rules of the database (`workspace_invitations_email_valid`). */
  protected form = form(
    this.model,
    (path) => {
      required(path.email, { message: 'Enter an email address.' });
      maxLength(path.email, 254, { message: 'At most 254 characters.' });
      pattern(path.email, /^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/, {
        message: 'Enter a valid email address, such as name@example.com.',
      });
    },
    {
      submission: {
        action: async () => {
          if (!this.isSending()) this.invited.emit(this.model().email.trim());
          return undefined;
        },
        onInvalid: (field) => field.email().focusBoundControl(),
      },
    },
  );

  /** The user has changed the address, so the refusal is no longer about it. */
  edited = output<void>();

  constructor() {
    effect(() => {
      this.model();
      this.edited.emit();
    });
  }

  /** Empties the form once the invitation is sent; after an error the address stays. */
  clear(): void {
    this.form().reset({ email: '' });
  }
}
