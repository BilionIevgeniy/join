import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { ToastService } from '@shared/ui/toast/toast.service';
import { withLoading } from '@shared/util/with-loading';
import { Account, SignUpDraft } from '../domain/account.model';
import {
  demoErrorMessage,
  signInErrorMessage,
  signUpErrorMessage,
} from '../domain/auth-error-messages';
import { CurrentUser } from '../domain/current-user.model';
import { GREETING_INTRO_SESSION_KEY } from '../domain/session-keys';
import { AUTH_REPOSITORY } from './auth.repository';

/**
 * The session and the sign-up, sign-in, demo and sign-out flows. It knows no other feature's
 * service: those that hold data of the user key it by {@link authUserId}.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private repository = inject(AUTH_REPOSITORY);
  private toastService = inject(ToastService);
  private router = inject(Router);

  // ─── STATE ────────────────────────────────────────────────
  private account = signal<Account | null>(null);
  currentUser = signal<CurrentUser | null>(null);
  isLoading = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoggedIn = computed(() => !!this.currentUser());
  /** A demo visitor: signed in anonymously, with a private demo board. */
  isGuest = computed(() => this.account()?.isAnonymous === true);
  /**
   * The account id of the signed-in user: tells one's own contact from others', and empties
   * the data of the other services when it changes (architecture rule 3a).
   */
  authUserId = computed(() => this.account()?.id ?? null);

  // ─── SESSION ──────────────────────────────────────────────

  /** Called once on startup, before any routing: restores a stored session, if any. */
  async loadSession(): Promise<void> {
    const account = await this.repository.storedAccount();
    if (account) await this.loadContactOf(account);
    else this.clearUser();
  }

  // ─── AUTH ─────────────────────────────────────────────────

  /** @returns Whether the account was created; an error has already been shown. */
  async signUp(draft: SignUpDraft): Promise<boolean> {
    return withLoading(this.isLoading, async () => {
      try {
        const account = await this.repository.signUp(draft);
        if (!account) return this.askToConfirmEmail();
        if (!(await this.loadContactOf(account))) return false;
        this.toastService.success('You signed up successfully!');
        this.router.navigate([RoutesEnum.SUMMARY]);
        return true;
      } catch (err) {
        logAndNotify(this.toastService, 'signUp', err, signUpErrorMessage(err));
        return false;
      }
    });
  }

  /** @returns Whether the user is signed in; an error has already been shown. */
  async signIn(email: string, password: string): Promise<boolean> {
    return this.enter(
      () => this.repository.signIn(email, password),
      (err) => logAndNotify(this.toastService, 'signIn', err, signInErrorMessage(err)),
    );
  }

  /** Starts a demo: an anonymous session with a private demo board created by the database. */
  async signInAsGuest(): Promise<boolean> {
    return this.enter(
      () => this.repository.startDemo(),
      (err) => logAndNotify(this.toastService, 'signInAsGuest', err, demoErrorMessage(err)),
    );
  }

  /** Signs out, on this device at least, and returns to the login page. */
  async signOut(): Promise<void> {
    await withLoading(this.isLoading, async () => {
      try {
        const reach = await this.repository.signOut();
        sessionStorage.removeItem(GREETING_INTRO_SESSION_KEY);
        this.clearUser();
        this.toastService.success(
          reach === 'everywhere'
            ? 'You have been signed out.'
            : 'You have been signed out on this device.',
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
    const { id, firstName, lastName, color, initials } = contact;
    this.currentUser.set({ id, firstName, lastName, color, initials });
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  /** Opens a session, loads the user's contact and goes to the summary. */
  private enter(
    openSession: () => Promise<Account>,
    report: (err: unknown) => void,
  ): Promise<boolean> {
    return withLoading(this.isLoading, async () => {
      try {
        if (!(await this.loadContactOf(await openSession()))) return false;
        this.router.navigate([RoutesEnum.SUMMARY]);
        return true;
      } catch (err) {
        report(err);
        return false;
      }
    });
  }

  /** Forgets the user; the data loaded for them goes with {@link authUserId}. */
  private clearUser(): void {
    this.account.set(null);
    this.currentUser.set(null);
  }

  /** Email confirmation is on for the project: the account exists, but there is no session yet. */
  private askToConfirmEmail(): boolean {
    this.toastService.success('Almost done: please confirm your email address, then log in.');
    this.router.navigate([RoutesEnum.LOGIN]);
    return true;
  }

  /**
   * Loads the contact of an account and sets both signals. A failed request keeps
   * the session (a demo session could never be restored). Only a confirmed missing contact
   * (a demo user removed by the nightly cleanup, a deleted account) drops the stored session
   * on this device, so the app does not stay half signed in.
   * @returns Whether the contact was loaded.
   */
  private async loadContactOf(account: Account): Promise<boolean> {
    this.account.set(account);
    let contact: CurrentUser | null;
    try {
      contact = await this.repository.findOwnContact(account.id);
    } catch (err) {
      this.currentUser.set(null);
      logAndNotify(
        this.toastService,
        'loadContactOf',
        err,
        'Could not load your data. Please try again.',
      );
      return false;
    }
    if (contact) {
      this.currentUser.set(contact);
      return true;
    }
    await this.repository.forgetSession();
    this.clearUser();
    logAndNotify(
      this.toastService,
      'loadContactOf',
      'no contact for the signed-in account',
      'Your session has ended. Please log in again.',
    );
    return false;
  }
}
