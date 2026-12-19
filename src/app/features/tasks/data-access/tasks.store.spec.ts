import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOCK } from '@core/time/clock';
import { AuthStore } from '@features/auth';
import { ContactsStore } from '@features/contacts';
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
} as unknown as Task;
const draft = { title: 'Plan the sprint', assigneeIds: ['c1'] } as TaskDraft;
const offline = new DataError('unknown', null);
const gone = new DataError('gone', null);

/** A repository method whose answers the test gives by hand, in any order. */
function answeredByHand<T>() {
  const requests: { resolve: (value: T) => void; reject: (err: unknown) => void }[] = [];
  const method = vi.fn(
    () => new Promise<T>((resolve, reject) => requests.push({ resolve, reject })),
  );
  return { method, requests };
}

describe('TasksStore', () => {
  const currentUserId = signal<string | null>(null);
  const contactsById = signal({ c1: { id: 'c1' } });
  const toast = { error: vi.fn() };
  let load: ReturnType<typeof answeredByHand<Task[]>>;
  let add: ReturnType<typeof answeredByHand<Task>>;
  let move: ReturnType<typeof answeredByHand<void>>;
  let toggle: ReturnType<typeof answeredByHand<void>>;
  let remove: ReturnType<typeof answeredByHand<void>>;
  let update: ReturnType<typeof answeredByHand<Task>>;
  let store: InstanceType<typeof TasksStore>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    currentUserId.set('anna');
    load = answeredByHand();
    add = answeredByHand();
    move = answeredByHand();
    toggle = answeredByHand();
    remove = answeredByHand();
    update = answeredByHand();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: TASK_REPOSITORY,
          useValue: {
            loadAll: load.method,
            add: add.method,
            update: update.method,
            move: move.method,
            updateSubtasks: toggle.method,
            delete: remove.method,
          },
        },
        { provide: ToastService, useValue: toast },
        { provide: CLOCK, useValue: () => new Date(2026, 11, 18, 12) },
        { provide: AuthStore, useValue: { currentUserId } },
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
  describe('when the user changes', () => {
    it('shows the loaded tasks to the user who loaded them', async () => {
      await loadTask();

      expect(store.tasks()).toHaveLength(1);
    });

    it('forgets the tasks on sign-out', async () => {
      await loadTask();

      currentUserId.set(null);

      expect(store.tasks()).toEqual([]);
    });

    it('drops an answer that arrives after the next user has signed in', async () => {
      TestBed.tick();
      currentUserId.set(null);
      currentUserId.set('demo-visitor');
      load.requests[0].resolve([task]);
      await settled();

      expect(store.tasks()).toEqual([]);
    });

    it('does not roll a failed move back into the list of the next user', async () => {
      await loadTask();
      const moving = store.move('t1', 'done');
      currentUserId.set('demo-visitor');
      move.requests[0].reject(offline);
      await moving;

      expect(store.tasks()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });

    // Registered users share the tasks, so both have loaded the same one.
    it('shows the next user the loaded column, not the move that is still on its way', async () => {
      await loadTask();
      const moving = store.move('t1', 'done');
      currentUserId.set('ben');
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

      currentUserId.set('ben');

      expect(store.isSaving()).toBe(false);
    });

    it('says nothing to the next user when a save finishes late', async () => {
      const saving = store.add(draft);
      currentUserId.set('demo-visitor');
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
      expect(add.method).toHaveBeenCalledWith(draft, contactsById());
    });

    it('takes a task that someone else deleted off the board, with a message', async () => {
      await loadTask();
      const saving = store.update('t1', draft);
      update.requests[0].reject(gone);

      expect(await saving).toBeNull();
      expect(store.tasks()).toEqual([]);
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });
  });

  // A quick change (move, subtask) must never report a success the database did not have.
  describe('quick changes', () => {
    beforeEach(loadTask);

    it('keeps a move the database saved', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].resolve();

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
      toggle.requests[0].resolve();
      await toggling;
      move.requests[0].reject(offline);
      await moving;

      expect(store.tasks()[0]).toMatchObject({ status: 'todo', subtasks });
    });

    it('keeps a later move of the same task when an earlier one fails', async () => {
      const first = store.move('t1', 'done');
      const second = store.move('t1', 'inProgress');
      move.requests[1].resolve();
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
      move.requests[1].resolve();
      await b;
      const c = store.move('t1', 'done');
      move.requests[2].resolve();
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

      expect(await store.update('t1', draft)).toBeNull();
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
      move.requests[0].resolve();
      await moving;
      expect(store.doneTasks()).toHaveLength(1);
    });

    it('does not undo a move that was saved meanwhile', async () => {
      const moving = store.move('t1', 'done');
      move.requests[0].resolve();
      await moving;
      await reloadWith([{ ...task }]);

      expect(store.doneTasks()).toHaveLength(1);
    });

    it('shows the rest of the loaded task', async () => {
      void store.move('t1', 'done');
      await reloadWith([{ ...task, title: 'Renamed by Ben' }]);

      expect(store.tasks()[0]).toMatchObject({ title: 'Renamed by Ben', status: 'done' });
    });
  });
});
