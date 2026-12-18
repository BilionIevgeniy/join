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
import { withCurrentAssignees } from '../domain/current-assignees';
import { countOpenUrgent, nextOpenDeadline } from '../domain/summary-rules';
import { Task, TaskDraft, TaskStatus } from '../domain/task.model';
import { byCreation } from '../domain/task-order';
import { taskSaveErrorMessage } from '../domain/task-save-error-message';
import { PendingWrites } from './pending-writes';
import { TASK_REPOSITORY } from './task.repository';
import { dropGone, isGone, sayGone, withPendingWrites, withQuickWrites } from './with-quick-writes';

/**
 * The tasks of the signed-in user. A method shows its error and returns its result; the page
 * shows the success once its dialog has closed.
 */
export const TasksStore = signalStore(
  { providedIn: 'root' },
  withProps(() => ({
    _repository: inject(TASK_REPOSITORY),
    _contacts: inject(ContactsStore),
    _today: injectToday(),
  })),
  withUserWrites(),
  withProps(({ _auth }) => ({
    /** Per user: registered users share the tasks, but not their changes on the way. */
    _pendingWrites: computed(() => {
      _auth.currentUserId();
      return new PendingWrites();
    }),
  })),
  withFeature(({ _repository, _pendingWrites, _auth, _report }) =>
    withLinkedEntities({
      key: _auth.currentUserId,
      load: async (signal) => {
        const writes = _pendingWrites();
        const start = writes.loadStarts();
        return { tasks: await _repository.loadAll(signal), writes, start };
      },
      toEntities: ({ tasks, writes, start }): Task[] =>
        tasks.map((task) => withPendingWrites(task, writes, start)),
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
    add: (draft: TaskDraft): Promise<Task | null> =>
      store._save({
        write: () => store._repository.add(draft, store._contacts.entityMap()),
        onSaved: (task) => patchState(store, setEntity(task)),
        onError: (err) =>
          store._report('add task', err, taskSaveErrorMessage(err, 'Failed to create task.')),
      }),

    /** Says so and returns `null` when someone else has deleted the task. */
    async update(id: string, draft: TaskDraft): Promise<Task | null> {
      if (!store.entityMap()[id]) {
        sayGone(store._toast);
        return null;
      }
      return store._save({
        write: () => store._repository.update(id, draft, store._contacts.entityMap()),
        onSaved: (task) => patchState(store, setEntity(task)),
        onError: (err) => {
          if (isGone(err)) dropGone(store, id);
          else
            store._report('update task', err, taskSaveErrorMessage(err, 'Failed to update task.'));
        },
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
);
