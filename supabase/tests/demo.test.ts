import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient,
  assign,
  contactOf,
  createTask,
  demoUser,
  ownWorkspaceOf,
  registeredUser,
  TestUser,
} from './helpers';

// Demo visitors sign in anonymously. Each gets a private board and never sees the data of
// registered users or of other visitors: it is a workspace like any other (ADR 0013).
describe('demo users (anonymous sign-in)', () => {
  let visitor: TestUser;
  let other: TestUser;
  let member: TestUser;
  let memberTaskId: string;

  beforeAll(async () => {
    member = await registeredUser('Member');
    memberTaskId = (await createTask(member.client, 'Real work')).id;
    visitor = await demoUser();
    other = await demoUser();
  });

  it('gets a Guest contact and a seeded demo board of its own', async () => {
    expect(await contactOf(visitor.id)).toMatchObject({
      first_name: 'Guest',
      email: null,
      workspace_id: await ownWorkspaceOf(visitor.id),
    });
    const tasks = await visitor.client.from('tasks').select('status');
    const statuses = new Set(tasks.data?.map((task) => task.status));
    expect(statuses).toEqual(new Set(['todo', 'inProgress', 'awaitingFeedback', 'done']));
    const assignments = await visitor.client.from('task_contacts').select('task_id');
    expect(assignments.data?.length).toBeGreaterThan(0);
  });

  it('sees no data of registered users', async () => {
    const { data: tasks } = await visitor.client.from('tasks').select('id').eq('id', memberTaskId);
    const { data: contacts } = await visitor.client
      .from('contacts')
      .select('id')
      .eq('auth_user_id', member.id);
    expect(tasks).toEqual([]);
    expect(contacts).toEqual([]);
  });

  it("sees nothing of another visitor's board", async () => {
    const own = await ownWorkspaceOf(visitor.id);
    for (const table of ['contacts', 'tasks', 'task_contacts'] as const) {
      const { data } = await visitor.client.from(table).select('workspace_id');
      expect(data?.length).toBeGreaterThan(0);
      expect(data?.every((row) => row.workspace_id === own)).toBe(true);
    }
    const { data: guest } = await visitor.client
      .from('contacts')
      .select('id')
      .eq('auth_user_id', other.id);
    expect(guest).toEqual([]);
  });

  it('cannot change tasks of registered users', async () => {
    await visitor.client.from('tasks').update({ title: 'Defaced' }).eq('id', memberTaskId);
    await visitor.client.from('tasks').delete().eq('id', memberTaskId);
    const { data } = await adminClient()
      .from('tasks')
      .select('title')
      .eq('id', memberTaskId)
      .single();
    expect(data?.title).toBe('Real work');
  });

  it('creates demo tasks through the RPC, invisible to registered users', async () => {
    const guest = await contactOf(visitor.id);
    const task = await createTask(visitor.client, 'Try it out', [guest!.id]);
    expect(task).toMatchObject({ workspace_id: await ownWorkspaceOf(visitor.id) });
    const { data } = await member.client.from('tasks').select('id').eq('id', task.id);
    expect(data).toEqual([]);
  });

  it('cannot assign a contact of a registered user', async () => {
    const memberContact = await contactOf(member.id);
    const own = await visitor.client.from('tasks').select('id').limit(1).single();
    const { error } = await assign(visitor.client, {
      task_id: own.data!.id,
      contact_id: memberContact!.id,
    });
    expect(error).not.toBeNull();
  });

  it('cannot delete its own Guest contact', async () => {
    const guest = await contactOf(visitor.id);
    await visitor.client.from('contacts').delete().eq('id', guest!.id);
    expect(await contactOf(visitor.id)).not.toBeNull();
  });

  it('takes its whole board along when the visitor is deleted', async () => {
    const leaving = await demoUser();
    const workspaceId = await ownWorkspaceOf(leaving.id);
    await adminClient().auth.admin.deleteUser(leaving.id);
    const { data: contacts } = await adminClient()
      .from('contacts')
      .select('id')
      .eq('workspace_id', workspaceId);
    const { data: tasks } = await adminClient()
      .from('tasks')
      .select('id')
      .eq('workspace_id', workspaceId);
    expect(contacts).toEqual([]);
    expect(tasks).toEqual([]);
  });
});
