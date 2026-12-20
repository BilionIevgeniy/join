import { DOCUMENT, inject, InjectionToken, Provider } from '@angular/core';
import { injectMailLinkClient } from '@core/supabase/mail-link-client';
import { JoinSupabaseClient } from '@core/supabase/supabase-client';
import { toDataError } from '@core/supabase/to-data-error';

/**
 * The mails of an account and what their links do. It works on a session of its own, in memory
 * only, so a link never signs anyone in to the app (ADR 0016). Every method throws a `DataError`
 * when the request fails.
 */
export class MailLinkRepository {
  /** @param origin - Where the app runs; the templates of the mails add the page. */
  constructor(
    private readonly client: JoinSupabaseClient,
    private readonly origin: string,
  ) {}

  async sendReset(email: string): Promise<void> {
    const redirectTo = this.origin;
    const { error } = await this.client.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw toDataError(error);
  }

  async resendConfirmation(email: string): Promise<void> {
    const options = { emailRedirectTo: this.origin };
    const { error } = await this.client.auth.resend({ type: 'signup', email, options });
    if (error) throw toDataError(error);
  }

  /**
   * Uses up the one-time token of a link; the next calls run as its account. The type has to fit
   * the mail: `email` would take the token of both.
   * @returns The id of the account.
   */
  async open(type: 'signup' | 'recovery', tokenHash: string): Promise<string> {
    const { data, error } = await this.client.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) throw toDataError(error);
    if (!data.user) throw toDataError(new Error('The link has no account'));
    return data.user.id;
  }

  async savePassword(password: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({ password });
    if (error) throw toDataError(error);
  }

  /** Notes in the database that the owner of the mailbox opened the link. */
  async proveAddress(): Promise<void> {
    const { error } = await this.client.rpc('confirm_own_email');
    if (error) throw toDataError(error);
  }

  /** Ends the session of the link, or every session of the account. */
  async close(scope: 'local' | 'global'): Promise<void> {
    const { error } = await this.client.auth.signOut({ scope });
    if (error) throw toDataError(error);
  }
}

export const MAIL_LINK_REPOSITORY = new InjectionToken<MailLinkRepository>('MAIL_LINK_REPOSITORY');

/** For the page that needs it, and for as long as it is open. */
export const provideMailLinkRepository = (): Provider => ({
  provide: MAIL_LINK_REPOSITORY,
  useFactory: () =>
    new MailLinkRepository(injectMailLinkClient(), inject(DOCUMENT).location.origin),
});
