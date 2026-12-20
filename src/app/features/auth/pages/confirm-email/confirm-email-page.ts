import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormRoot } from '@angular/forms/signals';
import { RoutesEnum } from '@core/navigation/route-paths';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';
import { PASSWORD_RULE } from '@shared/util/password-rule';
import { provideMailLinkRepository } from '../../data-access/mail-link.repository';
import { MailLinkStore } from '../../data-access/mail-link.store';
import { passwordSchema } from '../../domain/new-password-form';
import { AuthCard, AuthField, CardLink } from '../../ui';
import { watchLinkToken } from '../link-token';

const LOGIN: CardLink = { label: 'Log in', route: `/${RoutesEnum.LOGIN}` };
const RESEND: CardLink = { label: 'Send a new email', route: `/${RoutesEnum.CHECK_INBOX}` };

/**
 * ConfirmEmailPage — opened from the mail after a sign-up. Only the form uses the link up, as
 * mail scanners open every link. It asks for the password, because the account may have one of
 * somebody who registered the address first: the one typed here counts.
 */
@Component({
  selector: 'app-confirm-email-page',
  imports: [AuthCard, AuthField, Button, FormError, FormRoot],
  providers: [provideMailLinkRepository(), MailLinkStore],
  templateUrl: './confirm-email-page.html',
  styleUrl: './confirm-email-page.scss',
})
export class ConfirmEmailPage {
  protected store = inject(MailLinkStore);
  protected readonly rule = PASSWORD_RULE;

  private model = signal({ password: '' });
  /** Why the last try failed, until the input changes. */
  protected refusal = linkedSignal<unknown, string | null>({
    source: this.model,
    computation: () => null,
  });
  protected form = form(this.model, passwordSchema, {
    submission: {
      action: async () => {
        this.refusal.set(null);
        this.refusal.set(await this.store.use('signup', this.model().password));
        return undefined;
      },
      onInvalid: (field) => field.password().focusBoundControl(),
    },
  });

  protected heading = computed(() => {
    if (this.store.isDone()) return 'Your address is confirmed';
    return this.store.isExpired() ? 'This link no longer works' : 'Confirm your email address';
  });
  protected links = computed(() => {
    if (this.store.isDone()) return this.store.isSomeoneElseHere() ? [] : [LOGIN];
    return this.store.hasToken() && !this.store.isExpired() ? [] : [RESEND, LOGIN];
  });

  constructor() {
    watchLinkToken((token) => {
      this.refusal.set(null);
      this.store.take(token);
    });
  }
}
