import { describe, expect, it } from 'vitest';
import { fakeSupabase } from '@core/supabase/testing/fake-supabase';
import { Contact, ContactRow } from '@features/contacts';
import { TaskDraft } from '../domain/task.model';
import { TaskRow } from './task.mapper';
import { TaskRepository } from './task.repository';

const row: TaskRow = {
  id: 't1',
  title: 'Plan the sprint',
  description: '',
  status: 'todo',
  priority: 'medium',
  category: 'User Story',
  due_date: '2026-12-24',
  subtasks: [],
  files: [],
  created_at: '2026-12-01T10:00:00Z',
  workspace_id: 'w1',
  version: 1,
  number: 42,
};
const draft: TaskDraft = {
  title: 'Plan the sprint',
  description: '',
  status: 'todo',
  priority: 'medium',
  category: 'User Story',
  dueDate: '2026-12-24',
  subtasks: [],
  files: [],
  assigneeIds: ['c1'],
};
const taskData = {
  title: 'Plan the sprint',
  description: '',
  status: 'todo',
  priority: 'medium',
  category: 'User Story',
  due_date: '2026-12-24',
  subtasks: [],
  files: [],
};
const emil = { id: 'c1', firstName: 'Emil' } as Contact;
const emilRow = { id: 'c1', first_name: 'Emil' } as ContactRow;
const rowWithEmil = { ...row, assigned_contacts: [{ contact: emilRow }] };
const serverError = { status: 500, body: { code: 'XX000', message: 'internal error' } };

describe('TaskRepository', () => {
  it('loads the tasks with their assignees', async () => {
    const { client, requests } = fakeSupabase({ body: [rowWithEmil] }, { body: [] });

    const tasks = await new TaskRepository(client).loadAll('w1', new AbortController().signal);

    expect(tasks).toEqual([
      expect.objectContaining({
        id: 't1',
        dueDate: '2026-12-24',
        assignees: [expect.objectContaining({ id: 'c1', firstName: 'Emil' })],
      }),
    ]);
    expect(requests.map(({ path, params }) => [path, params['id'], params['order']])).toEqual([
      ['/tasks', undefined, 'id.asc'],
      ['/tasks', 'gt.t1', 'id.asc'],
    ]);
    expect(requests[0].params['select']).toContain('task_contacts');
    expect(requests[0].params['workspace_id']).toBe('eq.w1');
  });

  it('creates a task and its assignments in one request, then reads it back', async () => {
    const { client, requests } = fakeSupabase({ body: row }, { body: [rowWithEmil] });

    const task = await new TaskRepository(client).add('w1', draft, {});

    expect(task.assignees).toEqual([expect.objectContaining({ id: 'c1', firstName: 'Emil' })]);
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: '/rpc/create_task_with_contacts',
    });
    expect(requests[0].body).toEqual({
      p_workspace_id: 'w1',
      task_data: taskData,
      contact_ids: ['c1'],
    });
    expect(requests[1]).toMatchObject({ method: 'GET', path: '/tasks', params: { id: 'eq.t1' } });
  });

  it('changes a task and its assignments in one request, naming the version the user saw', async () => {
    const { client, requests } = fakeSupabase({ body: row }, { body: [rowWithEmil] });

    const task = await new TaskRepository(client).update('t1', draft, 4, {});

    expect(task.assignees).toEqual([expect.objectContaining({ id: 'c1', firstName: 'Emil' })]);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: '/rpc/update_task_with_contacts',
    });
    expect(requests[0].body).toEqual({
      p_task_id: 't1',
      task_data: taskData,
      contact_ids: ['c1'],
      expected_version: 4,
    });
    expect(requests[1]).toMatchObject({ method: 'GET', path: '/tasks', params: { id: 'eq.t1' } });
  });

  // The save has committed: reporting an error would keep the form open, and a second click
  // would create the task twice.
  it.each([
    ['answers with an error', serverError],
    ['fails', new TypeError('Failed to fetch')],
    ['finds no row', { body: [] }],
    ['gives a row it cannot read', { body: [{ ...row, assigned_contacts: null }] }],
  ])('returns a created task when reading it back %s', async (_case, readBack) => {
    const { client } = fakeSupabase({ body: row }, readBack);

    const task = await new TaskRepository(client).add('w1', draft, { c1: emil });

    expect(task).toMatchObject({ id: 't1', assignees: [emil] });
  });

  it('moves one task', async () => {
    const { client, requests } = fakeSupabase({ body: [{ version: 2 }] });

    const version = await new TaskRepository(client).move('t1', 'done');

    expect(version).toBe(2);
    expect(requests).toEqual([
      expect.objectContaining({ method: 'PATCH', path: '/tasks', body: { status: 'done' } }),
    ]);
    expect(requests[0].params['id']).toBe('eq.t1');
  });

  it('saves the subtasks of one task', async () => {
    const { client, requests } = fakeSupabase({ body: [{ version: 2 }] });
    const subtasks = [{ id: 's1', title: 'Estimate', done: true }];

    const version = await new TaskRepository(client).updateSubtasks('t1', subtasks);

    expect(version).toBe(2);
    expect(requests[0].method).toBe('PATCH');
    expect(requests[0].body).toEqual({ subtasks });
    expect(requests[0].params['id']).toBe('eq.t1');
  });

  it('says that the task is gone when a move changed no row', async () => {
    const { client } = fakeSupabase({ body: [] });

    await expect(new TaskRepository(client).move('t1', 'done')).rejects.toMatchObject({
      code: 'gone',
    });
  });

  it('says that the task is gone when the update found none', async () => {
    const { client } = fakeSupabase({
      status: 400,
      body: { code: 'P0002', message: 'Task not found' },
    });

    await expect(new TaskRepository(client).update('t1', draft, 4, {})).rejects.toMatchObject({
      code: 'gone',
    });
  });

  it('says that the task has changed when the update names an old version', async () => {
    const { client } = fakeSupabase({
      status: 409,
      body: { code: 'PT409', message: 'task t1 was changed by someone else' },
    });

    await expect(new TaskRepository(client).update('t1', draft, 4, {})).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('finds one task as it is now', async () => {
    const { client, requests } = fakeSupabase({ body: [{ ...rowWithEmil, version: 7 }] });

    const task = await new TaskRepository(client).find('t1');

    expect(task).toMatchObject({ id: 't1', version: 7, assignees: [{ id: 'c1' }] });
    expect(requests[0]).toMatchObject({ method: 'GET', path: '/tasks', params: { id: 'eq.t1' } });
  });

  it('finds nothing when the task is gone', async () => {
    const { client } = fakeSupabase({ body: [] });

    expect(await new TaskRepository(client).find('t1')).toBeNull();
  });

  it('counts a task that is already gone as deleted', async () => {
    const { client, requests } = fakeSupabase({ body: [] });

    await new TaskRepository(client).delete('t1');

    expect(requests[0]).toMatchObject({ method: 'DELETE', path: '/tasks' });
    expect(requests[0].params['id']).toBe('eq.t1');
  });

  it.each([
    ['loadAll', (tasks: TaskRepository) => tasks.loadAll('w1', new AbortController().signal)],
    ['add', (tasks: TaskRepository) => tasks.add('w1', draft, {})],
    ['update', (tasks: TaskRepository) => tasks.update('t1', draft, 4, {})],
    ['find', (tasks: TaskRepository) => tasks.find('t1')],
    ['move', (tasks: TaskRepository) => tasks.move('t1', 'done')],
    ['delete', (tasks: TaskRepository) => tasks.delete('t1')],
  ])('%s throws a DataError when the server fails', async (_method, request) => {
    const { client } = fakeSupabase(serverError);

    await expect(request(new TaskRepository(client))).rejects.toMatchObject({
      name: 'DataError',
      code: 'unknown',
    });
  });
});
