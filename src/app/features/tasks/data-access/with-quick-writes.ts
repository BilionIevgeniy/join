import { Signal } from '@angular/core';
import { patchState, signalStoreFeature, withMethods, WritableStateSource } from '@ngrx/signals';
import { EntityMap, EntityState, removeEntity, updateEntity } from '@ngrx/signals/entities';
import { UserWrite } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Subtask, Task, TaskStatus } from '../domain/task.model';
import { PendingWrites } from './pending-writes';
import { TaskRepository } from './task.repository';

/** How a quick change ended: saved, refused because the task is gone, or rolled back. */
export type WriteOutcome = 'ok' | 'gone' | 'failed';

/** What the feature needs from the store it is added to. */
interface TaskHost extends WritableStateSource<EntityState<Task>> {
  entityMap: Signal<EntityMap<Task>>;
  _pendingWrites: Signal<PendingWrites>;
  _repository: TaskRepository;
  _toast: ToastService;
  _writeAsUser: <T>(write: UserWrite<T>) => Promise<T | null>;
  _report: (operation: string, err: unknown, message: string) => void;
}

/** One field of a task that changes on screen before the server has answered. */
interface QuickChange<Field extends 'status' | 'subtasks'> {
  id: string;
  field: Field;
  value: Task[Field];
  /** @returns The version of the task after the write. */
  send: () => Promise<number>;
  errorMessage: string;
}

/**
 * Moves and subtask toggles: shown at once and rolled back when the save fails. A failure takes
 * back only its own field, and only once every write for that field has answered
 * ({@link PendingWrites}): a later move or toggle that worked stays.
 */
export function withQuickWrites(store: TaskHost) {
  return signalStoreFeature(
    withMethods(() => ({
      move: (id: string, status: TaskStatus): Promise<WriteOutcome> =>
        applyChange(store, {
          id,
          field: 'status',
          value: status,
          send: () => store._repository.move(id, status),
          errorMessage: 'Failed to move task.',
        }),
      updateSubtasks: (id: string, subtasks: Subtask[]): Promise<WriteOutcome> =>
        applyChange(store, {
          id,
          field: 'subtasks',
          value: subtasks,
          send: () => store._repository.updateSubtasks(id, subtasks),
          errorMessage: 'Failed to update subtasks.',
        }),
    })),
  );
}

/** A loaded task with the quick changes that the load can have missed. */
export function withPendingWrites(task: Task, writes: PendingWrites): Task {
  const status = writes.afterLoad(writeKey(task.id, 'status'), task.status, task.version);
  const subtasks = writes.afterLoad(writeKey(task.id, 'subtasks'), task.subtasks, task.version);
  return status === task.status && subtasks === task.subtasks
    ? task
    : { ...task, status, subtasks };
}

function writeKey(id: string, field: 'status' | 'subtasks'): string {
  return `${id}:${field}`;
}

export function isGone(err: unknown): boolean {
  return err instanceof DataError && err.code === 'gone';
}

export function sayGone(toast: ToastService): void {
  toast.error('This task no longer exists.');
}

/** Someone else deleted the task. One that the user deleted meanwhile gets no message. */
export function dropGone(
  store: Pick<TaskHost, 'entityMap' | '_toast'> & WritableStateSource<EntityState<Task>>,
  id: string,
): void {
  if (!store.entityMap()[id]) return;
  patchState(store, removeEntity(id));
  sayGone(store._toast);
}

async function applyChange<Field extends 'status' | 'subtasks'>(
  store: TaskHost,
  { id, field, value, send, errorMessage }: QuickChange<Field>,
): Promise<WriteOutcome> {
  const task = store.entityMap()[id];
  if (!task) return 'gone';
  const key = writeKey(id, field);
  // Kept for the answer: by then another user may have signed in, with writes of their own.
  const writes = store._pendingWrites();
  writes.start(key, task[field], value);
  show(store, id, field, value);

  let outcome: WriteOutcome = 'ok';
  let settled: { value: unknown } | undefined;
  const showSettled = () => {
    if (settled) show(store, id, field, settled.value as Task[Field]);
  };
  await store._writeAsUser({
    // Settled here, whoever is signed in by now: only showing it needs the same user.
    write: async () => {
      try {
        const version = await writes.versions.track(id, send());
        settled = writes.settle(key, { value, version });
      } catch (err) {
        settled = writes.settle(key, null);
        outcome = isGone(err) ? 'gone' : 'failed';
        throw err;
      }
    },
    onSaved: showSettled,
    onError: (err) => {
      showSettled();
      if (isGone(err)) dropGone(store, id);
      else if (store.entityMap()[id]) store._report(`change ${field}`, err, errorMessage);
    },
  });
  return outcome;
}

function show<Field extends 'status' | 'subtasks'>(
  store: TaskHost,
  id: string,
  field: Field,
  value: Task[Field],
): void {
  const task = store.entityMap()[id];
  if (!task || task[field] === value) return;
  patchState(store, updateEntity({ id, changes: { [field]: value } }));
}
