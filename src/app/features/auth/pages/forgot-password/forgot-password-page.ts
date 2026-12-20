import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormRoot } from '@angular/forms/signals';
import { RoutesEnum } from '@core/navigation/route-paths';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';
import { provideMailLinkRepository } from '../../data-access/mail-link.repository';
import { MailRequestStore } from '../../data-access/mail-request.store';
import { emailFormSchema } from '../../domain/email-form';
import { AuthCard, AuthField, CardLink } from '../../ui';

/** ForgotPasswordPage — asks for a mail with a link to a new password. */
@Component({
  selector: 'app-forgot-password-page',
  imports: [AuthCard, AuthField, Button, FormError, FormRoot],
  providers: [provideMailLinkRepository(), MailRequestStore],
  templateUrl: './forgot-password-page.html',
  styleUrl: './forgot-password-page.scss',
})
export class ForgotPasswordPage {
  protected store = inject(MailRequestStore);
  protected readonly links: CardLink[] = [
    { label: 'Back to the login', route: `/${RoutesEnum.LOGIN}` },
  ];

  private model = signal({ email: '' });
  /** Why the last request failed, until the address changes. */
  protected refusal = linkedSignal<unknown, string | null>({
    source: this.model,
    computation: () => null,
  });
  /** This address got a mail a moment ago. */
  protected isWaiting = computed(() => this.store.waitingFor() === this.model().email);
  protected form = form(this.model, emailFormSchema, {
    submission: {
      action: async () => {
        if (this.isWaiting()) return undefined;
        this.refusal.set(null);
        this.refusal.set(await this.store.requestReset(this.model().email));
        return undefined;
      },
      onInvalid: (field) => field.email().focusBoundControl(),
    },
  });
}
