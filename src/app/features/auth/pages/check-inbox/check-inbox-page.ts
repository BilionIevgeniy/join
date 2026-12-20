import { Location } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormRoot } from '@angular/forms/signals';
import { RoutesEnum } from '@core/navigation/route-paths';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';
import { provideMailLinkRepository } from '../../data-access/mail-link.repository';
import { MailRequestStore } from '../../data-access/mail-request.store';
import { emailFormSchema } from '../../domain/email-form';
import { AuthCard, AuthField, CardLink } from '../../ui';

/**
 * CheckInboxPage — after the sign-up: the account waits for its confirmation, which can be sent
 * again. The text fits an address that has an account already, as nobody is told which it is.
 */
@Component({
  selector: 'app-check-inbox-page',
  imports: [AuthCard, AuthField, Button, FormError, FormRoot],
  providers: [provideMailLinkRepository(), MailRequestStore],
  templateUrl: './check-inbox-page.html',
  styleUrl: './check-inbox-page.scss',
})
export class CheckInboxPage {
  protected store = inject(MailRequestStore);
  protected readonly links: CardLink[] = [
    { label: 'Log in', route: `/${RoutesEnum.LOGIN}` },
    { label: 'Set a new password', route: `/${RoutesEnum.FORGOT_PASSWORD}` },
  ];

  private arrival = arrivalFrom(inject(Location).getState());
  /** The address from the sign-up or the login; the browser keeps it over a reload. */
  protected readonly email = this.arrival.email;
  private model = signal({ email: this.email });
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
        this.refusal.set(await this.store.requestConfirmation(this.model().email));
        return undefined;
      },
      onInvalid: (field) => field.email().focusBoundControl(),
    },
  });

  constructor() {
    if (this.arrival.isJustSent) this.store.wait(this.email);
  }
}

/** @param state - What the page before handed over; the browser keeps it with its history. */
function arrivalFrom(state: unknown): { email: string; isJustSent: boolean } {
  const { email, isJustSent } = (state ?? {}) as { email?: unknown; isJustSent?: unknown };
  return { email: typeof email === 'string' ? email : '', isJustSent: isJustSent === true };
}
