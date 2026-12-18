import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '@features/auth';
import { ContactService } from '@features/contacts';
import { ToastService } from '@shared/ui/toast/toast.service';
import { DataError } from '@shared/util/data-error';
import { Task, TaskDraft } from '../domain/task.model';
import { TASK_REPOSITORY } from './task.repository';
import { TaskService } from './task.service';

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

describe('TaskService', () => {
  const authUserId = signal<string | null>(null);
  const contactsById = signal({ c1: { id: 'c1' } });
  const toast = { success: vi.fn(), error: vi.fn() };
  let load: ReturnType<typeof answeredByHand<Task[]>>;
  let add: ReturnType<typeof answeredByHand<Task>>;
  let move: ReturnType<typeof answeredByHand<void>>;
  let toggle: ReturnType<typeof answeredByHand<void>>;
  let remove: ReturnType<typeof answeredByHand<void>>;
  let update: ReturnType<typeof answeredByHand<Task>>;
  let service: TaskService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    authUserId.set('anna');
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
        { provide: AuthService, useValue: { authUserId } },
        {
          provide: ContactService,
          useValue: { contactsById, deletedContactIds: signal(new Set()) },
        },
      ],
    });
    service = TestBed.inject(TaskService);
  });

  async function loadTask(): Promise<void> {
    const loading = service.getAll();
    load.requests[0].resolve([task]);
    await loading;
  }

  // The service lives as long as the tab; its data must not outlive the user it was loaded for.
  describe('when the user changes', () => {
    it('shows the loaded tasks to the user who loaded them', async () => {
      await loadTask();

      expect(service.tasks()).toHaveLength(1);
    });

    it('forgets the tasks on sign-out', async () => {
      await loadTask();

      authUserId.set(null);

      expect(service.tasks()).toEqual([]);
    });

    it('drops an answer that arrives after the next user has signed in', async () => {
      const loading = service.getAll();
      authUserId.set(null);
      authUserId.set('demo-visitor');
      load.requests[0].resolve([task]);
      await loading;

      expect(service.tasks()).toEqual([]);
    });

    it('does not roll a failed move back into the list of the next user', async () => {
      await loadTask();
      const moving = service.moveTask('t1', 'done');
      authUserId.set('demo-visitor');
      move.requests[0].reject(offline);
      await moving;

      expect(service.tasks()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('says nothing to the next user when a save finishes late', async () => {
      const saving = service.addTask(draft);
      authUserId.set('demo-visitor');
      add.requests[0].resolve(task);

      expect(await saving).toBeNull();
      expect(service.tasks()).toEqual([]);
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe('saving', () => {
    // The page stays during a save: only the first load may hide it behind the loader.
    it('shows that it saves without showing the board loader', async () => {
      const saving = service.addTask(draft);

      expect(service.isSaving()).toBe(true);
      expect(service.isLoading()).toBe(false);
      add.requests[0].resolve(task);
      await saving;
      expect(service.isSaving()).toBe(false);
    });

    it('puts the created task on the board', async () => {
      const saving = service.addTask(draft);
      add.requests[0].resolve(task);

      expect(await saving).toBe(task);
      expect(service.tasks()).toHaveLength(1);
      expect(toast.success).toHaveBeenCalledWith('Task created successfully.');
      expect(add.method).toHaveBeenCalledWith(draft, contactsById());
    });

    it('takes a task that someone else deleted off the board, with a message', async () => {
      await loadTask();
      const saving = service.updateTask('t1', draft);
      update.requests[0].reject(gone);

      expect(await saving).toBeNull();
      expect(service.tasks()).toEqual([]);
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });
  });

  // A quick change (move, subtask) must never report a success the database did not have.
  describe('quick changes', () => {
    beforeEach(loadTask);

    it('keeps a move the database saved', async () => {
      const moving = service.moveTask('t1', 'done');
      move.requests[0].resolve();

      expect(await moving).toBe('ok');
      expect(service.doneTasks()).toHaveLength(1);
    });

    it('takes a task that someone else deleted off the board, with a message', async () => {
      const moving = service.moveTask('t1', 'done');
      move.requests[0].reject(gone);

      expect(await moving).toBe('gone');
      expect(service.tasks()).toEqual([]);
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });

    it('rolls a failed move back', async () => {
      const moving = service.moveTask('t1', 'done');
      move.requests[0].reject(offline);

      expect(await moving).toBe('failed');
      expect(service.todoTasks()).toHaveLength(1);
      expect(toast.error).toHaveBeenCalledWith('Failed to move task.');
    });

    it.each([
      ['fails', offline],
      ['changes no row', gone],
    ])('does not bring back a task the user deleted while a move %s', async (_case, err) => {
      const moving = service.moveTask('t1', 'done');
      const removing = service.deleteTask('t1');
      remove.requests[0].resolve();
      await removing;
      move.requests[0].reject(err);
      await moving;

      expect(service.tasks()).toEqual([]);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('takes back only the failed field, and keeps a later change that worked', async () => {
      const subtasks = [{ id: 's1', title: 'Write', done: true }];
      const moving = service.moveTask('t1', 'done');
      const toggling = service.updateSubtasks('t1', subtasks);
      toggle.requests[0].resolve();
      await toggling;
      move.requests[0].reject(offline);
      await moving;

      expect(service.tasks()[0]).toMatchObject({ status: 'todo', subtasks });
    });

    it('keeps a later move of the same task when an earlier one fails', async () => {
      const first = service.moveTask('t1', 'done');
      const second = service.moveTask('t1', 'inProgress');
      move.requests[1].resolve();
      await second;
      move.requests[0].reject(offline);
      await first;

      expect(service.tasks()[0].status).toBe('inProgress');
    });

    it('shows the saved column when two quick moves both fail', async () => {
      const first = service.moveTask('t1', 'done');
      const second = service.moveTask('t1', 'inProgress');
      move.requests[0].reject(offline);
      move.requests[1].reject(offline);
      await Promise.all([first, second]);

      expect(service.tasks()[0].status).toBe('todo');
    });

    it('keeps the column that saved last when an earlier move to it fails late', async () => {
      const a = service.moveTask('t1', 'done');
      const b = service.moveTask('t1', 'inProgress');
      move.requests[1].resolve();
      await b;
      const c = service.moveTask('t1', 'done');
      move.requests[2].resolve();
      await c;
      move.requests[0].reject(offline);
      await a;

      expect(service.tasks()[0].status).toBe('done');
    });

    it('takes a deleted task off the board', async () => {
      const removing = service.deleteTask('t1');
      remove.requests[0].resolve();

      expect(await removing).toBe(true);
      expect(service.tasks()).toEqual([]);
    });

    it('tells the user when the task to change has left the board', async () => {
      const moving = service.moveTask('t1', 'done');
      move.requests[0].reject(gone);
      await moving;
      toast.error.mockClear();

      expect(await service.updateTask('t1', draft)).toBeNull();
      expect(update.method).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
    });
  });
});
