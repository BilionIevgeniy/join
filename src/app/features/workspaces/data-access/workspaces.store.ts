import { computed, inject, linkedSignal } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withFeature,
  withLinkedState,
  withMethods,
  withProps,
} from '@ngrx/signals';
import { removeEntity, setEntity } from '@ngrx/signals/entities';
import { withLinkedEntities } from '@core/state/with-linked-entities';
import { withUserWrites } from '@features/auth';
import { permissionsFor } from '../domain/permissions';
import { Workspace } from '../domain/workspace.model';
import { workspaceErrorMessage } from '../domain/workspace-error-message';
import { DataError } from '@shared/util/data-error';
import { readLastWorkspace, saveLastWorkspace } from './last-workspace';
import { WORKSPACE_REPOSITORY } from './workspace.repository';

/** How the user has given up a workspace themselves. */
export type Ending = 'left' | 'deleted';

/**
 * The workspaces of the signed-in user, and the current one. The stores of other features load by
 * `contextKey` and are empty without it: a switch, a sign-out and the end of a membership empty
 * them without a call (architecture rule 3a).
 */
export const WorkspacesStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(WORKSPACE_REPOSITORY),
    /** For whom a load has worked, so that a failed one in the background stays silent. */
    _known: { userId: null as string | null },
    _endings: new Map<string, Ending>(),
    /** Counts the changes made here, which a running load can have missed. */
    _changes: { count: 0 },
  })),
  withUserWrites(),
  withFeature(({ _repository, _auth, _report, _known, _changes }) =>
    withLinkedEntities({
      key: _auth.currentUserId,
      load: async (signal) => {
        const userId = _auth.currentUserId();
        if (!userId) return [];
        let workspaces: Workspace[];
        let changesBefore: number;
        do {
          changesBefore = _changes.count;
          workspaces = await _repository.loadOfUser(userId, signal);
        } while (changesBefore !== _changes.count);
        _known.userId = userId;
        return workspaces;
      },
      toEntities: (workspaces: Workspace[]) => workspaces,
      onLoadError: (err) => {
        if (_known.userId === _auth.currentUserId()) return;
        _report('load workspaces', err, 'Failed to load your workspaces.');
      },
    }),
  ),
  withLinkedState(({ _auth }) => ({
    _chosenId: linkedSignal<string | null, string | null>({
      source: _auth.currentUserId,
      computation: (userId) => userId && readLastWorkspace(userId),
    }),
  })),
  withComputed(({ entities, _chosenId }) => ({
    /** The chosen workspace while the user is a member of it, else the one they joined first. */
    current: computed<Workspace | null>(() => {
      const workspaces = entities();
      return workspaces.find(({ id }) => id === _chosenId()) ?? workspaces[0] ?? null;
    }),
  })),
  withComputed(({ current, _auth, entities, isLoading, loadError }) => ({
    /** The account is in no workspace: it was deleted while this tab was open. */
    hasNone: () =>
      _auth.currentUserId() !== null && current() === null && !isLoading() && !loadError(),
    currentWorkspaceId: computed(() => current()?.id ?? null),
    /**
     * Whose data of which workspace: two users of one browser can share a workspace, and the
     * next one must not get what the last one had on the way.
     */
    contextKey: computed(() => {
      const workspace = current();
      return workspace ? `${_auth.currentUserId()}:${workspace.id}` : null;
    }),
    permissions: computed(() => permissionsFor(current())),
    hasSeveral: () => entities().length > 1,
    /** Whether the memberships are known, or will not be: their load has failed. */
    isReady: () => current() !== null || !isLoading(),
    /** Nothing can be shown yet; a reload in the background does not count. */
    isOpening: () => current() === null && isLoading(),
    /** Nothing can be shown, as the first load has failed. */
    hasFailed: () => current() === null && !isLoading() && loadError() !== undefined,
  })),
  withLinkedState(({ contextKey }) => ({
    /**
     * Members the owner has removed from the current workspace in this tab. The stores above read
     * it: their lists still hold the contact that went with the membership.
     */
    removedUserIds: linkedSignal<string | null, readonly string[]>({
      source: contextKey,
      computation: () => [],
    }),
  })),
  withMethods((store) => ({
    /** The current workspace for a write, which a page offers only while there is one. */
    requireCurrentId(): string {
      const id = store.currentWorkspaceId();
      if (!id) throw new Error('There is no current workspace');
      return id;
    },

    /**
     * Called before the request, as a load in the background can be faster than its answer: the
     * user would then read that somebody else took the workspace away.
     */
    expectEnding: (id: string, ending: Ending) => void store._endings.set(id, ending),
    /** The request has failed. */
    cancelEnding: (id: string) => void store._endings.delete(id),
    /** Whether and how the user has given up a workspace; asked once, when they are told. */
    takeEnding(id: string): Ending | null {
      const ending = store._endings.get(id) ?? null;
      store._endings.delete(id);
      return ending;
    },

    addRemovedUser: (userId: string) =>
      patchState(store, ({ removedUserIds }) => ({ removedUserIds: [...removedUserIds, userId] })),

    /** After a load that no longer holds them: from now on, whoever is in it has come back. */
    forgetRemovedUsers: (userIds: readonly string[]) =>
      patchState(store, ({ removedUserIds }) => ({
        removedUserIds: removedUserIds.filter((id) => !userIds.includes(id)),
      })),

    /** Opens a workspace, now and the next time this user comes back. */
    open(id: string): void {
      const userId = store._auth.currentUserId();
      if (!userId || !store.entityMap()[id]) return;
      patchState(store, { _chosenId: id });
      saveLastWorkspace(userId, id);
    },
  })),
  withMethods((store) => ({
    /** Adds a workspace, or takes its new name or role. */
    put(workspace: Workspace): void {
      store._changes.count++;
      patchState(store, setEntity(workspace));
    },

    /** The user is out of the workspace; another one opens if it was the current one. */
    end(id: string): void {
      store._changes.count++;
      patchState(store, removeEntity(id));
      const next = store.currentWorkspaceId();
      if (next) store.open(next);
    },
  })),
  withMethods((store) => ({
    /** Adds the workspace the user has just created or been let into, and opens it. */
    enter(workspace: Workspace): void {
      store.cancelEnding(workspace.id);
      store.put(workspace);
      store.open(workspace.id);
    },

    /** @returns Whether the user has left the current workspace; an error has been shown. */
    async leave(): Promise<boolean> {
      const id = store.requireCurrentId();
      store.expectEnding(id, 'left');
      const left = await store._save({
        write: async () => {
          try {
            await store._repository.leave(id);
          } catch (err) {
            // The owner was faster: the user is out, as they wanted.
            if (!(err instanceof DataError && err.code === 'gone')) throw err;
          }
          return true;
        },
        onSaved: () => store.end(id),
        onError: (err) => {
          store.cancelEnding(id);
          const message = workspaceErrorMessage(err, 'Failed to leave the workspace.');
          store._report('leave workspace', err, message);
        },
      });
      return left === true;
    },
  })),
);
