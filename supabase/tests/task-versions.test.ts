import { beforeAll, describe, expect, it } from 'vitest';
import { contactOf, createTask, registeredUser, shareWorkspace, TestUser } from './helpers';

// Two people edit the same task: the second save must not overwrite the first (feature 8).
describe('task versions', () => {
  let anna: TestUser;
  let ben: TestUser;

  beforeAll(async () => {
    anna = await registeredUser('Anna', 'Version');
    ben = await registeredUser('Ben', 'Version');
    await shareWorkspace(anna, ben);
  });

  function save(user: TestUser, taskId: string, title: string, expectedVersion: number) {
    return user.client.rpc('update_task_with_contacts', {
      p_task_id: taskId,
      task_data: { title },
      contact_ids: [],
      expected_version: expectedVersion,
    });
  }

  async function read(taskId: string) {
    const { data, error } = await anna.client
      .from('tasks')
      .select('title, version')
      .eq('id', taskId)
      .single();
    if (error) throw error;
    return data;
  }

  it('starts at 1 and rises with a save', async () => {
    const task = await createTask(anna.client, 'New');
    expect(task.version).toBe(1);
    const { data, error } = await save(anna, task.id, 'Saved', 1);
    expect(error).toBeNull();
    expect(data).toMatchObject({ title: 'Saved', version: 2 });
  });

  it('refuses a save with an old version and changes nothing', async () => {
    const task = await createTask(anna.client, 'Open in two tabs');
    await save(ben, task.id, 'From Ben', 1);

    const { error, status } = await anna.client.rpc('update_task_with_contacts', {
      p_task_id: task.id,
      task_data: { title: 'From Anna' },
      contact_ids: [(await contactOf(anna.id))!.id],
      expected_version: 1,
    });

    expect(status).toBe(409);
    expect(error?.code).toBe('PT409');
    expect(await read(task.id)).toEqual({ title: 'From Ben', version: 2 });
    const { data } = await anna.client.from('task_contacts').select().eq('task_id', task.id);
    expect(data).toEqual([]);
  });

  it('lets only one of two parallel saves through', async () => {
    const task = await createTask(anna.client, 'Race');
    const results = await Promise.all([
      save(anna, task.id, 'Anna', 1),
      save(ben, task.id, 'Ben', 1),
    ]);
    expect(results.map(({ error }) => error?.code ?? 'saved').sort()).toEqual(['PT409', 'saved']);
    expect((await read(task.id)).version).toBe(2);
  });

  it('counts a move and a subtask toggle, which bypass the RPC', async () => {
    const task = await createTask(anna.client, 'Moved meanwhile');
    await ben.client.from('tasks').update({ status: 'done' }).eq('id', task.id);
    await ben.client.from('tasks').update({ subtasks: [] }).eq('id', task.id);
    expect((await read(task.id)).version).toBe(3);
    expect((await save(anna, task.id, 'Too late', 1)).error?.code).toBe('PT409');
  });

  it('says that a deleted task is gone, not changed', async () => {
    const task = await createTask(anna.client, 'Deleted');
    await ben.client.from('tasks').delete().eq('id', task.id);
    expect((await save(anna, task.id, 'Too late', 1)).error?.code).toBe('P0002');
  });

  it('cannot be written by a client', async () => {
    const task = await createTask(anna.client, 'Protected');
    const updated = await anna.client.from('tasks').update({ version: 99 }).eq('id', task.id);
    expect(updated.error?.code).toBe('42501');
    const inserted = await anna.client
      .from('tasks')
      .insert({ title: 'X', category: 'User Story', version: 99 });
    expect(inserted.error?.code).toBe('42501');
  });

  it('still saves for an open tab with the old app, which sends no version', async () => {
    const task = await createTask(anna.client, 'Old tab');
    const { data, error } = await anna.client.rpc('update_task_with_contacts', {
      p_task_id: task.id,
      task_data: { title: 'Saved by the old app' },
      contact_ids: [],
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({ title: 'Saved by the old app', version: 2 });
  });
});
