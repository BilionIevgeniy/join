import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '@core/time/clock';
import { AuthStore } from '@features/auth';
import { ContactsStore } from '@features/contacts';
import { WorkspacesStore } from '@features/workspaces';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Task, TaskDraft } from '../domain/task.model';
import { TASK_REPOSITORY } from './task.repository';
import { TasksStore } from './tasks.store';

const task = {
  id: 't1',
  status: 'todo',
  createdAt: '',
  assignees: [],
  subtasks: [],
  version: 1,
  number: 42,
} as unknown as Task;
const draft = { title: 'Plan the sprint', assigneeIds: ['c1'] } as TaskDraft;
const offline = new DataError('unknown', null);
const gone = new DataError('gone', null);
const conflict = new DataError('conflict', null);

/** A repository method whose answers the test gives by hand, in any order. */
function answeredByHand<T>() {
  const requests: { resolve: (value: T) => void; reject: (err: unknown) => void }[] = [];
  const method = vi.fn(
    () => new Promise<T>((resolve, reject) => requests.push({ resolve, reject })),
  );
  return { method, requests };
}

describe('TasksStore', () => {
  /** Whose data of which workspace; it changes with the user and with a switch alike. */
  const contextKey = signal<string | null>(null);
  const contactsById = signal({ c1: { id: 'c1' } });
  const toast = { error: vi.fn() };
  let load: ReturnType<typeof answeredByHand<Task[]>>;
  let add: ReturnType<typeof answeredByHand<Task>>;
  let move: ReturnType<typeof answeredByHand<number>>;
  let toggle: ReturnType<typeof answeredByHand<number>>;
  let remove: ReturnType<typeof answeredByHand<void>>;
  let update: ReturnType<typeof answeredByHand<Task>>;
  let find: ReturnType<typeof answeredByHand<Task | null>>;
  let store: InstanceType<typeof TasksStore>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    contextKey.set('anna');
    load = answeredByHand();
    add = answeredByHand();
    move = answeredByHand();
    toggle = answeredByHand();
    remove = answeredByHand();
    update = answeredByHand();
    find = answeredByHand();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: TASK_REPOSITORY,
          useValue: {
            loadAll: load.method,
            add: add.method,
            update: update.method,
            find: find.method,
            move: move.method,
            updateSubtasks: toggle.method,
            delete: remove.method,
          },
        },
        { provide: ToastService, useValue: toast },
        { provide: CLOCK, useValue: () => new Date(2026, 11, 18, 12) },
        { provide: AuthStore, useValue: { currentUserId: () => 'u1' } },
        {
          provide: WorkspacesStore,
          useValue: { contextKey, requireCurrentId: () => 'w1' },
        },
        {
          provide: ContactsStore,
          useValue: { entityMap: contactsById, deletedIds: signal([]) },
        },
      ],
    });
    store = TestBed.inject(TasksStore);
  });

  /** Lets the resource start a load or take its answer. */
  async function settled(): Promise<void> {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }

  async function loadTask(): Promise<void> {
    TestBed.tick();
    load.requests[0].resolve([task]);
    await settled();
  }

  describe('what the board and the summary show', () => {
    async function loadTasks(...tasks: Partial<Task>[]): Promise<void> {
      TestBed.tick();
      load.requests[0].resolve(tasks.map((fields, i) => ({ ...task, id: `t${i}`, ...fields })));
      await settled();
    }

    it('has one column per status, the oldest task first', async () => {
      await loadTasks(
        { id: 'new', status: 'todo', createdAt: '2026-12-02T10:00:00Z' },
        { id: 'old', status: 'todo', createdAt: '2026-12-01T10:00:00Z' },
        { id: 'started', status: 'inProgress' },
        { id: 'waiting', status: 'awaitingFeedback' },
        { id: 'finished', status: 'done' },
      );

      const ids = (tasks: Task[]) => tasks.map(({ id }) => id);
      expect(ids(store.todoTasks())).toEqual(['old', 'new']);
      expect(ids(store.inProgressTasks())).toEqual(['started']);
      expect(ids(store.awaitingFeedbackTasks())).toEqual(['waiting']);
      expect(ids(store.doneTasks())).toEqual(['finished']);
    });

    it('counts the tasks of each column and of the board', async () => {
      await loadTasks(
        { status: 'todo' },
        { status: 'todo' },
        { status: 'inProgress' },
        { status: 'awaitingFeedback' },
        { status: 'done' },
      );

      expect(store.todoCount()).toBe(2);
      expect(store.inProgressCount()).toBe(1);
      expect(store.awaitingCount()).toBe(1);
      expect(store.doneCount()).toBe(1);
      expect(store.totalCount()).toBe(5);
    });

    it('gives the summary the open urgent tasks and the next deadline from today on', async () => {
      await loadTasks(
        { priority: 'urgent', dueDate: '2026-12-17' },
        { priority: 'urgent', dueDate: '2026-12-18', status: 'done' },
        { priority: 'low', dueDate: '2026-12-20' },
      );

      expect(store.urgentCount()).toBe(1);
      expect(store.upcomingDeadline()).toBe('2026-12-20');
    });
  });

  // The store lives as long as the tab; its data must not outlive the user it was loaded for.
  describe('when the user or the workspace changes', () => {
    it('shows the loaded tasks to the user who loaded them', async () => {
      await loadTask();

      expect(store.tasks()).toHaveLength(1);
    });

    it('forgets the tasks on sign-out', async () => {
      await loadTask();

      contextKey.set(null);

      expect(store.tasks()).toEqual([]);
    });

    it('drops an answer that arrives after the next user has signed in', async () => {
      TestBed.tick();
      contextKey.set(null);
      contextKey.set('demo-visitor');
      load.requests[0].resolve([task]);
      await settled();

      expect(store.tasks()).toEqual([]);
    });

    it('does not roll a failed move back into the list of the next user', async () => {
      await loadTask();
      const moving = store.move('t1', 'done');
      contextKey.set('demo-visitor');
      move.requests[0].reject(offline);
      await moving;

      expect(store.tasks()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });

    // Registered users share the tasks, so both have loaded the same one.
    it('shows the next user the loaded column, not the move that is still on its way', async () => {
      await loadTask();
      const moving = store.move('t1', 'done');
      contextKey.set('ben');
      await settled();
      load.requests[1].resolve([{ ...task }]);
      await settled();
      expect(store.todoTasks()).toHaveLength(1);

      move.requests[0].reject(offline);
      await moving;
      expect(store.todoTasks()).toHaveLength(1);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('does not block the next user with a save that hangs', async () => {
      await loadTask();
      void store.add(draft);
      expect(store.isSaving()).toBe(true);

      contextKey.set('ben');

      expect(store.isSaving()).toBe(false);
    });

    it('says nothing to the next user when a save finishes late', async () => {
      const saving = store.add(draft);
      contextKey.set('demo-visitor');
      add.requests[0].resolve(task);

      expect(await saving).toBeNull();
      expect(store.tasks()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe('saving', () => {
    // The page stays during a save: only the first load may hide it behind the loader.
    it('shows that it saves without showing the board loader', async () => {
      await loadTask();
      const saving = store.add(draft);

      expect(store.isSaving()).toBe(true);
      expect(store.isLoading()).toBe(false);
      add.requests[0].resolve(task);
      await saving;
      expect(store.isSaving()).toBe(false);
    });

    it('puts the created task on the board', async () => {
      const saving = store.add(draft);
      add.requests[0].resolve(task);

      expect(await saving).toBe(task);
      expect(store.tasks()).toHaveLength(1);
      expect(add.method).toHaveBeenCalledWith('w1', draft, contactsById());
    });

    it('takes a task that someone else deleted off the board, with a message', async () => {
      await loadTask();
      const saving = store.update('t1', draft, 1);
      await settled();
      update.requests[0].reject(gone);

      expect(await saving).toBe('gone');
      expect(store.tasks()).toEqual([]);
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });
  });

  // The database refuses a save that names an old version (supabase/tests/task-versions.test.ts).
  describe('saving a task that has changed since it was opened', () => {
    beforeEach(loadTask);

    /** The version a save of the form opened with version 1 names. */
    async function sentVersion(): Promise<unknown> {
      void store.update('t1', draft, 1);
      await settled();
      return (update.method.mock.calls as unknown[][])[0]?.[2];
    }

    it('reports the conflict without a message, as the form shows it', async () => {
      const saving = store.update('t1', draft, 1);
      await settled();
      update.requests[0].reject(conflict);

      expect(await saving).toBe('conflict');
      expect(toast.error).not.toHaveBeenCalled();
      expect(store.tasks()).toHaveLength(1);
    });

    it('shows the message of any other error', async () => {
      const saving = store.update('t1', draft, 1);
      await settled();
      update.requests[0].reject(offline);

      expect(await saving).toBe('failed');
      expect(toast.error).toHaveBeenCalledWith('Failed to update task.');
    });

    it('puts the saved task on the board', async () => {
      const saving = store.update('t1', draft, 1);
      await settled();
      update.requests[0].resolve({ ...task, title: 'Renamed', version: 2 });

      expect(await saving).toBe('saved');
      expect(store.tasks()[0]).toMatchObject({ title: 'Renamed', version: 2 });
    });

    it('counts own quick changes, in whatever order they are answered', async () => {
      const moving = store.move('t1', 'done');
      const toggling = store.updateSubtasks('t1', []);
      toggle.requests[0].resolve(3);
      move.requests[0].resolve(2);
      await Promise.all([moving, toggling]);

      expect(await sentVersion()).toBe(3);
    });

    it('waits for a quick change that is still on its way', async () => {
      const toggling = store.updateSubtasks('t1', []);
      expect(await sentVersion()).toBeUndefined();

      toggle.requests[0].resolve(2);
      await toggling;
      await settled();

      expect((update.method.mock.calls as unknown[][])[0][2]).toBe(2);
    });

    it('saves after a quick change that failed', async () => {
      const toggling = store.updateSubtasks('t1', []);
      toggle.requests[0].reject(offline);
      await toggling;

      expect(await sentVersion()).toBe(1);
    });

    it('does not step over a change of someone else between two own ones', async () => {
      const first = store.move('t1', 'done');
      move.requests[0].resolve(2);
      await first;
      const second = store.move('t1', 'todo');
      move.requests[1].resolve(4);
      await second;

      expect(await sentVersion()).toBe(2);
    });

    it('counts an own move that a running load has missed', async () => {
      store.reload();
      await settled();
      const moving = store.move('t1', 'done');
      move.requests[0].resolve(2);
      await moving;
      load.requests[1].resolve([{ ...task }]);
      await settled();

      expect(await sentVersion()).toBe(2);
    });

    it('sends nothing for the next user when the wait ends after a sign-out', async () => {
      void store.updateSubtasks('t1', []);
      const saving = store.update('t1', draft, 1);
      contextKey.set('ben');
      toggle.requests[0].resolve(2);

      expect(await saving).toBe('failed');
      expect(update.method).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('loads the current version for a new start', async () => {
      const refreshing = store.refresh('t1');
      find.requests[0].resolve({ ...task, title: 'From Ben', version: 5 });

      expect(await refreshing).toMatchObject({ title: 'From Ben', version: 5 });
      expect(store.tasks()[0].title).toBe('From Ben');
    });

    it('takes the task off the board when it is gone by then', async () => {
      const refreshing = store.refresh('t1');
      find.requests[0].resolve(null);

      expect(await refreshing).toBeNull();
      expect(store.tasks()).toEqual([]);
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });

    it('keeps the task when it cannot be loaded', async () => {
      const refreshing = store.refresh('t1');
      find.requests[0].reject(offline);

      expect(await refreshing).toBeNull();
      expect(store.tasks()).toHaveLength(1);
      expect(toast.error).toHaveBeenCalledWith('Failed to load the task.');
    });
  });

  // A quick change (move, subtask) must never report a success the database did not have.
  describe('quick changes', () => {
    beforeEach(loadTask);

    it('keeps a move the database saved', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].resolve(2);

      expect(await moving).toBe('ok');
      expect(store.doneTasks()).toHaveLength(1);
    });

    it('takes a task that someone else deleted off the board, with a message', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].reject(gone);

      expect(await moving).toBe('gone');
      expect(store.tasks()).toEqual([]);
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });

    it('rolls a failed move back', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].reject(offline);

      expect(await moving).toBe('failed');
      expect(store.todoTasks()).toHaveLength(1);
      expect(toast.error).toHaveBeenCalledWith('Failed to move task.');
    });

    it.each([
      ['fails', offline],
      ['changes no row', gone],
    ])('does not bring back a task the user deleted while a move %s', async (_case, err) => {
      const moving = store.move('t1', 'done');
      const removing = store.delete('t1');
      remove.requests[0].resolve();
      await removing;
      move.requests[0].reject(err);
      await moving;

      expect(store.tasks()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('takes back only the failed field, and keeps a later change that worked', async () => {
      const subtasks = [{ id: 's1', title: 'Write', done: true }];
      const moving = store.move('t1', 'done');
      const toggling = store.updateSubtasks('t1', subtasks);
      toggle.requests[0].resolve(2);
      await toggling;
      move.requests[0].reject(offline);
      await moving;

      expect(store.tasks()[0]).toMatchObject({ status: 'todo', subtasks });
    });

    it('keeps a later move of the same task when an earlier one fails', async () => {
      const first = store.move('t1', 'done');
      const second = store.move('t1', 'inProgress');
      move.requests[1].resolve(2);
      await second;
      move.requests[0].reject(offline);
      await first;

      expect(store.tasks()[0].status).toBe('inProgress');
    });

    it('shows the saved column when two quick moves both fail', async () => {
      const first = store.move('t1', 'done');
      const second = store.move('t1', 'inProgress');
      move.requests[0].reject(offline);
      move.requests[1].reject(offline);
      await Promise.all([first, second]);

      expect(store.tasks()[0].status).toBe('todo');
    });

    it('keeps the column that saved last when an earlier move to it fails late', async () => {
      const a = store.move('t1', 'done');
      const b = store.move('t1', 'inProgress');
      move.requests[1].resolve(2);
      await b;
      const c = store.move('t1', 'done');
      move.requests[2].resolve(3);
      await c;
      move.requests[0].reject(offline);
      await a;

      expect(store.tasks()[0].status).toBe('done');
    });

    it('takes a deleted task off the board', async () => {
      const removing = store.delete('t1');
      remove.requests[0].resolve();

      expect(await removing).toBe(true);
      expect(store.tasks()).toEqual([]);
    });

    it('tells the user when the task to change has left the board', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].reject(gone);
      await moving;
      toast.error.mockClear();

      expect(await store.update('t1', draft, 1)).toBe('gone');
      expect(update.method).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });
  });

  // The board loads in pages, so a user can move a card while a load still runs.
  describe('a load that finishes after a quick change', () => {
    async function reloadWith(tasks: Task[]): Promise<void> {
      load.requests[1].resolve(tasks);
      await settled();
    }

    beforeEach(async () => {
      await loadTask();
      store.reload();
      await settled();
    });

    it('does not undo a move that is still on its way', async () => {
      const moving = store.move('t1', 'done');
      await reloadWith([{ ...task }]);

      expect(store.doneTasks()).toHaveLength(1);
      move.requests[0].resolve(2);
      await moving;
      expect(store.doneTasks()).toHaveLength(1);
    });

    it('does not undo a move that was saved meanwhile', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].resolve(2);
      await moving;
      await reloadWith([{ ...task }]);

      expect(store.doneTasks()).toHaveLength(1);
    });

    // Else the edit form would send the old column with the new version, and undo Ben's move.
    it('shows the column someone else chose after a move that was saved meanwhile', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].resolve(2);
      await moving;
      await reloadWith([{ ...task, status: 'inProgress', version: 3 }]);

      expect(store.tasks()[0]).toMatchObject({ status: 'inProgress', version: 3 });
    });

    it('shows the rest of the loaded task', async () => {
      void store.move('t1', 'done');
      await reloadWith([{ ...task, title: 'Renamed by Ben' }]);

      expect(store.tasks()[0]).toMatchObject({ title: 'Renamed by Ben', status: 'done' });
    });
  });
});
