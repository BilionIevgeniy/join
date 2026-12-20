import { inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { DataError } from '@shared/util/data-error';
import { logUnexpected } from '@shared/util/log-unexpected';
import { linkErrorMessage, PROOF_FAILED } from '../domain/mail-error-messages';
import { AUTH_REPOSITORY } from './auth.repository';
import { MAIL_LINK_REPOSITORY } from './mail-link.repository';

/** The mail the link came with. */
export type LinkType = 'signup' | 'recovery';
/** How far a link has got. Its token works once. */
type Stage = 'unopened' | 'opened' | 'done';

interface MailLinkState {
  _token: string | null;
  _stage: Stage;
  _accountId: string;
  /** The password the account has by now: the server refuses to save the same one again. */
  _savedPassword: string | null;
  /** The link is too old or was used: only a new mail helps. */
  isExpired: boolean;
  /** Another account is signed in to this browser, and stays so after the new password. */
  isSomeoneElseHere: boolean;
}

const UNOPENED: MailLinkState = {
  _token: null,
  _stage: 'unopened',
  _accountId: '',
  _savedPassword: null,
  isExpired: false,
  isSomeoneElseHere: false,
};

/**
 * What the link of a mail does: it confirms the address and sets the password. A step that failed
 * is tried again from there, not from the start. Provided by the page, next to its repository.
 */
export const MailLinkStore = signalStore(
  withState(UNOPENED),
  withProps(() => ({ _repository: inject(MAIL_LINK_REPOSITORY), _app: inject(AUTH_REPOSITORY) })),
  withComputed(({ _token, _stage }) => ({
    hasToken: () => _token() !== null,
    isDone: () => _stage() === 'done',
  })),
  withMethods((store) => ({
    async _open(type: LinkType): Promise<void> {
      if (store._stage() !== 'unopened') return;
      const accountId = await store._repository.open(type, store._token() ?? '');
      patchState(store, { _stage: 'opened', _accountId: accountId });
    },
    async _savePassword(type: LinkType, password: string): Promise<void> {
      if (store._savedPassword() === password) return;
      try {
        await store._repository.savePassword(password);
      } catch (err) {
        // Typed again after the sign-up, it is usually the one the account has.
        const isKept = err instanceof DataError && err.code === 'same-password';
        if (type === 'recovery' || !isKept) throw err;
      }
      patchState(store, { _savedPassword: password });
    },
  })),
  withMethods((store) => ({
    /**
     * The server has ended every session of the account, so the one of the app goes as well, in
     * every tab: `AuthStore` follows it. The session of somebody else stays.
     */
    async _leaveApp(): Promise<void> {
      const signedIn = await store._app.storedAccount();
      if (signedIn?.id === store._accountId()) await store._app.forgetSession();
    },
    /** The login would open the page of whoever is signed in here. */
    async _lookForOthers(): Promise<void> {
      const signedIn = await store._app.storedAccount();
      const isSomeoneElseHere = signedIn !== null && signedIn.id !== store._accountId();
      patchState(store, { isSomeoneElseHere });
    },
    /** Every step that counts is done: a session that stays behind is no error of the form. */
    async _tidyUp(operation: string, work: () => Promise<void>): Promise<void> {
      await work().catch((err: unknown) => logUnexpected(operation, err));
    },
    /** @returns Why it did not work, `null` when it did. */
    async _try(
      operation: string,
      steps: () => Promise<void>,
      messageFor: (err: unknown) => string,
    ): Promise<string | null> {
      try {
        await steps();
        return null;
      } catch (err) {
        logUnexpected(operation, err);
        patchState(store, { isExpired: err instanceof DataError && err.code === 'link-expired' });
        return messageFor(err);
      }
    },
  })),
  withMethods((store) => ({
    /** Takes the token of the link the page was opened with. */
    take: (token: string) => patchState(store, { ...UNOPENED, _token: token }),

    /**
     * Gives the account the password and notes that its address is proven. Both links do the same:
     * whoever opened the mail owns the mailbox, so only their password may count from now on.
     * Somebody else may have registered the address before them, with another one. After a failure
     * the user may come back with a new password, which then counts.
     * @returns Why it did not work, `null` when it did.
     */
    use(type: LinkType, password: string): Promise<string | null> {
      const steps = async () => {
        await store._open(type);
        await store._savePassword(type, password);
        await store._repository.proveAddress();
        await store._tidyUp('sign out everywhere', () => store._repository.close('global'));
        await store._tidyUp('end the session here', () => store._leaveApp());
        await store._tidyUp('look for another account', () => store._lookForOthers());
        patchState(store, { _stage: 'done' });
      };
      const messageFor = (err: unknown) =>
        store._savedPassword() === password ? PROOF_FAILED : linkErrorMessage(err);
      return store._try('use the link', steps, messageFor);
    },
  })),
);
