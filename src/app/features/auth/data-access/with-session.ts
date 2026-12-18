import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStoreFeature,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { logAndNotify } from '@shared/ui/toast/log-and-notify';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Account } from '../domain/account.model';
import { CurrentUser } from '../domain/current-user.model';
import { AUTH_REPOSITORY } from './auth.repository';

interface SessionState {
  _account: Account | null;
  currentUser: CurrentUser | null;
}

const SIGNED_OUT: SessionState = { _account: null, currentUser: null };

/** Who is signed in: the account behind the session, and the user's own contact. */
export function withSession() {
  return signalStoreFeature(
    withState(SIGNED_OUT),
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
      _forgetUser: () => patchState(store, SIGNED_OUT),
      _findContact: async (account: Account) => {
        try {
          return await store._repository.findOwnContact(account.id);
        } catch (err) {
          const message = 'Could not load your data. Please try again.';
          logAndNotify(store._toast, 'findOwnContact', err, message);
          return undefined;
        }
      },
    })),
    withMethods((store) => ({
      /**
       * Loads the contact of an account, which signs the user in. A failed request keeps the
       * stored session, so a start without a connection signs nobody out. Only a confirmed missing
       * contact (a demo user removed by the nightly cleanup, a deleted account) drops it on this
       * device, so the app does not stay half signed in.
       * @returns Whether the user is signed in; an error has already been shown.
       */
      async _enter(account: Account): Promise<boolean> {
        const contact = await store._findContact(account);
        if (contact) {
          patchState(store, { _account: account, currentUser: contact });
          return true;
        }
        store._forgetUser();
        if (contact === undefined) return false;
        await store._repository.forgetSession();
        const message = 'Your session has ended. Please log in again.';
        logAndNotify(store._toast, 'enter', 'no contact for the signed-in account', message);
        return false;
      },
    })),
  );
}
