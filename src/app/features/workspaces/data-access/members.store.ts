import { inject } from '@angular/core';
import { patchState, signalStore, withFeature, withMethods, withProps } from '@ngrx/signals';
import { removeEntity } from '@ngrx/signals/entities';
import { withLinkedEntities } from '@core/state/with-linked-entities';
import { withUserWrites } from '@features/auth';
import { DataError } from '@shared/util/data-error';
import { Member } from '../domain/member.model';
import { workspaceErrorMessage } from '../domain/workspace-error-message';
import { WORKSPACE_REPOSITORY } from './workspace.repository';
import { WorkspacesStore } from './workspaces.store';

/** The members of the current workspace, and removing one. */
export const MembersStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(WORKSPACE_REPOSITORY),
    _workspaces: inject(WorkspacesStore),
  })),
  withUserWrites(() => inject(WorkspacesStore).contextKey),
  withFeature(({ _repository, _workspaces }) =>
    withLinkedEntities({
      key: _workspaces.contextKey,
      load: (signal) => _repository.loadMembers(_workspaces.requireCurrentId(), signal),
      toEntities: (members: Member[]) => members,
      // The page shows `loadError` with a retry in the place of the list.
      onLoadError: () => undefined,
    }),
  ),
  withMethods((store) => ({
    /** Removes a member. One who has left meanwhile counts as removed: that was the wish. */
    async remove(userId: string): Promise<boolean> {
      const workspaceId = store._workspaces.requireCurrentId();
      const removed = await store._save({
        write: async () => {
          try {
            await store._repository.removeMember(workspaceId, userId);
          } catch (err) {
            if (!(err instanceof DataError && err.code === 'gone')) throw err;
          }
          return true;
        },
        onSaved: () => {
          patchState(store, removeEntity(userId));
          store._workspaces.addRemovedUser(userId);
        },
        onError: (err) => {
          const message = workspaceErrorMessage(err, 'Failed to remove the member.');
          store._report('remove member', err, message);
        },
      });
      return removed === true;
    },
  })),
);
