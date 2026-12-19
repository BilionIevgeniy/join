import { inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withFeature,
  withMethods,
  withProps,
} from '@ngrx/signals';
import { removeEntity } from '@ngrx/signals/entities';
import { withLinkedEntities } from '@core/state/with-linked-entities';
import { withUserWrites } from '@features/auth';
import { DataError } from '@shared/util/data-error';
import { Invitation } from '../domain/invitation.model';
import { Workspace } from '../domain/workspace.model';
import { WORKSPACE_REPOSITORY } from './workspace.repository';
import { WorkspacesStore } from './workspaces.store';

/** The open invitations to the signed-in user, whichever workspace is open. */
export const InvitationsStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(WORKSPACE_REPOSITORY),
    _workspaces: inject(WorkspacesStore),
  })),
  withUserWrites(),
  withFeature(({ _repository, _auth }) =>
    withLinkedEntities({
      key: _auth.currentUserId,
      load: (signal) => _repository.loadInvitations(signal),
      toEntities: (invitations: Invitation[]) => invitations,
      // It also loads in the background. The members page shows `loadError` with a retry.
      onLoadError: () => undefined,
    }),
  ),
  withComputed(({ ids }) => ({ count: () => ids().length })),
  withMethods((store) => ({
    /** An invitation that has ended or was withdrawn leaves the list; any other error keeps it. */
    _answerFailed(id: string, err: unknown): void {
      if (err instanceof DataError && err.code === 'gone') {
        patchState(store, removeEntity(id));
        store._toast.error('This invitation is no longer open.');
      } else store._report('answer invitation', err, 'Failed to answer the invitation.');
    },
  })),
  withMethods((store) => ({
    /** Joins the workspace and opens it. @returns The workspace, or `null` after an error. */
    accept({ id, workspaceName }: Invitation): Promise<Workspace | null> {
      return store._save({
        write: async (): Promise<Workspace> => {
          const workspaceId = await store._repository.accept(id);
          return { id: workspaceId, name: workspaceName, role: 'member', isDemo: false };
        },
        onSaved: (workspace) => {
          patchState(store, removeEntity(id));
          store._workspaces.enter(workspace);
        },
        onError: (err) => store._answerFailed(id, err),
      });
    },

    /** @returns Whether the invitation is declined; an error has been shown. */
    async decline(id: string): Promise<boolean> {
      const declined = await store._save({
        write: () => store._repository.decline(id).then(() => true),
        onSaved: () => patchState(store, removeEntity(id)),
        onError: (err) => store._answerFailed(id, err),
      });
      return declined === true;
    },
  })),
);
