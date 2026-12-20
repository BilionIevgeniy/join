import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  assign,
  contactOf,
  createTask,
  ownWorkspaceOf,
  registeredUser,
  shareWorkspace,
  taskRow,
  TestUser,
  uniqueEmail,
} from './helpers';

// Tenant A must not reach tenant B, whatever id it sends (feature 8).
describe('contacts and tasks of another workspace', () => {
  let anna: TestUser;
  let stranger: TestUser;
  let workspaceId: string;
  let taskId: string;
  let contactId: string;

  const person = { first_name: 'Pia', last_name: 'Plain', color: '#FF7A00', initials: 'PP' };

  beforeAll(async () => {
    anna = await registeredUser('Anna', 'Tenant');
    stranger = await registeredUser('Stranger');
    workspaceId = await ownWorkspaceOf(anna.id);
    const { data, error } = await anna.client
      .from('contacts')
      .insert({ ...person, email: uniqueEmail('pia'), workspace_id: workspaceId })
      .select('id')
      .single();
    if (error) throw error;
    contactId = data.id;
    taskId = (await createTask(anna.client, 'Private', [contactId])).id;
  });

  it('cannot be read', async () => {
    const own = await ownWorkspaceOf(stranger.id);
    for (const table of ['contacts', 'tasks', 'task_contacts'] as const) {
      const { data } = await stranger.client.from(table).select('workspace_id');
      expect(data?.every((row) => row.workspace_id === own)).toBe(true);
    }
  });

  it('cannot be changed or deleted', async () => {
    const { client } = stranger;
    const attempts = [
      client.from('contacts').update({ first_name: 'Hacked' }).eq('id', contactId).select('id'),
      client.from('contacts').delete().eq('id', contactId).select('id'),
      client.from('tasks').update({ title: 'Hacked' }).eq('id', taskId).select('id'),
      client.from('tasks').delete().eq('id', taskId).select('id'),
      client.from('task_contacts').delete().eq('task_id', taskId).select('task_id'),
    ];
    for (const attempt of attempts) expect(await attempt).toMatchObject({ error: null, data: [] });
    const { error } = await client.rpc('update_task_with_contacts', {
      p_task_id: taskId,
      task_data: { title: 'Hacked' },
      contact_ids: [],
      expected_version: 1,
    });
    expect(error?.code).toBe('P0002');

    const { data } = await anna.client
      .from('tasks')
      .select('title, task_contacts(contact_id)')
      .eq('id', taskId)
      .single();
    expect(data).toEqual({ title: 'Private', task_contacts: [{ contact_id: contactId }] });
  });

  it('cannot be added', async () => {
    const contact = await stranger.client
      .from('contacts')
      .insert({ ...person, email: uniqueEmail('spy'), workspace_id: workspaceId });
    expect(contact.error?.code).toBe('42501');
    const task = await stranger.client
      .from('tasks')
      .insert(taskRow({ title: 'Planted', category: 'User Story', workspace_id: workspaceId }));
    expect(task.error?.code).toBe('42501');
  });

  it('cannot be joined with own rows, in either direction', async () => {
    const own = await createTask(stranger.client, 'Mine');
    const ownContact = await contactOf(stranger.id);
    for (const row of [
      { task_id: own.id, contact_id: contactId },
      { task_id: taskId, contact_id: ownContact!.id },
      { task_id: crypto.randomUUID(), contact_id: ownContact!.id },
    ]) {
      const { error } = await assign(stranger.client, row);
      expect(error?.code).toBe('42501');
    }
  });

  it('cannot be mixed by a member of both workspaces either', async () => {
    const both = await registeredUser('Both');
    await shareWorkspace(anna, both);
    const own = await createTask(both.client, 'In my workspace');
    const { error } = await assign(both.client, { task_id: own.id, contact_id: contactId });
    expect(error?.code).toBe('42501');
  });

  it('are closed again for a member who was removed', async () => {
    const leaver = await registeredUser('Leaver');
    await shareWorkspace(anna, leaver);
    const before = await leaver.client.from('tasks').select('id').eq('id', taskId);
    expect(before.data).toHaveLength(1);
    const contact = await contactOf(leaver.id, workspaceId);
    const assigned = await createTask(anna.client, 'Assigned to the leaver', [contact!.id]);

    await adminClient()
      .from('workspace_members')
      .delete()
      .eq('workspace_id', workspaceId)
      .eq('user_id', leaver.id);

    const after = await leaver.client.from('tasks').select('id').eq('id', taskId);
    expect(after.data).toEqual([]);
    // Their name and email leave the workspace with them; the task stays.
    expect(await contactOf(leaver.id, workspaceId)).toBeNull();
    expect(await contactOf(leaver.id)).not.toBeNull();
    const { data } = await anna.client
      .from('tasks')
      .select('id, task_contacts(contact_id)')
      .eq('id', assigned.id);
    expect(data).toEqual([{ id: assigned.id, task_contacts: [] }]);
  });
});

describe('the contact of a member', () => {
  it('has an email address only once per workspace, in any spelling', async () => {
    const user = await registeredUser('Uma');
    const person = { first_name: 'A', last_name: 'B', color: '#000000', initials: 'AB' };
    const own = { ...person, workspace_id: await ownWorkspaceOf(user.id) };
    const add = (email: string) => user.client.from('contacts').insert({ ...own, email });
    const email = uniqueEmail('twice');
    expect((await add(email)).error).toBeNull();
    expect((await add(email.toUpperCase())).error?.code).toBe('23505');

    const other = await registeredUser('Otto');
    const elsewhere = await other.client
      .from('contacts')
      .insert({ ...person, workspace_id: await ownWorkspaceOf(other.id), email });
    expect(elsewhere.error).toBeNull();
  });

  it('shows the email of the account, not one the member types', async () => {
    const user = await registeredUser('Emil');
    const own = await contactOf(user.id);
    const { error } = await user.client
      .from('contacts')
      .update({ email: 'boss@example.com' })
      .eq('id', own!.id);
    expect(error?.code).toBe('P0001');
    // The app sends every field of the form, so the unchanged address must pass.
    const same = await user.client
      .from('contacts')
      .update({ email: user.email, phone: '+49 30 1' })
      .eq('id', own!.id);
    expect(same.error).toBeNull();
  });

  it('follows a new address of the account and takes over a contact added for it', async () => {
    const user = await registeredUser('Nina');
    const email = uniqueEmail('nina.new');
    const { data: added } = await user.client
      .from('contacts')
      .insert({
        workspace_id: await ownWorkspaceOf(user.id),
        first_name: 'Nina',
        last_name: '',
        color: '#000000',
        initials: 'N',
        email,
      })
      .select('id')
      .single();
    const task = await createTask(user.client, 'For the added contact', [added!.id]);

    // What Auth does once the user has confirmed the new address.
    const { error } = await adminClient().auth.admin.updateUserById(user.id, {
      email,
      email_confirm: true,
    });

    expect(error).toBeNull();
    const own = await contactOf(user.id);
    expect(own?.email).toBe(email);
    const { data } = await user.client
      .from('task_contacts')
      .select('contact_id')
      .eq('task_id', task.id);
    expect(data).toEqual([{ contact_id: own!.id }]);
  });

  it('has one name in every workspace, and a phone number per workspace', async () => {
    const owner = await registeredUser('Olga');
    const member = await registeredUser('Mia', 'Before');
    const shared = await shareWorkspace(owner, member);
    const own = await contactOf(member.id);
    await member.client
      .from('contacts')
      .update({ last_name: 'After', phone: '+49 30 2' })
      .eq('id', own!.id);

    expect(await contactOf(member.id, shared)).toMatchObject({ last_name: 'After', phone: null });
  });
});
