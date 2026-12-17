import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPABASE } from '@core/supabase/supabase-client';
import { AuthService } from '@features/auth';
import { ContactService } from '@features/contacts';
import { ToastService } from '@shared/ui/toast/toast.service';
import { CreateTaskDto } from '../domain/task.model';
import { TaskService } from './task.service';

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
    eq: () =>
      new Promise((resolve) => {
        failUpdate = () => resolve({ error: new Error('offline') });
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
        { provide: SUPABASE, useValue: { from: () => ({ select, update }), rpc } },
        { provide: ToastService, useValue: toast },
        { provide: AuthService, useValue: { authUserId } },
      ],
    });
    service = TestBed.inject(TaskService);
  });

  it('shows the loaded tasks to the user who loaded them', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna' }]);
    await load;

    expect(service.tasks()).toHaveLength(1);
  });

  it('forgets the tasks on sign-out', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna' }]);
    await load;

    authUserId.set(null);

    expect(service.tasks()).toEqual([]);
  });

  it('drops an answer that arrives after the next user has signed in', async () => {
    const load = service.getAll();
    authUserId.set(null);
    authUserId.set('demo-visitor');
    answer([{ id: 'of-anna' }]);
    await load;

    expect(service.tasks()).toEqual([]);
  });

  it('does not roll a failed move back into the list of the next user', async () => {
    const load = service.getAll();
    answer([{ id: 'of-anna', status: 'todo' }]);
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
  const emil = { id: 'c1', first_name: 'Emil', last_name: 'Erle', initials: 'EE' };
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
