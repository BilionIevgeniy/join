import { DOCUMENT, inject, InjectionToken } from '@angular/core';
import { JoinSupabaseClient, SUPABASE } from '@core/supabase/supabase-client';
import { toDataError } from '@core/supabase/to-data-error';
import { Account, SignUpDraft } from '../domain/account.model';
import { CurrentUser } from '../domain/current-user.model';
import { toAccount, toCurrentUser } from './auth.mapper';

/**
 * Wraps Supabase Auth and reads the user's own contact. Every method throws a `DataError` when
 * the request fails.
 */
export class AuthRepository {
  /** @param origin - Where the app runs: a mail leads back there, also to a preview. */
  constructor(
    private readonly client: JoinSupabaseClient,
    private readonly origin: string,
  ) {}

  /**
   * Tells which account the session belongs to, `null` without one, whenever that may have changed:
   * also in another tab, when a session has ended, and again when the tab gets the focus back.
   * @param listener - Must not wait for the client: auth-js holds its lock while it calls.
   * @returns Stops listening.
   */
  onAccountChange(listener: (account: Account | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((event, session) => {
      // The start asks for the stored session itself (`storedAccount`).
      if (event !== 'INITIAL_SESSION') listener(session && toAccount(session.user));
    });
    return () => data.subscription.unsubscribe();
  }

  /** The account of the session stored in this browser, or `null` without one. */
  async storedAccount(): Promise<Account | null> {
    const { data } = await this.client.auth.getSession();
    return data.session ? toAccount(data.session.user) : null;
  }

  /**
   * Creates the account; a trigger in the database creates its contact from the names.
   * @returns The signed-in account, or `null` when the email address has to be confirmed first.
   */
  async signUp({ firstName, lastName, email, password }: SignUpDraft): Promise<Account | null> {
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: {
        data: { first_name: firstName, last_name: lastName },
        emailRedirectTo: this.origin,
      },
    });
    if (error) throw toDataError(error);
    return data.session ? toAccount(data.session.user) : null;
  }

  async signIn(email: string, password: string): Promise<Account> {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw toDataError(error);
    return toAccount(data.user);
  }

  /** Starts an anonymous session; the database creates its private demo board. */
  async startDemo(): Promise<Account> {
    const { data, error } = await this.client.auth.signInAnonymously();
    if (error) throw toDataError(error);
    if (!data.user) throw toDataError(new Error('The demo session has no user'));
    return toAccount(data.user);
  }

  /**
   * Signs out on every device. When the server cannot be reached, auth-js keeps the stored
   * session, and the next person on this computer would be signed in again after a reload; so
   * the session is then removed from this device at least.
   * @returns Whether the server signed out every device, or only this one is signed out.
   */
  async signOut(): Promise<'everywhere' | 'this-device'> {
    const { error } = await this.client.auth.signOut();
    if (!error) return 'everywhere';
    await this.forgetSession();
    return 'this-device';
  }

  /** Removes the session from this device; a failed request is reported after the removal. */
  async forgetSession(): Promise<void> {
    await this.client.auth.signOut({ scope: 'local' });
  }

  /**
   * The user's own row of `contacts`: the oldest, as they have one in every workspace, all with the
   * same name (a trigger keeps them equal). Read here and not through the contacts feature, which
   * itself depends on auth (ADR 0009).
   * @returns `null` only when the database confirms that there is none.
   */
  async findOwnContact(accountId: string): Promise<CurrentUser | null> {
    const { data, error } = await this.client
      .from('contacts')
      .select('id, first_name, last_name, color, initials')
      .eq('auth_user_id', accountId)
      .order('created_at')
      .order('id')
      .limit(1)
      .maybeSingle();
    if (error) throw toDataError(error);
    return data && toCurrentUser(data);
  }
}

export const AUTH_REPOSITORY = new InjectionToken<AuthRepository>('AUTH_REPOSITORY', {
  providedIn: 'root',
  factory: () => new AuthRepository(inject(SUPABASE), inject(DOCUMENT).location.origin),
});
