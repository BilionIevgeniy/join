import { inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { DataError } from '@shared/util/data-error';
import { logUnexpected } from '@shared/util/log-unexpected';
import { mailErrorMessage } from '../domain/mail-error-messages';
import { MAIL_LINK_REPOSITORY } from './mail-link.repository';

/** The server sends one mail per address and minute. */
const WAIT_MS = 60_000;

/**
 * Asks for a mail with a link. It never tells whether the address has an account: an unknown one
 * gets the same answer, and the refusal only a known one can get counts as sent.
 */
export const MailRequestStore = signalStore(
  withState({
    /** The address the last mail was asked for. */
    sentTo: null as string | null,
    /** The address that got a mail within the last minute; another one can be tried at once. */
    waitingFor: null as string | null,
  }),
  withProps(() => ({ _repository: inject(MAIL_LINK_REPOSITORY), _timer: { id: 0 } })),
  withMethods((store) => ({
    /** Starts the minute; also for a mail that the sign-up has just sent. */
    wait(email: string): void {
      window.clearTimeout(store._timer.id);
      patchState(store, { waitingFor: email });
      store._timer.id = window.setTimeout(() => patchState(store, { waitingFor: null }), WAIT_MS);
    },
  })),
  withMethods((store) => ({
    /** @returns Why nothing was sent, `null` when the request went through. */
    async _request(email: string, send: (email: string) => Promise<void>): Promise<string | null> {
      try {
        await send(email);
      } catch (err) {
        if (!(err instanceof DataError && err.code === 'mail-just-sent')) {
          logUnexpected('request mail', err);
          return mailErrorMessage(err);
        }
      }
      patchState(store, { sentTo: email });
      store.wait(email);
      return null;
    },
  })),
  withMethods((store) => ({
    requestReset: (email: string) =>
      store._request(email, (address) => store._repository.sendReset(address)),
    requestConfirmation: (email: string) =>
      store._request(email, (address) => store._repository.resendConfirmation(address)),
  })),
  withHooks({ onDestroy: ({ _timer }) => window.clearTimeout(_timer.id) }),
);
