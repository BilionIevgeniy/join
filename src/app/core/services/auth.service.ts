import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { isAuthApiError, isAuthRetryableFetchError, User } from '@supabase/supabase-js';
import { SUPABASE } from '@core/supabase/supabase-client';
import { ContactService } from './contact.service';
import { TaskService } from './task.service';
import { ToastService } from './toast.service';
import { Contact } from '../models/contact.model';
import { RoutesEnum } from '../models/routes.model';
import { logAndNotify, withLoading } from '../utils/toast.utils';
import { GREETING_INTRO_SESSION_KEY } from '@app/components/summary/summary';

/**
 * AuthService — session state and sign-up/sign-in/demo/sign-out flows.
 * Wraps Supabase Auth and keeps {@link currentUser} in sync with the linked {@link Contact},
 * which the database creates on sign-up (trigger on `auth.users`, feature 3).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private supabase = inject(SUPABASE);
  private contactService = inject(ContactService);
  private taskService = inject(TaskService);
  private toastService = inject(ToastService);
  private router = inject(Router);

  // ─── STATE ────────────────────────────────────────────────
  /** The signed-in Supabase Auth user; the single source for {@link isGuest}. */
  private authUser = signal<User | null>(null);
  currentUser = signal<Contact | null>(null);
  isLoading = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoggedIn = computed(() => !!this.currentUser());
  /** A demo visitor: signed in anonymously, with a private demo board. */
  isGuest = computed(() => this.authUser()?.is_anonymous === true);
  /** The account id of the signed-in user, to tell one's own contact from others'. */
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

  // ─── PRIVATE ──────────────────────────────────────────────

  /**
   * Forgets the user and the data loaded for them. The services are root singletons until
   * feature 6 keys their loads by user (architecture rule 3a); until then they are cleared
   * here, or a demo session in the same tab would show the previous user's contacts.
   */
  private clearUser(): void {
    this.authUser.set(null);
    this.currentUser.set(null);
    this.contactService.clear();
    this.taskService.clear();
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
   * Loads the {@link Contact} of an account and sets both signals. A failed request keeps
   * the session (a demo session could never be restored). Only a confirmed missing contact
   * (a demo user removed by the nightly cleanup, a deleted account) drops the stored session
   * on this device, so the app does not stay half signed in.
   * @returns Whether the contact was loaded.
   */
  private async loadContactForUser(user: User): Promise<boolean> {
    this.authUser.set(user);
    let contact: Contact | null;
    try {
      contact = await this.contactService.getByAuthUserId(user.id);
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
}
