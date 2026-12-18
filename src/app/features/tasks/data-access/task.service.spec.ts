import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPABASE } from '@core/supabase/supabase-client';
import { AuthService } from '@features/auth';
import { ContactService } from '@features/contacts';
import { ToastService } from '@shared/ui/toast/toast.service';
import { CreateTaskDto } from '../domain/task.model';
import { TaskService } from './task.service';

/** A select as the paged load calls it: `rows` is the first page, the page after it is empty. */
function pagedSelect(firstPage: () => PromiseLike<unknown>) {
  const empty = () => Promise.resolve({ data: [], error: null });
  return () => ({
    order: () => ({ limit: firstPage }),
    gt: () => ({ order: () => ({ limit: empty }) }),
  });
}

// The service lives as long as the tab; its data must not outlive the user it was loaded for.
describe('TaskService when the user changes', () => {
  const authUserId = signal<string | null>(null);
  let answer: (rows: object[]) => void;
  let service: TaskService;
  let failUpdate: () => void;
  let finishRpc: () => void;
  const rpc = vi.fn(
    () =>
      new Promise((resolve) => {
        finishRpc = () => resolve({ data: { id: 'of-anna' }, error: null });
      }),
  );
  const update = () => ({
    eq: () => ({
      select: () =>
        new Promise((resolve) => {
          failUpdate = () => resolve({ data: null, error: new Error('offline') });
        }),
    }),
  });
  const toast = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    authUserId.set('anna');
    const select = vi.fn(
      () =>
        new Promise((resolve) => {
          answer = (rows) => resolve({ data: rows, error: null });
        }),
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SUPABASE,
          useValue: { from: () => ({ select: pagedSelect(select), update }), rpc },
        },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { authUserId } },
      ],
    });
    service = TestBed.inject(TaskService);
  });

  it('shows the loaded tasks to the user who loaded them', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna', assigned_contacts: [] }]);
    await load;

    expect(service.tasks()).toHaveLength(1);
  });

  it('forgets the tasks on sign-out', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna', assigned_contacts: [] }]);
    await load;

    authUserId.set(null);

    expect(service.tasks()).toEqual([]);
  });

  it('drops an answer that arrives after the next user has signed in', async () => {
    const load = service.getAll();
    authUserId.set(null);
    authUserId.set('demo-visitor');
    answer([{ id: 'of-anna', assigned_contacts: [] }]);
    await load;

    expect(service.tasks()).toEqual([]);
  });

  it('does not roll a failed move back into the list of the next user', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna', status: 'todo', assigned_contacts: [] }]);
    await load;
    const move = service.moveTask('of-anna', 'done');
    authUserId.set('demo-visitor');
    failUpdate();
    await move;

    expect(service.tasks()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says nothing to the next user when a save finishes late', async () => {
    const save = service.addTask({ title: 'Plan the sprint' } as CreateTaskDto);
    authUserId.set('demo-visitor');
    finishRpc();

    expect(await save).toBeNull();
    expect(service.tasks()).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
  });
});

// A save runs while the page stays: only the first load may hide it behind the loader.
describe('TaskService saving', () => {
  const row = {
    id: 't1',
    title: 'Plan the sprint',
    description: null,
    status: 'todo',
    priority: 'medium',
    category: 'User Story',
    subtasks: [],
    files: [],
    due_date: '2026-12-24',
    created_at: null,
    owner_id: null,
    is_demo: false,
  };
  const emil = { id: 'c1', firstName: 'Emil', lastName: 'Erle', initials: 'EE' };
  const toast = { success: vi.fn(), error: vi.fn() };
  let finishRpc: () => void;
  let readBack: () => Promise<unknown>;
  let service: TaskService;

  beforeEach(() => {
    vi.clearAllMocks();
    const rpc = () =>
      new Promise((resolve) => (finishRpc = () => resolve({ data: row, error: null })));
    const select = () => ({ eq: () => ({ single: () => readBack() }) });
    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE, useValue: { from: () => ({ select }), rpc } },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { authUserId: signal('anna') } },
        {
          provide: ContactService,
          useValue: { contactsById: signal({ c1: emil }), deletedContactIds: signal(new Set()) },
        },
      ],
    });
    service = TestBed.inject(TaskService);
  });

  const dto = { title: 'Plan the sprint', contact_ids: ['c1'] } as CreateTaskDto;

  it('shows that it saves without showing the board loader', async () => {
    readBack = () => Promise.resolve({ data: null, error: new Error('offline') });
    const save = service.addTask(dto);

    expect(service.isSaving()).toBe(true);
    expect(service.isLoading()).toBe(false);
    finishRpc();
    await save;
    expect(service.isSaving()).toBe(false);
  });

  it.each([
    ['answers with an error', () => Promise.resolve({ data: null, error: new Error('offline') })],
    ['fails', () => Promise.reject(new Error('offline'))],
  ])('keeps a created task when reading it back %s', async (_case, failingRead) => {
    readBack = failingRead;
    const save = service.addTask(dto);
    finishRpc();
    const task = await save;

    // Not null: the form closes, and a second click cannot create the task twice.
    expect(task?.id).toBe('t1');
    expect(task?.assigned_contacts).toEqual([{ contact: emil }]);
    expect(service.tasks()).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledWith('Task created successfully.');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

// A quick change (move, subtask) must never report a success the database did not have.
describe('TaskService quick changes', () => {
  const toast = { success: vi.fn(), error: vi.fn() };
  let answerUpdate: (result: { data: object[] | null; error: unknown }) => void;
  let answerDelete: (result: { data: object[] | null; error: unknown }) => void;
  let service: TaskService;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pending = (set: (answer: typeof answerUpdate) => void) => () =>
      new Promise((resolve) => set(resolve));
    const from = () => ({
      select: pagedSelect(() =>
        Promise.resolve({
          data: [{ id: 't1', status: 'todo', assigned_contacts: [] }],
          error: null,
        }),
      ),
      update: () => ({ eq: () => ({ select: pending((a) => (answerUpdate = a)) }) }),
      delete: () => ({ eq: () => ({ select: pending((a) => (answerDelete = a)) }) }),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE, useValue: { from } },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { authUserId: signal('anna') } },
      ],
    });
    service = TestBed.inject(TaskService);
    await service.getAll();
  });

  it('keeps a move the database saved', async () => {
    const move = service.moveTask('t1', 'done');
    answerUpdate({ data: [{ id: 't1' }], error: null });

    expect(await move).toBe('ok');
    expect(service.doneTasks()).toHaveLength(1);
  });

  it('takes a task that someone else deleted off the board, with a message', async () => {
    const move = service.moveTask('t1', 'done');
    answerUpdate({ data: [], error: null });

    expect(await move).toBe('gone');
    expect(service.tasks()).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
  });

  it('rolls a failed move back', async () => {
    const move = service.moveTask('t1', 'done');
    answerUpdate({ data: null, error: new Error('offline') });

    expect(await move).toBe('failed');
    expect(service.todoTasks()).toHaveLength(1);
    expect(toast.error).toHaveBeenCalledWith('Failed to move task.');
  });

  it.each([
    ['fails', { data: null, error: new Error('offline') }],
    ['changes no row', { data: [], error: null }],
  ])('does not bring back a task the user deleted while a move %s', async (_case, result) => {
    const move = service.moveTask('t1', 'done');
    const remove = service.deleteTask('t1');
    answerDelete({ data: [{ id: 't1' }], error: null });
    await remove;
    answerUpdate(result);
    await move;

    expect(service.tasks()).toEqual([]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('takes back only the failed field, and keeps a later change that worked', async () => {
    const move = service.moveTask('t1', 'done');
    const failMove = answerUpdate;
    const toggle = service.updateSubtasks('t1', [{ id: 's1', title: 'Write', done: true }]);
    answerUpdate({ data: [{ id: 't1' }], error: null });
    await toggle;
    failMove({ data: null, error: new Error('offline') });
    await move;

    const [task] = service.tasks();
    expect(task.status).toBe('todo');
    expect(task.subtasks).toEqual([{ id: 's1', title: 'Write', done: true }]);
  });

  it('keeps a later move of the same task when an earlier one fails', async () => {
    const first = service.moveTask('t1', 'done');
    const failFirst = answerUpdate;
    const second = service.moveTask('t1', 'inProgress');
    answerUpdate({ data: [{ id: 't1' }], error: null });
    await second;
    failFirst({ data: null, error: new Error('offline') });
    await first;

    expect(service.tasks()[0].status).toBe('inProgress');
  });

  it('shows the saved column when two quick moves both fail', async () => {
    const first = service.moveTask('t1', 'done');
    const failFirst = answerUpdate;
    const second = service.moveTask('t1', 'inProgress');
    failFirst({ data: null, error: new Error('offline') });
    answerUpdate({ data: null, error: new Error('offline') });
    await Promise.all([first, second]);

    expect(service.tasks()[0].status).toBe('todo');
  });

  it('keeps the column that saved last when an earlier move to it fails late', async () => {
    const a = service.moveTask('t1', 'done');
    const failA = answerUpdate;
    const b = service.moveTask('t1', 'inProgress');
    answerUpdate({ data: [{ id: 't1' }], error: null });
    await b;
    const c = service.moveTask('t1', 'done');
    answerUpdate({ data: [{ id: 't1' }], error: null });
    await c;
    failA({ data: null, error: new Error('offline') });
    await a;

    expect(service.tasks()[0].status).toBe('done');
  });

  it('counts a task that someone else deleted first as deleted', async () => {
    const remove = service.deleteTask('t1');
    answerDelete({ data: [], error: null });

    expect(await remove).toBe(true);
    expect(service.tasks()).toEqual([]);
  });

  it('tells the user when the task to change has left the board', async () => {
    const move = service.moveTask('t1', 'done');
    answerUpdate({ data: [], error: null });
    await move;
    toast.error.mockClear();

    expect(await service.updateTask('t1', { title: 'Too late' })).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('This task no longer exists.');
  });
});
