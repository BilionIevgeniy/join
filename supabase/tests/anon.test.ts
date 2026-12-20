import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  anonClient,
  createTask,
  ownWorkspaceOf,
  registeredUser,
  taskRow,
} from './helpers';

// The publishable key is public: a request with it and no session (role `anon`) must not
// read or change anything. Before feature 3 it could read, change and truncate every table.
describe('without a session (anon)', () => {
  const anon = anonClient();
  let taskId: string;
  let contactId: string;
  let workspaceId: string;

  beforeAll(async () => {
    const owner = await registeredUser('Anonprobe');
    workspaceId = await ownWorkspaceOf(owner.id);
    taskId = (await createTask(owner.client, 'Visible only to signed-in users')).id;
    const { data } = await adminClient().from('contacts').select('id').limit(1).single();
    contactId = data!.id;
  });

  it.each(['contacts', 'tasks', 'task_contacts'] as const)('cannot read %s', async (table) => {
    const { data, error } = await anon.from(table).select('*');
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe('42501');
  });

  it('cannot insert a contact or a task', async () => {
    const contact = await anon.from('contacts').insert({
      workspace_id: workspaceId,
      first_name: 'Eve',
      last_name: 'X',
      email: 'eve@example.com',
      color: '#000000',
      initials: 'EX',
    });
    const task = await anon
      .from('tasks')
      .insert(taskRow({ workspace_id: workspaceId, title: 'Injected', category: 'User Story' }));
    expect(contact.error?.code).toBe('42501');
    expect(task.error?.code).toBe('42501');
  });

  it('cannot update or delete', async () => {
    const update = await anon.from('tasks').update({ title: 'Changed' }).eq('id', taskId);
    const remove = await anon.from('contacts').delete().eq('id', contactId);
    expect(update.error?.code).toBe('42501');
    expect(remove.error?.code).toBe('42501');

    const { data } = await adminClient().from('tasks').select('title').eq('id', taskId).single();
    expect(data?.title).toBe('Visible only to signed-in users');
  });

  it('cannot call the task RPCs', async () => {
    const create = await anon.rpc('create_task_with_contacts', {
      p_workspace_id: workspaceId,
      task_data: { title: 'Injected', category: 'User Story' },
      contact_ids: [],
    });
    const update = await anon.rpc('update_task_with_contacts', {
      p_task_id: taskId,
      expected_version: 1,
      task_data: { title: 'Changed' },
      contact_ids: [],
    });
    expect(create.error?.code).toBe('42501');
    expect(update.error?.code).toBe('42501');
  });
});
