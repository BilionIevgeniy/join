import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { DataError } from '@shared/util/data-error';
import { logUnexpected } from '@shared/util/log-unexpected';
import { Account, SignUpDraft } from '../domain/account.model';
import {
  demoErrorMessage,
  signInErrorMessage,
  signUpErrorMessage,
} from '../domain/auth-error-messages';
import { CurrentUser } from '../domain/current-user.model';
import { SessionEnd, withEntering, withSession, withSessionSync } from './with-session';

/** How a sign-up ended; `formError` says why it `failed`. */
export type SignUpOutcome = 'signed-in' | 'confirm-email' | 'failed';
/**
 * The session and its commands: sign up, sign in, try the demo, sign out. A command returns its
 * result, and the page decides where to go. The login and sign-up page show `formError` in their
 * form; every other error is a toast. The store knows no other feature:
 * those that hold data of the user load it by `currentUserId`.
 */
export const AuthStore = signalStore(
  { providedIn: 'root' },
  withSession(),
  withEntering(),
  withSessionSync(),
  /** Why the last sign-in, sign-up or demo was refused; gone with the next attempt. */
  withState({
    formError: null as string | null,
    /** The last sign-in was refused because its address is not confirmed yet. */
    isUnconfirmed: false,
  }),
  withMethods((store) => ({
    _showInForm: (formError: string) => patchState(store, { formError }),
    /** For a page that opens, and for a user who corrects the input. */
    clearFormError: () => patchState(store, { formError: null, isUnconfirmed: false }),
  })),
  withMethods((store) => ({
    /** Runs a command; an error is shown and becomes `failed`. */
    async _run<T>(
      operation: string,
      command: () => Promise<T>,
      messageFor: (err: unknown) => string,
      show: (message: string) => void = store._showInForm,
    ): Promise<T | 'failed'> {
      store.clearFormError();
      try {
        return await command();
      } catch (err) {
        logUnexpected(operation, err);
        const isUnconfirmed = err instanceof DataError && err.code === 'email-not-confirmed';
        patchState(store, { isUnconfirmed });
        show(messageFor(err));
        return 'failed';
      }
    },

    /**
     * Signs in with a session that was just opened. When the contact cannot be loaded, the user
     * stays on the login page and takes themselves for signed out: the session goes, or the next
     * person on this computer would be in it after a reload. A demo keeps it, as it could never
     * be opened again, and so does a cancelled sign-in: the session is another one by now.
     */
    async _enterFresh(account: Account): Promise<boolean> {
      const outcome = await store._enter(account, store._showInForm);
      if (outcome === 'failed' && !account.isAnonymous) await store._repository.forgetSession();
      return outcome === 'entered';
    },
  })),
  withMethods((store) => {
    const enterWith = async (session: Promise<Account>) => store._enterFresh(await session);
    return {
      /** Called once on startup, before any routing: restores a stored session, if any. */
      async loadSession(): Promise<void> {
        const account = await store._repository.storedAccount();
        if (account) await store._enter(account, (message) => store._toast.error(message));
      },

      signUp(draft: SignUpDraft): Promise<SignUpOutcome> {
        const command = async () => {
          const account = await store._repository.signUp(draft);
          if (!account) return 'confirm-email';
          return (await store._enterFresh(account)) ? 'signed-in' : 'failed';
        };
        return store._run('signUp', command, signUpErrorMessage);
      },

      /** @returns Whether the user is signed in; `formError` says why not. */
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
    /**
     * Signs out, on this device at least. The data of the user goes with `currentUserId`;
     * `sessionEnd` says how far it reached, and the shell opens the login.
     * @returns Whether the user is signed out; an error has been shown.
     */
    async signOut(): Promise<boolean> {
      const command = async (): Promise<SessionEnd> => {
        patchState(store, { _isSigningOut: true });
        try {
          const reach = await store._repository.signOut();
          store._forgetUser(reach);
          return reach;
        } finally {
          patchState(store, { _isSigningOut: false });
        }
      };
      const show = (message: string) => store._toast.error(message);
      const outcome = await store._run('signOut', command, () => 'Failed to sign out.', show);
      return outcome !== 'failed';
    },

    /**
     * Takes the name, initials and color of the user's own contact after it was edited, in
     * whichever workspace, so the header and the greeting show them. Contacts depend on auth, so
     * the contacts feature calls this; a contact of anyone else changes nothing.
     */
    applyOwnContact(contact: Omit<CurrentUser, 'id'> & { authUserId: string | null }): void {
      const user = store.currentUser();
      if (!user || contact.authUserId !== store.currentUserId()) return;
      const { firstName, lastName, color, initials } = contact;
      patchState(store, { currentUser: { id: user.id, firstName, lastName, color, initials } });
    },
  })),
);
/** The type of the store, for a function that takes it as a parameter. */
export type AuthStore = InstanceType<typeof AuthStore>;
