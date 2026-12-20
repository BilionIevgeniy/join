import { computed, inject } from '@angular/core';
import { patchState, signalStore, withFeature, withMethods, withProps } from '@ngrx/signals';
import { removeEntity, setAllEntities } from '@ngrx/signals/entities';
import { withLinkedEntities } from '@core/state/with-linked-entities';
import { withUserWrites } from '@features/auth';
import { DataError } from '@shared/util/data-error';
import { logUnexpected } from '@shared/util/log-unexpected';
import { PendingInvitation } from '../domain/invitation.model';
import { workspaceErrorMessage } from '../domain/workspace-error-message';
import { WORKSPACE_REPOSITORY } from './workspace.repository';
import { WorkspacesStore } from './workspaces.store';

/** How inviting ended; the form shows the message of a refusal. */
export type InviteOutcome =
  | { isSent: true }
  /** `isUnproven`: the user has to confirm their own address first. */
  | { isSent: false; message: string | null; isUnproven?: boolean };
/** How withdrawing ended; `gone`: it was answered or has ended meanwhile. */
export type RevokeOutcome = 'revoked' | 'gone' | 'failed';

/** The open invitations of the current workspace, for its owner: inviting and withdrawing. */
export const PendingInvitationsStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(WORKSPACE_REPOSITORY),
    _workspaces: inject(WorkspacesStore),
  })),
  withUserWrites(() => inject(WorkspacesStore).contextKey),
  withFeature(({ _repository, _workspaces }) =>
    withLinkedEntities({
      // Nobody but the owner may read them.
      key: computed(() => (_workspaces.permissions().canInvite ? _workspaces.contextKey() : null)),
      load: (signal) => _repository.loadPending(_workspaces.requireCurrentId(), signal),
      toEntities: (invitations: PendingInvitation[]) => invitations,
      // The page shows `loadError` with a retry in the place of the list.
      onLoadError: () => undefined,
    }),
  ),
  withMethods((store) => ({
    /** Invites an address. The list holds the invitation when this has ended. */
    async invite(email: string): Promise<InviteOutcome> {
      const workspaceId = store._workspaces.requireCurrentId();
      let outcome: InviteOutcome = { isSent: false, message: null };
      await store._save({
        write: async () => {
          await store._repository.invite(workspaceId, email);
          // The invitation is saved, so a list that cannot be read is no error of it.
          return store._repository.loadPending(workspaceId).catch(() => null);
        },
        onSaved: (invitations) => {
          if (invitations) patchState(store, setAllEntities(invitations));
          else store.reload();
          outcome = { isSent: true };
        },
        onError: (err) => {
          logUnexpected('invite member', err);
          const message = workspaceErrorMessage(err, 'The invitation was not saved. Try again.');
          const isUnproven = err instanceof DataError && err.code === 'email-not-proven';
          outcome = { isSent: false, message, isUnproven };
        },
      });
      return outcome;
    },
  })),
  withMethods((store) => ({
    /** Withdraws an invitation; an error has been shown. */
    async revoke(id: string): Promise<RevokeOutcome> {
      const workspaceId = store._workspaces.requireCurrentId();
      const outcome = await store._save<RevokeOutcome>({
        write: async () => {
          try {
            await store._repository.revoke(workspaceId, id);
            return 'revoked';
          } catch (err) {
            if (err instanceof DataError && err.code === 'gone') return 'gone';
            throw err;
          }
        },
        onSaved: () => patchState(store, removeEntity(id)),
        onError: (err) => {
          const message = workspaceErrorMessage(err, 'Failed to withdraw the invitation.');
          store._report('revoke invitation', err, message);
        },
      });
      return outcome ?? 'failed';
    },
  })),
);
