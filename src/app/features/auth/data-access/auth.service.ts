import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { isAuthApiError, isAuthRetryableFetchError, User } from '@supabase/supabase-js';
import { SUPABASE } from '@core/supabase/supabase-client';
import { ToastService } from '@shared/ui/toast/toast.service';
import { CurrentUser } from '../domain/current-user.model';
import { GREETING_INTRO_SESSION_KEY } from '../domain/session-keys';
import { RoutesEnum } from '@core/navigation/route-paths';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { withLoading } from '@shared/util/with-loading';

/**
 * AuthService — session state and sign-up/sign-in/demo/sign-out flows.
 * Wraps Supabase Auth and keeps {@link currentUser} in sync with the user's own contact, which
 * the database creates on sign-up (trigger on `auth.users`, feature 3). It knows no other
 * feature's service: those that hold data of the user key it by {@link authUserId}.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private supabase = inject(SUPABASE);
  private toastService = inject(ToastService);
  private router = inject(Router);

  // ─── STATE ────────────────────────────────────────────────
  /** The signed-in Supabase Auth user; the single source for {@link isGuest}. */
  private authUser = signal<User | null>(null);
  currentUser = signal<CurrentUser | null>(null);
  isLoading = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoggedIn = computed(() => !!this.currentUser());
  /** A demo visitor: signed in anonymously, with a private demo board. */
  isGuest = computed(() => this.authUser()?.is_anonymous === true);
  /**
   * The account id of the signed-in user: tells one's own contact from others', and empties
   * the data of the other services when it changes (architecture rule 3a).
   */
  authUserId = computed(() => this.authUser()?.id ?? null);

  // ─── SESSION ──────────────────────────────────────────────

  /** Called once on startup, before any routing: restores a stored session, if any. */
  async loadSession(): Promise<void> {
    // Reads the session from localStorage — no network call.
    const { data } = await this.supabase.auth.getSession();
    if (!data.session) {
      this.clearUser();
      return;
    }
    await this.loadContactForUser(data.session.user);
  }

  // ─── AUTH ─────────────────────────────────────────────────

  /**
   * Creates the account; the database creates its contact from the names.
   * @returns Whether sign-up succeeded — errors are already reported via {@link ToastService} internally.
   */
  async signUp(
    firstName: string,
    lastName: string,
    email: string,
    password: string,
  ): Promise<boolean> {
    return withLoading(this.isLoading, async () => {
      try {
        const { data, error } = await this.supabase.auth.signUp({
          email,
          password,
          options: { data: { first_name: firstName, last_name: lastName } },
        });
        if (error) throw error;
        if (!data.session) return this.askToConfirmEmail();
        if (!(await this.loadContactForUser(data.session.user))) return false;
        this.toastService.success('You signed up successfully!');
        this.router.navigate([RoutesEnum.SUMMARY]);
        return true;
      } catch (err: unknown) {
        this.reportSignUpError(err);
        return false;
      }
    });
  }

  /** Signs in with email/password and loads the linked contact. */
  async signIn(email: string, password: string): Promise<boolean> {
    return withLoading(this.isLoading, async () => {
      try {
        const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (!(await this.loadContactForUser(data.user))) return false;
        this.router.navigate([RoutesEnum.SUMMARY]);
        return true;
      } catch (err) {
        logAndNotify(this.toastService, 'signIn', err, this.signInErrorMessage(err));
        return false;
      }
    });
  }

  /** Starts a demo: an anonymous session with a private demo board created by the database. */
  async signInAsGuest(): Promise<boolean> {
    return withLoading(this.isLoading, async () => {
      try {
        const { data, error } = await this.supabase.auth.signInAnonymously();
        if (error) throw error;
        if (!data.user || !(await this.loadContactForUser(data.user))) return false;
        this.router.navigate([RoutesEnum.SUMMARY]);
        return true;
      } catch (err) {
        logAndNotify(this.toastService, 'signInAsGuest', err, this.guestErrorMessage(err));
        return false;
      }
    });
  }

  /**
   * Signs out on every device and returns to the login page. When the server cannot be
   * reached, auth-js keeps the stored session, and the next person on this computer would be
   * signed in again after a reload; so the session is then removed from this device at least.
   * That local call reports its failed request too, after the removal: nothing to handle.
   */
  async signOut(): Promise<void> {
    await withLoading(this.isLoading, async () => {
      try {
        const { error } = await this.supabase.auth.signOut();
        if (error) await this.supabase.auth.signOut({ scope: 'local' });
        sessionStorage.removeItem(GREETING_INTRO_SESSION_KEY);
        this.clearUser();
        this.toastService.success(
          error ? 'You have been signed out on this device.' : 'You have been signed out.',
        );
        this.router.navigate([RoutesEnum.LOGIN]);
      } catch (err) {
        logAndNotify(this.toastService, 'signOut', err, 'Failed to sign out.');
      }
    });
  }

  /**
   * Takes the name, initials and color of the user's own contact after it was edited, so the
   * header and the greeting show them. Contacts depend on auth, so the contacts feature calls
   * this; a contact of anyone else changes nothing.
   */
  applyOwnContact(contact: CurrentUser): void {
    if (this.currentUser()?.id !== contact.id) return;
    const { id, first_name, last_name, color, initials } = contact;
    this.currentUser.set({ id, first_name, last_name, color, initials });
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  /** Forgets the user; the data loaded for them goes with {@link authUserId}. */
  private clearUser(): void {
    this.authUser.set(null);
    this.currentUser.set(null);
  }

  /** Email confirmation is on for the project: the account exists, but there is no session yet. */
  private askToConfirmEmail(): boolean {
    this.toastService.success('Almost done: please confirm your email address, then log in.');
    this.router.navigate([RoutesEnum.LOGIN]);
    return true;
  }

  /**
   * Says "wrong password" only when the server said so: a request that never reached it
   * (offline, a broken config) must not send the user hunting for a typo.
   */
  private signInErrorMessage(err: unknown): string {
    // auth-js reports a failed request (offline, HTTP 5xx) as a retryable fetch error.
    if (isAuthRetryableFetchError(err)) return 'Could not reach the server. Please try again.';
    if (isAuthApiError(err)) {
      if (err.code === 'invalid_credentials') return 'Email or password is incorrect.';
      if (err.code === 'email_not_confirmed') return 'Please confirm your email address first.';
      if (err.status === 429) return 'Too many attempts. Please try again later.';
    }
    return 'Sign-in failed. Please try again.';
  }

  /** Too many demo sessions from one network hit the Auth rate limit (HTTP 429). */
  private guestErrorMessage(err: unknown): string {
    return isAuthApiError(err) && err.status === 429
      ? 'Too many demo sessions from this network. Please try again later.'
      : 'The demo could not be started. Please try again.';
  }

  /** Logs the signUp failure and shows a user-facing message, distinguishing duplicate emails. */
  private reportSignUpError(err: unknown): void {
    // eslint-disable-next-line no-console -- until the Logger of feature 13 (context/features/plan/13.data-states-errors-monitoring.md)
    console.error('signUp failed:', err);
    const message =
      err instanceof Error && err.message.includes('already registered')
        ? 'This email is already registered.'
        : 'Registration failed.';
    this.toastService.error(message);
  }

  /**
   * Loads the contact of an account and sets both signals. A failed request keeps
   * the session (a demo session could never be restored). Only a confirmed missing contact
   * (a demo user removed by the nightly cleanup, a deleted account) drops the stored session
   * on this device, so the app does not stay half signed in.
   * @returns Whether the contact was loaded.
   */
  private async loadContactForUser(user: User): Promise<boolean> {
    this.authUser.set(user);
    let contact: CurrentUser | null;
    try {
      contact = await this.findOwnContact(user.id);
    } catch (err) {
      this.currentUser.set(null);
      logAndNotify(
        this.toastService,
        'loadContactForUser',
        err,
        'Could not load your data. Please try again.',
      );
      return false;
    }
    if (contact) {
      this.currentUser.set(contact);
      return true;
    }
    // eslint-disable-next-line no-console -- until the Logger of feature 13 (context/features/plan/13.data-states-errors-monitoring.md)
    console.error('loadContactForUser: no contact for the signed-in account');
    await this.supabase.auth.signOut({ scope: 'local' });
    this.clearUser();
    this.toastService.error('Your session has ended. Please log in again.');
    return false;
  }

  /**
   * The user's own row of `contacts`. Read here and not through the contacts feature, which
   * itself depends on auth (ADR 0009).
   * @returns The contact, or `null` only when the database confirms there is none.
   * @throws The Supabase error when the request fails (offline, server error): the caller
   * must not mistake a failed request for a missing contact.
   */
  private async findOwnContact(authUserId: string): Promise<CurrentUser | null> {
    const { data, error } = await this.supabase
      .from('contacts')
      .select('id, first_name, last_name, color, initials')
      .eq('auth_user_id', authUserId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
}
