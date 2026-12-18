import { signal } from '@angular/core';
import { patchState, signalStore, withMethods, withProps } from '@ngrx/signals';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { withLoading } from '@shared/util/with-loading';
import { Account, SignUpDraft } from '../domain/account.model';
import {
  demoErrorMessage,
  signInErrorMessage,
  signUpErrorMessage,
} from '../domain/auth-error-messages';
import { CurrentUser } from '../domain/current-user.model';
import { GREETING_INTRO_SESSION_KEY } from '../domain/session-keys';
import { withSession } from './with-session';

/** How a sign-up ended; `failed` has already been shown to the user. */
export type SignUpOutcome = 'signed-in' | 'confirm-email' | 'failed';
/** How far a sign-out reached; `failed` has already been shown to the user. */
export type SignOutOutcome = 'everywhere' | 'this-device' | 'failed';

/**
 * The session and its commands: sign up, sign in, try the demo, sign out. A command shows its
 * error and returns its result; the page decides where to go. The store knows no other feature:
 * those that hold data of the user load it by `currentUserId`.
 */
export const AuthStore = signalStore(
  { providedIn: 'root' },
  withSession(),
  withProps(() => {
    const isLoading = signal(false);
    return { _isLoading: isLoading, isLoading: isLoading.asReadonly() };
  }),
  withMethods((store) => ({
    /** Runs a command; while it runs, the buttons are disabled. An error becomes `failed`. */
    _run<T>(
      operation: string,
      command: () => Promise<T>,
      messageFor: (err: unknown) => string,
    ): Promise<T | 'failed'> {
      return withLoading(store._isLoading, async () => {
        try {
          return await command();
        } catch (err) {
          logAndNotify(store._toast, operation, err, messageFor(err));
          return 'failed';
        }
      });
    },
  })),
  withMethods((store) => {
    const enterWith = async (session: Promise<Account>) => store._enter(await session);
    return {
      /** Called once on startup, before any routing: restores a stored session, if any. */
      async loadSession(): Promise<void> {
        const account = await store._repository.storedAccount();
        if (account) await store._enter(account);
      },

      signUp(draft: SignUpDraft): Promise<SignUpOutcome> {
        const command = async () => {
          const account = await store._repository.signUp(draft);
          if (!account) return 'confirm-email';
          return (await store._enter(account)) ? 'signed-in' : 'failed';
        };
        return store._run('signUp', command, signUpErrorMessage);
      },

      /** @returns Whether the user is signed in; an error has already been shown. */
      async signIn(email: string, password: string): Promise<boolean> {
        const command = () => enterWith(store._repository.signIn(email, password));
        return (await store._run('signIn', command, signInErrorMessage)) === true;
      },

      /** Starts a demo: an anonymous session with a private demo board made by the database. */
      async signInAsGuest(): Promise<boolean> {
        const command = () => enterWith(store._repository.startDemo());
        return (await store._run('signInAsGuest', command, demoErrorMessage)) === true;
      },
    };
  }),
  withMethods((store) => ({
    /** Signs out, on this device at least. The data of the user goes with `currentUserId`. */
    signOut(): Promise<SignOutOutcome> {
      const command = async () => {
        const reach = await store._repository.signOut();
        sessionStorage.removeItem(GREETING_INTRO_SESSION_KEY);
        store._forgetUser();
        return reach;
      };
      return store._run('signOut', command, () => 'Failed to sign out.');
    },

    /**
     * Takes the name, initials and color of the user's own contact after it was edited, so the
     * header and the greeting show them. Contacts depend on auth, so the contacts feature calls
     * this; a contact of anyone else changes nothing.
     */
    applyOwnContact(contact: CurrentUser): void {
      if (store.currentUser()?.id !== contact.id) return;
      const { id, firstName, lastName, color, initials } = contact;
      patchState(store, { currentUser: { id, firstName, lastName, color, initials } });
    },
  })),
);
/** The type of the store, for a function that takes it as a parameter. */
export type AuthStore = InstanceType<typeof AuthStore>;
