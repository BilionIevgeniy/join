import { patchState, signalStore, withMethods } from '@ngrx/signals';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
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
  withMethods((store) => ({
    /** Runs a command; an error is shown and becomes `failed`. */
    async _run<T>(
      operation: string,
      command: () => Promise<T>,
      messageFor: (err: unknown) => string,
    ): Promise<T | 'failed'> {
      try {
        return await command();
      } catch (err) {
        logAndNotify(store._toast, operation, err, messageFor(err));
        return 'failed';
      }
    },

    /**
     * Signs in with a session that was just opened. When the contact cannot be loaded, the user
     * stays on the login page and takes themselves for signed out: the session goes, or the next
     * person on this computer would be in it after a reload. A demo keeps it, as it could never
     * be opened again.
     */
    async _enterFresh(account: Account): Promise<boolean> {
      if (await store._enter(account)) return true;
      if (!account.isAnonymous) await store._repository.forgetSession();
      return false;
    },
  })),
  withMethods((store) => {
    const enterWith = async (session: Promise<Account>) => store._enterFresh(await session);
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
          return (await store._enterFresh(account)) ? 'signed-in' : 'failed';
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
