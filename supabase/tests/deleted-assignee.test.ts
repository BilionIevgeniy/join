import { beforeAll, describe, expect, it } from 'vitest';
import {
  createTask,
  ownWorkspaceOf,
  registeredUser,
  shareWorkspace,
  TestUser,
  uniqueEmail,
} from './helpers';

// Another user deletes a contact while it is still assigned in someone's open task form.
describe('a save that assigns a deleted contact', () => {
  let anna: TestUser;
  let ben: TestUser;

  beforeAll(async () => {
    anna = await registeredUser('Anna', 'Assign');
    ben = await registeredUser('Ben', 'Delete');
    await shareWorkspace(anna, ben);
  });

  async function deletedContactId(): Promise<string> {
    const { data, error } = await anna.client
      .from('contacts')
      .insert({
        workspace_id: await ownWorkspaceOf(anna.id),
        first_name: 'Gone',
        last_name: 'Soon',
        email: uniqueEmail('gone'),
        color: '#FF7A00',
        initials: 'GS',
      })
      .select('id')
      .single();
    if (error) throw error;
    const removed = await ben.client.from('contacts').delete().eq('id', data.id).select('id');
    expect(removed.data).toHaveLength(1);
    return data.id;
  }

  it('is refused with the code the app maps to a plain message, and changes nothing', async () => {
    const task = await createTask(anna.client, 'Keep me');
    const contactId = await deletedContactId();

    const { error } = await anna.client.rpc('update_task_with_contacts', {
      p_task_id: task.id,
      task_data: { title: 'Changed' },
      contact_ids: [contactId],
      expected_version: task.version,
    });

    expect(error?.code).toBe('42501');
    expect(error?.message).toContain('task_contacts');
    const { data } = await anna.client.from('tasks').select('title').eq('id', task.id).single();
    expect(data?.title).toBe('Keep me');
  });

  it('is refused the same way when the task is created', async () => {
    const contactId = await deletedContactId();

    const { error } = await anna.client.rpc('create_task_with_contacts', {
      p_workspace_id: await ownWorkspaceOf(anna.id),
      task_data: { title: 'New', status: 'todo', priority: 'medium', category: 'User Story' },
      contact_ids: [contactId],
    });

    expect(error?.code).toBe('42501');
    expect(error?.message).toContain('task_contacts');
  });
});
