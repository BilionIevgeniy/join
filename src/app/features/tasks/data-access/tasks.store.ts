import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withFeature,
  withMethods,
  withProps,
} from '@ngrx/signals';
import { removeEntity, setEntity } from '@ngrx/signals/entities';
import { withLinkedEntities } from '@core/state/with-linked-entities';
import { injectToday } from '@core/time/inject-today';
import { withUserWrites } from '@features/auth';
import { ContactsStore } from '@features/contacts';
import { WorkspacesStore } from '@features/workspaces';
import { DataError } from '@shared/util/data-error';
import { withCurrentAssignees } from '../domain/current-assignees';
import { countOpenUrgent, nextOpenDeadline } from '../domain/summary-rules';
import { Task, TaskDraft, TaskStatus } from '../domain/task.model';
import { byCreation } from '../domain/task-order';
import { taskSaveErrorMessage } from '../domain/task-save-error-message';
import { PendingWrites } from './pending-writes';
import { TASK_REPOSITORY } from './task.repository';
import { dropGone, sayGone, withPendingWrites, withQuickWrites } from './with-quick-writes';

/**
 * The tasks of the current workspace. A method shows its error and returns its result; the page
 * shows the success once its dialog has closed.
 */
export const TasksStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(TASK_REPOSITORY),
    _contacts: inject(ContactsStore),
    _workspaces: inject(WorkspacesStore),
    _today: injectToday(),
  })),
  withUserWrites(() => inject(WorkspacesStore).contextKey),
  withProps(({ _workspaces }) => ({
    /** Per user and workspace: members share the tasks, but not their changes on the way. */
    _pendingWrites: computed(() => {
      _workspaces.contextKey();
      return new PendingWrites();
    }),
  })),
  withFeature(({ _repository, _pendingWrites, _workspaces, _report }) =>
    withLinkedEntities({
      key: _workspaces.contextKey,
      load: async (signal) => {
        const writes = _pendingWrites();
        return { tasks: await _repository.loadAll(_workspaces.requireCurrentId(), signal), writes };
      },
      toEntities: ({ tasks, writes }): Task[] =>
        tasks.map((task) => withPendingWrites(task, writes)),
      onLoadError: (err) => _report('load tasks', err, 'Failed to load tasks.'),
    }),
  ),
  withFeature((store) => withQuickWrites(store)),
  withComputed(({ entities, _contacts }) => ({
    /** All tasks, with their assignees as the contact list knows them now. */
    tasks: () =>
      entities().map((task) =>
        withCurrentAssignees(task, _contacts.entityMap(), _contacts.deletedIds()),
      ),
  })),
  withComputed(({ tasks }) => {
    /** One board column, oldest task first. */
    const column = (status: TaskStatus) =>
      computed(() =>
        tasks()
          .filter((task) => task.status === status)
          .sort(byCreation),
      );
    return {
      todoTasks: column('todo'),
      inProgressTasks: column('inProgress'),
      awaitingFeedbackTasks: column('awaitingFeedback'),
      doneTasks: column('done'),
    };
  }),
  withComputed((store) => ({
    totalCount: () => store.tasks().length,
    todoCount: () => store.todoTasks().length,
    inProgressCount: () => store.inProgressTasks().length,
    awaitingCount: () => store.awaitingFeedbackTasks().length,
    doneCount: () => store.doneTasks().length,
    urgentCount: () => countOpenUrgent(store.tasks()),
    /** Nearest due date of an open task, from today on. */
    upcomingDeadline: () => nextOpenDeadline(store.tasks(), store._today()),
  })),
  withMethods((store) => ({
    add: (draft: TaskDraft): Promise<Task | null> => {
      const workspaceId = store._workspaces.requireCurrentId();
      return store._save({
        write: () => store._repository.add(workspaceId, draft, store._contacts.entityMap()),
        onSaved: (task) => patchState(store, setEntity(task)),
        onError: (err) =>
          store._report('add task', err, taskSaveErrorMessage(err, 'Failed to create task.')),
      });
    },

    /**
     * Deletes a task. One that someone else deleted first counts as deleted: what the user
     * wanted is done.
     */
    async delete(id: string): Promise<boolean> {
      const deletedId = await store._save({
        write: () => store._repository.delete(id).then(() => id),
        onSaved: () => patchState(store, removeEntity(id)),
        onError: (err) => store._report('delete task', err, 'Failed to delete task.'),
      });
      return deletedId !== null;
    },
  })),
  withMethods((store) => ({
    /**
     * Saves the edit form. Shows its error, except a `conflict`: the form says that itself, next
     * to the input it keeps.
     * @param openedVersion - The version of the task when the form was opened.
     */
    async update(id: string, draft: TaskDraft, openedVersion: number): Promise<UpdateOutcome> {
      if (!store.entityMap()[id]) {
        sayGone(store._toast);
        return 'gone';
      }
      const writes = store._pendingWrites();
      let outcome: UpdateOutcome = 'failed';
      await store._save({
        write: async () => {
          // A subtask ticked right before "Edit" may still be on its way and raise the version.
          await writes.versions.settled(id);
          if (store._pendingWrites() !== writes) throw new Error('The user has changed');
          const version = writes.versions.latestFrom(id, openedVersion);
          return store._repository.update(id, draft, version, store._contacts.entityMap());
        },
        onSaved: (task) => {
          outcome = 'saved';
          patchState(store, setEntity(task));
        },
        onError: (err) => {
          outcome = updateOutcomeOf(err);
          if (outcome === 'gone') dropGone(store, id);
          if (outcome !== 'failed') return;
          store._report('update task', err, taskSaveErrorMessage(err, 'Failed to update task.'));
        },
      });
      return outcome;
    },

    /**
     * Loads one task again, after a conflict.
     * @returns `null` when it is gone, which takes it off the board, or could not be loaded.
     */
    refresh: (id: string): Promise<Task | null> =>
      store._save({
        write: () => store._repository.find(id),
        onSaved: (task) => {
          if (task) patchState(store, setEntity(task));
          else dropGone(store, id);
        },
        onError: (err) => store._report('refresh task', err, 'Failed to load the task.'),
      }),
  })),
);

/** How saving the edit form ended. */
export type UpdateOutcome = 'saved' | 'conflict' | 'gone' | 'failed';

function updateOutcomeOf(err: unknown): UpdateOutcome {
  if (!(err instanceof DataError)) return 'failed';
  return err.code === 'conflict' || err.code === 'gone' ? err.code : 'failed';
}
