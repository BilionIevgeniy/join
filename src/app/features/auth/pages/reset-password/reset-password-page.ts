import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormRoot } from '@angular/forms/signals';
import { RoutesEnum } from '@core/navigation/route-paths';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';
import { PASSWORD_RULE } from '@shared/util/password-rule';
import { provideMailLinkRepository } from '../../data-access/mail-link.repository';
import { MailLinkStore } from '../../data-access/mail-link.store';
import { newPasswordSchema } from '../../domain/new-password-form';
import { AuthCard, AuthField, CardLink } from '../../ui';
import { watchLinkToken } from '../link-token';

const LOGIN: CardLink = { label: 'Log in', route: `/${RoutesEnum.LOGIN}` };
const NEW_LINK: CardLink = { label: 'Send a new link', route: `/${RoutesEnum.FORGOT_PASSWORD}` };

/**
 * ResetPasswordPage — opened from the mail of "forgot password". The link is used up by the submit,
 * not by opening the page, and it signs nobody in.
 */
@Component({
  selector: 'app-reset-password-page',
  imports: [AuthCard, AuthField, Button, FormError, FormRoot],
  providers: [provideMailLinkRepository(), MailLinkStore],
  templateUrl: './reset-password-page.html',
  styleUrl: './reset-password-page.scss',
})
export class ResetPasswordPage {
  protected store = inject(MailLinkStore);
  protected readonly rule = PASSWORD_RULE;
  private model = signal({ password: '', confirmation: '' });
  /** Why the last try failed, until the input changes. */
  protected refusal = linkedSignal<unknown, string | null>({
    source: this.model,
    computation: () => null,
  });
  protected form = form(this.model, newPasswordSchema, {
    submission: {
      action: async () => {
        this.refusal.set(null);
        this.refusal.set(await this.store.use('recovery', this.model().password));
        return undefined;
      },
      onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
    },
  });

  protected heading = computed(() => {
    if (this.store.isDone()) return 'Your new password is saved';
    return this.store.isExpired() ? 'This link no longer works' : 'Choose a new password';
  });
  protected links = computed(() => {
    if (this.store.isDone()) return this.store.isSomeoneElseHere() ? [] : [LOGIN];
    return this.store.hasToken() && !this.store.isExpired() ? [] : [NEW_LINK, LOGIN];
  });

  constructor() {
    watchLinkToken((token) => {
      this.refusal.set(null);
      this.store.take(token);
    });
  }
}
