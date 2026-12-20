import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStoreFeature,
  type,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { ToastService } from '@shared/ui/toast/toast.service';
import { logUnexpected } from '@shared/util/log-unexpected';
import { Account } from '../domain/account.model';
import { CurrentUser } from '../domain/current-user.model';
import { GREETING_INTRO_SESSION_KEY } from '../domain/session-keys';
import { AUTH_REPOSITORY, AuthRepository } from './auth.repository';

/** How the last session ended: by the user (everywhere, or here only), or not in this tab. */
export type SessionEnd = 'everywhere' | 'this-device' | 'elsewhere';
/** `cancelled`: the session went while the contact was loading; it may be someone else's now. */
export type EnterOutcome = 'entered' | 'failed' | 'cancelled';

interface SessionState {
  _account: Account | null;
  currentUser: CurrentUser | null;
  /** The account whose contact is loading: the user is not signed in yet. */
  _enteringId: string | null;
  /** This tab is signing out: it says itself how that ended. */
  _isSigningOut: boolean;
  /** Why nobody is signed in any more; `null` while someone is, and before the first sign-in. */
  sessionEnd: SessionEnd | null;
}

const NOBODY = { _account: null, currentUser: null, _enteringId: null };
const INITIAL: SessionState = { ...NOBODY, _isSigningOut: false, sessionEnd: null };

/** Who is signed in: the account behind the session, and the user's own contact. */
export function withSession() {
  return signalStoreFeature(
    withState(INITIAL),
    withProps(() => ({ _repository: inject(AUTH_REPOSITORY), _toast: inject(ToastService) })),
    withComputed(({ _account, currentUser }) => ({
      isLoggedIn: () => currentUser() !== null,
      /** A demo visitor: signed in anonymously, with a private demo board. */
      isGuest: () => _account()?.isAnonymous === true,
      /**
       * The account id of the signed-in user. The stores of other features load by it and are
       * empty without it (architecture rule 3a). It is set only once the user's contact has
       * loaded: a sign-in that failed halfway must not load a board behind the login page.
       */
      currentUserId: computed(() => (currentUser() ? (_account()?.id ?? null) : null)),
    })),
    withMethods((store) => ({
      _forgetUser: (sessionEnd: SessionEnd | null = null) => {
        sessionStorage.removeItem(GREETING_INTRO_SESSION_KEY);
        patchState(store, { ...NOBODY, sessionEnd });
      },
    })),
  );
}

/** What the two features below build on. */
const SESSION = {
  state: type<SessionState>(),
  props: type<{ _repository: AuthRepository }>(),
  methods: type<{ _forgetUser: (sessionEnd?: SessionEnd | null) => void }>(),
};

/** Signing in with an account: its contact has to load first. */
export function withEntering() {
  return signalStoreFeature(
    SESSION,
    withMethods((store) => ({
      /** The contact, `null` when the database confirms that there is none, or the error. */
      _findContact: async (account: Account) => {
        try {
          return await store._repository.findOwnContact(account.id);
        } catch (err) {
          logUnexpected('findOwnContact', err);
          return 'error';
        }
      },
    })),
    withMethods((store) => ({
      /**
       * Loads the contact of an account, which signs the user in. A failed request keeps the
       * stored session, so a start without a connection signs nobody out. Only a confirmed missing
       * contact (a demo user removed by the nightly cleanup, a deleted account) drops it on this
       * device, so the app does not stay half signed in.
       * @param show - Where the message for an error goes.
       */
      async _enter(account: Account, show: (message: string) => void): Promise<EnterOutcome> {
        patchState(store, { _enteringId: account.id });
        const contact = await store._findContact(account);
        // Before anything else: the stored session may belong to somebody else by now.
        if (store._enteringId() !== account.id) {
          show('Your session was changed in another tab. Please log in again.');
          return 'cancelled';
        }
        if (contact !== null && contact !== 'error') {
          const entered = { _account: account, currentUser: contact };
          patchState(store, { ...entered, _enteringId: null, sessionEnd: null });
          return 'entered';
        }
        store._forgetUser();
        if (contact === 'error') {
          show('Could not load your data. Please try again.');
          return 'failed';
        }
        await store._repository.forgetSession();
        logUnexpected('enter', 'no contact for the signed-in account');
        show('Your session has ended. Please log in again.');
        return 'failed';
      },
    })),
  );
}

/** Ends the session of this tab when it ended or changed in another one, or on the server. */
export function withSessionSync() {
  return signalStoreFeature(
    SESSION,
    withMethods((store) => ({
      /**
       * Follows the session of the browser. A sign-in is none of its business: the command of this
       * tab loads the user itself, and a tab at the login must load nothing behind it.
       */
      _followSession(account: Account | null): void {
        if (store._isSigningOut()) return;
        if (store._enteringId()) {
          if (account?.id !== store._enteringId()) patchState(store, { _enteringId: null });
          return;
        }
        // The same account again: a refreshed token, or the tab got the focus back.
        const held = store._account();
        if (!held) return;
        if (held.id !== account?.id) store._forgetUser('elsewhere');
        else if (held.isAnonymous !== account.isAnonymous) patchState(store, { _account: account });
      },
    })),
    withHooks((store) => {
      let stopListening: () => void;
      return {
        onInit: () => {
          stopListening = store._repository.onAccountChange((it) => store._followSession(it));
        },
        onDestroy: () => stopListening(),
      };
    }),
  );
}
